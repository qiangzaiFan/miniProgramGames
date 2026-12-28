import { Button, Color, Font, Graphics, Label, Node, Rect, Size, Sprite, SpriteFrame, UITransform, Vec2 } from 'cc';
import { ENDLESS_SHAPES, Flight, formatPreparationCountdown, HEIGHT, PLAYER_X, STORYBOOK_SHAPES, WIDTH } from './Flight';
import { AttackFX } from './AttackFX';
import type { Obstacle } from './Flight';
import { getChapter, getLevel, isChapterUnlocked, LEVEL_CATALOG, levelTargetMet } from './LevelCatalog';
import type { ProgressData } from './ProgressStore';

export interface Presentation {
  screen: 'home' | 'map' | 'levels' | 'briefing' | 'run';
  best: number;
  legacyBest: number;
  muted: boolean;
  record: boolean;
  time: number;
  scoreFlash: number;
  selectedChapter: number;
  selectedLevel: string;
  progress: ProgressData;
  resultStars: number;
  resultCompleted: boolean;
  reviveVisible: boolean;
  reviveHint: string;
  adPending: boolean;
  adReady: boolean;
  firstTap: boolean;
  startupProgress: number;
  progressSaved: boolean;
}

export interface StorybookArt {
  map: SpriteFrame;
  scene: SpriteFrame;
  emblems: SpriteFrame[];
  hazards: SpriteFrame[];
  levelPreviews: SpriteFrame;
  endlessHazards: SpriteFrame[];
  attackFX: SpriteFrame;
}
interface PairView { sky: Sprite; ground: Sprite; warning: Graphics; bolt: Sprite }
type ButtonSkin = 'primary' | 'secondary';
const SKINS = {
  primary: ['#E8BE77', '#27354A', '#FFF0D1'],
  secondary: ['#40516C', '#FFF3D5', '#A1B6BC'],
};
const ROUTE = [[-102, 148], [0, 118], [102, 72], [0, 26], [-102, -20], [0, -66], [102, -112], [0, -158]];
const BEHAVIOR_COPY: Record<string, string> = {
  static: '轻点上升，松手下落',
  'cloud-current': '气流将至 · 留意流光方向',
  'petal-drift': '桂枝轻摆 · 沿花瓣穿行',
  'silk-rhythm': '飘带起舞 · 跟随通道节奏',
  'rabbit-guide': '玉兔引路 · 跟随月华光点',
  'jade-shift': '玉门移动 · 提前调整高度',
  'moon-tide': '月潮收拢 · 抓住宽阔间隙',
  'moon-gate': '月门试炼 · 沉着穿过门阵',
  'frost-pulse': '冰门收拢 · 留在门心',
  'star-bridge': '星桥流转 · 虚影可穿，闪光后凝实',
};
const color = (hex: string, alpha = 255) => { const value = new Color().fromHEX(hex); value.a = alpha; return value; };
const ATTACK_HINTS = {
  ember: '焰珠从下方袭来 · 轻点往上躲',
  frost: '冰珠从上方袭来 · 松手往下躲',
  aim: '星弹已锁定 · 立即换高度，不会追踪',
  split: '冰火夹击 · 飞过两弹之间',
};

export class MoonStage {
  readonly nodes = new Map<string, Node>();
  height = HEIGHT;
  edge = 0;
  worldY = 0;
  private width = WIDTH;
  private safeTop = 20;
  private safeBottom = 16;
  private font: Font | null = null;
  private readonly labels = new Map<string, Label>();
  private readonly sprites = new Map<string, Sprite>();
  private readonly buttonStyles = new Map<string, ButtonSkin>();
  private readonly buttonEnabled = new Map<string, boolean>();
  private readonly pairs: PairView[] = [];
  private readonly pickups: Sprite[] = [];
  private readonly sparks: { x: number; y: number; time: number }[] = [];
  private pickupChain = 0;
  private lastPickupIndex = -1;
  private lastPickupTime = -Infinity;
  private readonly groups = new Map<string, Node>();
  private art?: StorybookArt;
  private attacks?: AttackFX;
  private readonly oldFrames = new Map<string, SpriteFrame>();
  private readonly levelPreviews: SpriteFrame[] = [];
  private lastBackdrop = '';
  private mapSignature = '';
  private levelSignature = '';
  private assetReady = false;
  private readonly trail: { x: number; y: number }[] = [];

  constructor(
    private readonly root: Node,
    private readonly poses: readonly SpriteFrame[],
    private readonly hazards: readonly SpriteFrame[],
    private readonly mutedIcon: SpriteFrame,
    startupFrame: SpriteFrame,
  ) {
    root.walk((node) => {
      const sprite = node.getComponent(Sprite);
      if (sprite?.spriteFrame) this.oldFrames.set(node.name, sprite.spriteFrame);
      const label = node.getComponent(Label);
      if (label?.font) this.font = label.font;
    });
    for (const child of root.children) child.active = false;
    this.picture('Backdrop', startupFrame, root, WIDTH, HEIGHT);
    this.panel('Backdrop Shade', root, WIDTH, HEIGHT, '#102B3E', 40, 0);
    for (const name of ['Home', 'Map', 'Levels', 'Briefing', 'World', 'Hud', 'Modal', 'Startup']) {
      this.groups.set(name, this.make(name, root, WIDTH, HEIGHT));
    }
    this.createHome();
    this.createMap();
    this.createLevels();
    this.createBriefing();
    this.createWorld();
    this.createHud();
    this.createModals();
    const startup = this.groups.get('Startup')!;
    this.make('Startup Progress', startup, WIDTH / 2, 4).addComponent(Graphics);
    const percentage = this.text('Startup Percent', '0%', startup, 20, '#FFF3D5', 128, 48);
    percentage.useSystemFont = true;
    percentage.fontFamily = 'sans-serif';
    percentage.isBold = true;
    this.text('Startup Error', '', startup, 13, '#FFF3D5', 350, 35);
  }

  node(name: string): Node {
    const node = this.nodes.get(name);
    if (!node) throw new Error('Missing game UI node: ' + name);
    return node;
  }

  setArtwork(art: StorybookArt) {
    this.art = art;
    this.attacks = new AttackFX(this.node('Attack Cues').getComponent(Graphics)!, art.attackFX);
    this.assetReady = true;
    for (let index = 1; index <= 6; index += 1) this.sprites.get('Chapter Emblem ' + index)!.spriteFrame = art.emblems[index - 1];
    for (let chapter = 0; chapter < 6; chapter += 1) {
      for (let level = 0; level < 8; level += 1) {
        const frame = new SpriteFrame();
        frame.name = `chapter-${chapter + 1}-level-${level + 1}-preview`;
        frame.reset({ texture: art.levelPreviews.texture, rect: new Rect(level * 128, chapter * 128, 128, 128),
          originalSize: new Size(128, 128), offset: new Vec2() });
        frame.packable = false;
        this.levelPreviews.push(frame);
      }
    }
    this.lastBackdrop = '';
    this.levelSignature = '';
  }

  dispose() {
    this.attacks?.dispose();
    for (const frame of this.levelPreviews) frame.destroy();
    this.levelPreviews.length = 0;
  }

  showAssetError() { this.setText('Startup Error', '画卷载入失败，请重新打开小游戏'); }

  resetPickups() {
    this.sparks.length = 0;
    this.pickupChain = 0;
    this.lastPickupIndex = -1;
    this.lastPickupTime = -Infinity;
  }

  showPickup(flight: Flight) {
    const item = flight.lastPickup;
    if (!item) return;
    const chained = item.index === this.lastPickupIndex + 1 && flight.elapsed - this.lastPickupTime < .95;
    this.pickupChain = chained ? this.pickupChain + 1 : 1;
    this.lastPickupIndex = item.index;
    this.lastPickupTime = flight.elapsed;
    this.sparks.push({ x: item.x - WIDTH / 2, y: HEIGHT / 2 - item.y, time: flight.elapsed });
    this.setText('Pickup Count', chained ? '连拾 ' + this.pickupChain + ' 枚' : item.kind === 'risk' ? '摘月 +1' : '月华 +1');
  }

  private make(name: string, parent: Node, width: number, height: number) {
    const node = new Node(name);
    node.layer = parent.layer;
    parent.addChild(node);
    node.addComponent(UITransform).setContentSize(width, height);
    this.nodes.set(name, node);
    return node;
  }

  private text(name: string, text: string, parent: Node, size = 16, tint = '#FFF3D5', width = 320, height = size + 10) {
    const node = this.make(name, parent, width, height);
    const label = node.addComponent(Label);
    if (this.font) { label.font = this.font; label.useSystemFont = false; }
    label.fontSize = size;
    label.lineHeight = size + 7;
    label.string = text;
    label.color = color(tint);
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.SHRINK;
    label.enableWrapText = false;
    if (text.indexOf('\n') >= 0 || height > size * 2) label.enableWrapText = true;
    node.getComponent(UITransform)!.setContentSize(width, height);
    this.labels.set(name, label);
    return label;
  }

  private picture(name: string, frame: SpriteFrame, parent: Node, width: number, height?: number) {
    const ratio = frame.originalSize.height / frame.originalSize.width;
    const node = this.make(name, parent, width, height ?? width * ratio);
    const sprite = node.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.trim = false;
    sprite.spriteFrame = frame;
    this.sprites.set(name, sprite);
    return sprite;
  }

  private panel(name: string, parent: Node, width: number, height: number, tint = '#173543', alpha = 239, radius = 24) {
    const node = this.make(name, parent, width, height);
    node.addComponent(Graphics);
    this.paintPanel(node, tint, alpha, '#D9C28E', radius);
    return node;
  }

  private paintPanel(node: Node, fill: string, alpha: number, border: string, radius = 18) {
    const { width, height } = node.getComponent(UITransform)!;
    const graphics = node.getComponent(Graphics)!;
    graphics.clear();
    graphics.fillColor = color(fill, alpha);
    graphics.strokeColor = color(border, alpha > 70 ? 210 : 0);
    graphics.lineWidth = 1.4;
    graphics.roundRect(-width / 2, -height / 2, width, height, radius);
    graphics.fill();
    graphics.stroke();
  }

  private button(name: string, text: string, parent: Node, width: number, height: number, skin: ButtonSkin = 'primary') {
    const style = SKINS[skin];
    const node = this.panel(name, parent, width, height, style[0], 255, 17);
    this.text(name + ' Text', text, node, 17, style[1], width - 18, height - 4);
    const button = node.addComponent(Button);
    button.transition = Button.Transition.SCALE;
    button.zoomScale = 0.96;
    this.buttonStyles.set(name, skin);
    return node;
  }

  private enable(name: string, enabled: boolean) {
    if (this.buttonEnabled.get(name) === enabled) return;
    this.buttonEnabled.set(name, enabled);
    const node = this.node(name);
    node.getComponent(Button)!.interactable = enabled;
    const style = enabled ? SKINS[this.buttonStyles.get(name)!] : ['#D9DCE5', '#494E62', '#ABB2C0'];
    this.paintPanel(node, style[0], 255, style[2]);
    this.labels.get(name + ' Text')!.color = color(style[1]);
  }

  private setText(name: string, value: string) {
    const label = this.labels.get(name)!;
    if (label.string !== value) label.string = value;
  }

  private createHome() {
    const home = this.groups.get('Home')!;
    const plaque = this.panel('Home Title Plaque', home, 304, 118, '#123641', 225, 30);
    plaque.setPosition(0, 222);
    const trim = plaque.getComponent(Graphics)!;
    trim.lineWidth = 1; trim.strokeColor = color('#F5D48E', 86);
    trim.roundRect(-146, -53, 292, 106, 25); trim.stroke();
    this.text('Home Title', '嫦娥冲上月', home, 42, '#FFF2CF', 284, 65).node.setPosition(0, 237);
    this.text('Home Subtitle', '穿 桂 影    ·    逐 星 河    ·    闯 广 寒', home, 12, '#F5D696').node.setPosition(0, 194);
    this.picture('Home Hero', this.poses[0], home, 238);
    this.picture('Home Rabbit', this.oldFrames.get('Jade Rabbit')!, home, 64);
    for (const [i,x,y,size] of [[0,-123,96,19],[1,113,129,14],[2,41,-44,20],[3,-103,-60,12]]) {
      this.picture('Home Star '+i, this.oldFrames.get('Title Spark Left')!, home, size).node.setPosition(x, y);
    }
    this.panel('Home Dock', home, 336, 215, '#133642', 228, 30).setPosition(0, -195);
    this.text('Home Tip', '轻点上升，松手下落', home, 14, '#FFEDD0').node.setPosition(0, -112);
    this.button('Start', '马上起飞', home, 286, 56).setPosition(0, -161);
    this.labels.get('Start Text')!.fontSize = 21;
    this.button('Choose Chapter', '章节选关', home, 137, 45, 'secondary').setPosition(-75, -224);
    this.button('Home Endless', '无尽飞行', home, 137, 45, 'secondary').setPosition(75, -224);
    this.text('Home Best', '', home, 13, '#F8DA99').node.setPosition(0, -273);
  }

  private heading(parent: Node, prefix: string, title: string, subtitle: string) {
    const header = this.panel(prefix + ' Header', parent, 354, 111, '#173543', 230);
    header.setPosition(0, 245);
    this.text(prefix + ' Heading', title, header, 27).node.setPosition(0, 22);
    this.text(prefix + ' Subtitle', subtitle, header, 12, '#DCE9DD').node.setPosition(0, -12);
    this.text(prefix + ' Stars', '', header, 12, '#F5D48E').node.setPosition(0, -37);
  }

  private createMap() {
    const map = this.groups.get('Map')!;
    this.heading(map, 'Map', '月宫行旅图', '六境有奇遇，每一程都不同');
    for (let index = 1; index <= 6; index += 1) {
      const chapter = getChapter(index);
      const card = this.button('Chapter Card ' + index, chapter.title, map, 164, 136);
      card.setPosition((index % 2 ? -1 : 1) * 90, 112 - Math.floor((index - 1) / 2) * 151);
      this.node('Chapter Card ' + index + ' Text').setPosition(0, -27);
      this.labels.get('Chapter Card ' + index + ' Text')!.fontSize = 18;
      this.picture('Chapter Emblem ' + index, this.oldFrames.get('Jade Rabbit')!, card, 78, 78).node.setPosition(0, 23);
      this.text('Chapter Caption ' + index, '', card, 11, '#27354A', 158, 24).node.setPosition(0, -52);
      const lock = this.make('Chapter Lock ' + index, card, 20, 24);
      lock.setPosition(64, 48);
      this.drawLock(lock);
    }
    this.button('Map Back', '返回首页', map, 158, 44, 'secondary').setPosition(-90, -293);
    this.button('Endless', '无尽飞行', map, 164, 44).setPosition(90, -293);
  }

  private drawLock(node: Node, tint = '#494E62') {
    const graphics = node.addComponent(Graphics);
    graphics.strokeColor = color(tint);
    graphics.lineWidth = 2;
    graphics.roundRect(-5, 0, 10, 10, 5);
    graphics.stroke();
    graphics.fillColor = color(tint);
    graphics.roundRect(-8, -9, 16, 13, 3);
    graphics.fill();
  }

  private createLevels() {
    const levels = this.groups.get('Levels')!;
    this.heading(levels, 'Level', '月宫云阶', '循着云路，逐关点亮月华星');
    const trail = this.make('Level Trail', levels, 340, 400).addComponent(Graphics);
    trail.fillColor = color('#FAE3AF', 210);
    for (let i = 1; i < ROUTE.length; i += 1) {
      const [x1, y1] = ROUTE[i - 1];
      const [x2, y2] = ROUTE[i];
      for (let step = 0.1; step < 0.9; step += 0.12) trail.circle(x1 + (x2 - x1) * step, y1 + (y2 - y1) * step, 2);
    }
    trail.fill();
    for (let index = 1; index <= 8; index += 1) {
      const node = this.button('Level Card ' + index, String(index), levels, 66, 66);
      node.setPosition(ROUTE[index - 1][0], ROUTE[index - 1][1]);
      this.picture('Level Preview ' + index, this.oldFrames.get('Startup Backdrop') ?? this.poses[0], node, 64, 64);
      this.make('Level Preview Shade ' + index, node, 64, 64).addComponent(Graphics);
      const badge = this.panel('Level Number ' + index, node, 22, 18, '#FAE8C2', 255, 8);
      badge.setPosition(-22, -23);
      const number = this.node('Level Card ' + index + ' Text');
      number.setSiblingIndex(node.children.length - 1);
      number.setPosition(-22, -23);
      number.getComponent(UITransform)!.setContentSize(22, 18);
      this.labels.get('Level Card ' + index + ' Text')!.fontSize = 12;
      const lock = this.panel('Level Lock ' + index, node, 24, 24, '#234753', 250, 12);
      lock.setPosition(24, 22);
      const icon = this.make('Level Lock Icon ' + index, lock, 20, 24);
      icon.setScale(.66, .66, 1);
      this.drawLock(icon, '#FFF3D5');
      this.panel('Level Caption Plaque ' + index, node, 104, 22, '#173543', 242, 10).setPosition(0, -46);
      this.text('Level Caption ' + index, '', node, 11, '#FFF3D5', 112, 22).node.setPosition(0, -46);
      this.panel('Level Star Plaque ' + index, node, 40, 16, '#173543', 245, 7).setPosition(13, -23);
      this.text('Level Star ' + index, '', node, 10, '#FFE09F', 40, 16).node.setPosition(13, -23);
    }
    this.text('Level Tip', '点击关卡查看目标与玩法', levels, 12).node.setPosition(0, -237);
    this.button('Levels Back', '返回地图', levels, 192, 44, 'secondary').setPosition(0, -293);
  }

  private createBriefing() {
    const panel = this.panel('Briefing Panel', this.groups.get('Briefing')!, 350, 542);
    this.picture('Briefing Emblem', this.oldFrames.get('Jade Rabbit')!, panel, 106, 106).node.setPosition(0, 178);
    this.text('Briefing Chapter', '', panel, 13, '#E8C990').node.setPosition(0, 104);
    this.text('Briefing Title', '', panel, 28).node.setPosition(0, 67);
    this.text('Briefing Hint', '', panel, 14, '#DCE9DD', 300, 60).node.setPosition(0, 8);
    for (let i = 1; i <= 3; i += 1) this.text('Briefing Target ' + i, '', panel, 14, '#FFF3D5', 290).node.setPosition(0, -49 - (i - 1) * 32);
    this.button('Begin Level', '开始挑战', panel, 260, 52).setPosition(0, -175);
    this.button('Briefing Back', '返回星图', panel, 200, 43, 'secondary').setPosition(0, -231);
  }

  private createWorld() {
    const world = this.groups.get('World')!;
    this.make('Osmanthus Petals', world, WIDTH, HEIGHT).addComponent(Graphics);
    this.make('Starlight Trail', world, WIDTH, HEIGHT).addComponent(Graphics);
    this.picture('Flight Character', this.poses[0], world, 104);
    const portal = this.make('Portal', world, 150, 180);
    this.picture('Portal Art', this.oldFrames.get('Jade Rabbit')!, portal, 135, 164);
    this.text('Portal Caption', '终点月门', portal, 13, '#FFF3D5', 140).node.setPosition(0, 98);
    this.make('Mechanic Flow', world, WIDTH, HEIGHT).addComponent(Graphics);
    this.make('Attack Cues', world, WIDTH, HEIGHT).addComponent(Graphics);
    this.make('Hit Cue', world, WIDTH, HEIGHT).addComponent(Graphics);
    this.picture('Rabbit Guide', this.oldFrames.get('Jade Rabbit')!, world, 35);
    const lights = this.make('Moonlights', world, WIDTH, HEIGHT);
    this.make('Moonlight Glow', lights, WIDTH, HEIGHT).addComponent(Graphics);
  }

  private createHud() {
    const hud = this.groups.get('Hud')!;
    this.make('Touch Surface', hud, WIDTH, HEIGHT).active = false;
    this.make('Pickup Sparks', hud, WIDTH, HEIGHT).addComponent(Graphics);
    const count = this.text('Pickup Count', '', hud, 15, '#FFF1A9', 104, 28);
    count.enableOutline = true;
    count.outlineWidth = 2;
    count.outlineColor = color('#483124');
    this.panel('Hud Plaque', hud, 290, 68, '#173543', 232);
    this.text('Run Title', '', hud, 16, '#FFF3D5', 270);
    this.text('Level Progress', '', hud, 12, '#F5D48E', 270);
    this.make('Challenge Progress', hud, 260, 12).addComponent(Graphics);
    const reward = this.panel('Pass Badge', hud, 166, 38, '#133642', 232, 18);
    this.text('Pass Rating', '', reward, 16, '#FFE2A0', 158, 30);
    const tap = this.panel('Tap Cue', hud, 136, 38, '#173543', 238, 18);
    this.text('Tap Hint', '轻点屏幕上升', tap, 15, '#FFE2A0', 128, 30);
    this.button('Pause', 'Ⅱ', hud, 44, 44, 'secondary');
    const hint = this.panel('Mechanic Plaque', hud, 346, 35, '#173543', 242, 13);
    this.text('Mechanic Hint', '', hint, 12, '#FFF3D5', 325);
  }

  private createModals() {
    const modal = this.groups.get('Modal')!;
    this.panel('Modal Shade', modal, WIDTH, HEIGHT, '#102331', 168, 0);
    const paused = this.panel('Paused Panel', modal, 326, 300);
    this.text('Paused Heading', '月下小憩', paused, 29).node.setPosition(0, 99);
    this.text('Paused Hint', '准备好后，继续这段旅程', paused, 14, '#DCE9DD').node.setPosition(0, 55);
    this.button('Resume', '继续飞行', paused, 252, 52).setPosition(0, -5);
    this.button('Sound', '关闭声音', paused, 160, 40, 'secondary').setPosition(0, -61);
    this.button('Return from Pause', '返回首页', paused, 160, 40, 'secondary').setPosition(0, -112);
    const result = this.panel('Result Panel', modal, 342, 464);
    this.picture('Result Emblem', this.oldFrames.get('Jade Rabbit')!, result, 80, 80).node.setPosition(0, 165);
    this.text('Result Heading', '', result, 28).node.setPosition(0, 101);
    this.text('Result Stars', '', result, 27, '#F5D48E').node.setPosition(0, 59);
    this.text('Result Status', '', result, 13, '#DCE9DD', 310, 80).node.setPosition(0, -3);
    this.text('Result Streak', '', result, 13, '#FFE1A4', 310, 22).node.setPosition(0, -49);
    this.button('Next Level', '下一关', result, 260, 48).setPosition(0, -72);
    this.button('Retry', '再试一次', result, 260, 48, 'secondary').setPosition(0, -129);
    this.button('Return from Result', '返回星图', result, 190, 40, 'secondary').setPosition(0, -183);
    const revive = this.panel('Revive Panel', modal, 342, 430);
    this.picture('Revive Emblem', this.oldFrames.get('Jade Rabbit')!, revive, 70, 70).node.setPosition(0, 137);
    this.text('Revive Heading', '借月光，再飞一程', revive, 25).node.setPosition(0, 82);
    this.text('Revive Hint', '', revive, 14, '#DCE9DD', 292, 50).node.setPosition(0, 30);
    this.text('Attempt Progress', '', revive, 13, '#F5D48E', 302, 40).node.setPosition(0, -22);
    this.button('Quick Retry', '免费再试一次', revive, 264, 50).setPosition(0, -73);
    this.button('Revive Button', '看完广告复活一次', revive, 264, 50, 'secondary').setPosition(0, -132);
    this.text('Attempt Tip', '从门心飞过，连续完美可触发连击', revive, 13, '#DCE9DD', 300).node.setPosition(0, -132);
    this.button('Give Up Button', '结束本关', revive, 185, 42, 'secondary').setPosition(0, -184);
    const countdown = this.panel('Countdown Panel', modal, 278, 222);
    this.text('Countdown Heading', '', countdown, 20, '#F5D48E', 252, 34).node.setPosition(0, 77);
    this.text('Countdown Value', '', countdown, 65, '#FFF3D5', 140, 90).node.setPosition(0, 10);
    this.text('Countdown Hint', '准备起飞', countdown, 13, '#FFF3D5', 250, 38).node.setPosition(0, -72);
  }

  layout(width: number, height: number, top: number, bottom: number, menuBottom: number, _menuLeft: number) {
    this.width = width;
    this.height = Math.max(height, HEIGHT);
    this.edge = Math.max(0, (width - WIDTH) / 2);
    this.worldY = (this.height - HEIGHT) / 2;
    this.safeTop = Math.max(18, top + 8, menuBottom + 8);
    this.safeBottom = Math.max(16, bottom + 9);
    this.root.setPosition(-WIDTH / 2, this.height / 2);
    this.node('Backdrop').setPosition(WIDTH / 2, -this.height / 2);
    this.node('Backdrop Shade').setPosition(WIDTH / 2, -this.height / 2);
    this.node('Backdrop Shade').getComponent(UITransform)!.setContentSize(width, this.height);
    this.paintPanel(this.node('Backdrop Shade'), '#102B3E', 40, '#102B3E', 0);
    for (const [name, group] of this.groups) {
      group.setPosition(WIDTH / 2, -this.height / 2);
      if (['World', 'Hud', 'Modal', 'Startup'].indexOf(name) < 0) {
        const available = this.height - this.safeTop - this.safeBottom;
        const scale = Math.min(1.08, available / 642);
        group.setScale(scale, scale, 1);
        group.setPosition(WIDTH / 2, -(this.safeTop + available / 2));
      }
    }
    this.node('Modal Shade').getComponent(UITransform)!.setContentSize(width, this.height);
    this.paintPanel(this.node('Modal Shade'), '#102331', 168, '#102331', 0);
    this.node('Touch Surface').getComponent(UITransform)!.setContentSize(width, this.height);
    const topY = this.height / 2 - this.safeTop - 34;
    this.node('Hud Plaque').setPosition(-26, topY);
    this.node('Run Title').setPosition(-26, topY + 12);
    this.node('Level Progress').setPosition(-26, topY - 12);
    this.node('Challenge Progress').setPosition(-26, topY - 26);
    this.node('Pause').setPosition(168, topY);
    this.node('Mechanic Plaque').setPosition(0, -this.height / 2 + this.safeBottom + 24);
    this.node('Startup Progress').setPosition(0, -this.height * 0.4);
    this.node('Startup Percent').setPosition(0, -this.height * 0.4 - 24);
    this.node('Startup Error').setPosition(0, -this.height * 0.4 + 40);
    this.lastBackdrop = '';
  }

  draw(flight: Flight, info: Presentation) {
    const inRun = info.screen === 'run';
    const modalVisible = inRun && ['paused', 'countdown', 'result', 'reviveOffer'].indexOf(flight.state) >= 0;
    const visibleGroups = this.assetReady
      ? (inRun ? ['World', 'Hud', ...(modalVisible ? ['Modal'] : [])] : [({ home: 'Home', map: 'Map', levels: 'Levels', briefing: 'Briefing' } as Record<string, string>)[info.screen]])
      : ['Startup'];
    for (const [name, group] of this.groups) group.active = visibleGroups.indexOf(name) >= 0;
    this.node('Backdrop Shade').active = this.assetReady;
    if (!this.assetReady) {
      const sprite = this.sprites.get('Backdrop')!;
      const size = sprite.spriteFrame!.originalSize;
      const scale = Math.max(this.width / size.width, this.height / size.height);
      sprite.node.getComponent(UITransform)!.setContentSize(size.width * scale, size.height * scale);
      const progress = Math.max(0, Math.min(1, info.startupProgress));
      this.setText('Startup Percent', Math.floor(progress * 100) + '%');
      const graphics = this.node('Startup Progress').getComponent(Graphics)!;
      const width = this.width * 0.5;
      graphics.clear();
      graphics.fillColor = color('#26414E');
      graphics.rect(-width / 2, -2.025, width, 4.05);
      graphics.fill();
      graphics.fillColor = color('#E8BE77');
      graphics.rect(-width / 2, -2.025, width * progress, 4.05);
      graphics.fill();
      return;
    }
    const backdropKey = !inRun ? 'map' : info.selectedLevel.startsWith('chapter-2-') ? 'river' : 'scene';
    if (backdropKey !== this.lastBackdrop) {
      const sprite = this.sprites.get('Backdrop')!;
      sprite.spriteFrame = inRun ? this.art!.scene : this.art!.map;
      sprite.color = backdropKey === 'river' ? color('#FFEDC6') : Color.WHITE;
      const size = sprite.spriteFrame!.originalSize;
      const scale = Math.max(this.width / size.width, this.height / size.height);
      sprite.node.getComponent(UITransform)!.setContentSize(size.width * scale, size.height * scale);
      this.lastBackdrop = backdropKey;
    }
    if (info.screen === 'home') {
      this.groups.get('Home')!.active = true;
      const next = info.progress.unlockedLevel;
      const current = Math.min(48, next) - 1;
      const title = getChapter(1 + Math.floor(current / 8)).levels[current % 8].title;
      this.setText('Start Text', next > 48 ? '再战月门终章' : next === 1 ? '马上起飞' : '继续飞行  ·  ' + title);
      this.setText('Home Best', '无尽纪录  ' + info.best + '     ·     月华星  ' + info.progress.totalStars + ' / 144');
      this.node('Home Hero').setPosition(-17, Math.sin(info.time * 2.2) * 7 + 39);
      this.node('Home Rabbit').setPosition(111, Math.sin(info.time * 2.2 + 1.5) * 5 - 36);
      for (let i = 0; i < 4; i++) {
        const size = 0.85 + 0.2 * Math.sin(info.time * 3 + i * 1.7);
        this.node('Home Star ' + i).setScale(size, size, 1);
      }
      return;
    }
    if (info.screen === 'map') { this.drawMap(info); return; }
    if (info.screen === 'levels') { this.drawLevels(info); return; }
    if (info.screen === 'briefing') { this.drawBriefing(info); return; }
    this.groups.get('World')!.active = true;
    this.groups.get('Hud')!.active = true;
    this.drawWorld(flight);
    const level = getLevel(info.selectedLevel);
    const progress = Math.min(100, Math.floor(flight.distance / flight.finishDistance * 100));
    const best = level ? info.progress.levelBestProgress?.[level.id] ?? 0 : 0;
    const hitCause = flight.lastHit?.cause === 'ceiling' ? '触及上沿' : flight.lastHit?.cause === 'floor' ? '触及下沿'
      : flight.lastHit?.cause === 'projectile' ? '被飞弹击中' : '碰到云障';
    this.node('Challenge Progress').active = !!level;
    if (level) {
      const threshold = level.targets.find(target => target.kind === 'collect')!.value;
      const goal = flight.collected === flight.targetCollectibles ? '月华已集齐' : '二星需 ' + threshold + ' 枚';
      this.setText('Run Title', level.title + '  ·  月华 ' + flight.collected + '/' + flight.targetCollectibles);
      this.setText('Level Progress', '月门 ' + progress + '%  ·  最远 ' + Math.max(best, progress) + '%  ·  ' + goal);
      const bar = this.node('Challenge Progress').getComponent(Graphics)!;
      bar.clear(); bar.fillColor = color('#526A71');
      bar.roundRect(-130, 0, 260, 3, 1.5); bar.fill();
      if (progress > 0) { bar.fillColor = color('#F5D48E'); bar.rect(-130, 0, 260 * progress / 100, 3); bar.fill(); }
      bar.strokeColor = color('#FFF3D5'); bar.lineWidth = 2;
      bar.moveTo(-130 + 260 * best / 100, -2); bar.lineTo(-130 + 260 * best / 100, 6); bar.stroke();
      if (flight.lastHit && flight.state !== 'playing' && flight.state !== 'countdown') {
        bar.fillColor = color('#F0A5A5'); bar.circle(-130 + 260 * progress / 100, 1.5, 4); bar.fill();
      }
    } else {
      this.setText('Run Title', '无尽飞行  ·  已穿越 ' + flight.score + ' 道云门');
      this.setText('Level Progress', '无尽纪录  ' + Math.max(info.best, flight.score));
    }
    const next = flight.pairs.find((pair) => pair.x > PLAYER_X - 120 && pair.behavior === 'cloud-current' && pair.x < PLAYER_X + 180)
      ?? flight.pairs.find((pair) => !pair.scored && pair.x > PLAYER_X - 80);
    const phase = level?.chapter === 6
      ? ['第一重', '第二重', '第三重'][Math.min(2, Math.floor(progress / 34))] + '  ·  '
      : level?.chapter === 1 && level.index === 8 ? ['第一段 · 踏云', '第二段 · 御风', '第三段 · 月阵'][Math.min(2, Math.floor(progress / 34))] + '  ·  ' : '';
    const wind = next?.behavior === 'cloud-current' ? next.wind : 0;
    const hint = wind ? (wind < 0 ? '上升气流  ·  借风少点一下'
      : next!.center >= 400 ? '下沉气流  ·  顺风松手，及时抬高' : '下沉气流  ·  提前轻点抬高')
      : next?.behavior === 'star-bridge' && next.solid ? '星桥已凝实 · 找准门心'
      : next?.behavior === 'frost-pulse' && next.telegraph ? '冰纹闪烁 · 通道即将收拢'
      : BEHAVIOR_COPY[next?.behavior ?? 'static'];
    const wave = flight.wave;
    const attackHint = wave?.kind === 'aim' && wave.phase === 'warning' ? '星弹瞄准中 · 等紫线锁定再躲'
      : wave ? ATTACK_HINTS[wave.kind] : '';
    this.setText('Mechanic Hint', attackHint || phase + (progress >= 88 && level ? '月门就在前方，保持飞行' : hint));
    this.drawFeedback(flight, info);
    this.node('Touch Surface').active = flight.state === 'playing';
    this.node('Pause').active = flight.state === 'playing';
    this.node('Paused Panel').active = flight.state === 'paused';
    this.node('Countdown Panel').active = flight.state === 'countdown';
    this.node('Result Panel').active = flight.state === 'result';
    this.node('Revive Panel').active = flight.state === 'reviveOffer';
    if (flight.state === 'paused') {
      this.node('Paused Panel').active = true;
      this.setText('Sound Text', info.muted ? '开启声音' : '关闭声音');
    }
    if (flight.state === 'countdown') {
      this.node('Countdown Panel').active = true;
      this.setText('Countdown Value', flight.preparing ? formatPreparationCountdown(flight.countdown) : String(Math.ceil(flight.countdown)));
      this.setText('Countdown Heading', flight.preparing && level ? level.title : '准备继续飞行');
      const instruction = level?.challengeHint?.replace(' · ', '\n') ?? '看清前方路线 · 倒计时后起飞';
      this.setText('Countdown Hint', flight.preparing ? instruction : flight.revived ? flight.mode === 'endless' ? '保留分数，继续飞行' : '返回月光驿站' : '准备继续飞行');
    }
    if (flight.state !== 'reviveOffer' && flight.state !== 'result') return;
    const advice = flight.lastHit?.cause === 'ceiling' ? '松手下落，等靠近门心再轻点'
      : flight.lastHit?.cause === 'floor' ? '下落时早点轻点，别等到最底部'
      : flight.lastHit?.cause === 'projectile' ? attackHint
      : hint;
    const remaining = level ? Math.max(0, level.course.length - flight.score) : 0;
    const summary = level
      ? '本次 ' + progress + '%  ·  最远 ' + best + '%  ·  ' + (remaining ? '还差 ' + remaining + ' 道云门' : '即将抵达月门')
      : '本局 ' + flight.score + ' 门  ·  纪录 ' + info.best + ' 门  ·  ' + (info.record ? '新纪录' : '再过 ' + (info.best + 1 - flight.score) + ' 门破纪录');
    const streak = '完美 ' + flight.perfectCount + '  ·  擦边 ' + flight.grazeCount + '  ·  最长连击 ' + flight.bestCombo;
    if (flight.state === 'reviveOffer') {
      const ad = info.adReady || info.adPending;
      this.setText('Revive Heading', info.record ? '刷新无尽纪录！' : hitCause);
      const benefit = level ? '从检查点复活，本局最多两星'
        : '保留 ' + flight.score + ' 分，继续飞行';
      this.setText('Revive Hint', (info.reviveHint || advice) + (ad ? '\n' + benefit : ''));
      this.setText('Attempt Progress', summary + '\n' + (level && !info.progressSaved ? '本次进度暂存于游戏中' : streak));
      this.setText('Give Up Button Text', level ? '结束本关' : '结束本局');
      this.node('Revive Button').active = ad;
      this.node('Attempt Tip').active = !ad;
      this.enable('Quick Retry', !info.adPending);
      this.enable('Revive Button', info.adReady && !info.adPending);
      this.enable('Give Up Button', !info.adPending);
    }
    if (flight.state === 'result') {
      const won = flight.completed;
      this.setText('Result Heading', won ? '月门已抵达' : info.record ? '刷新无尽纪录！' : '本局结束');
      this.setText('Result Stars', won ? '★'.repeat(info.resultStars) + '☆'.repeat(3 - info.resultStars) : level ? '飞行 ' + progress + '%' : '穿越 ' + flight.score + ' 门');
      let status = summary + '\n' + hitCause + ' · ' + advice;
      if (won && level) {
        const targets = level.targets.map(target => {
          const met = levelTargetMet(level, target.kind, flight);
          let label = target.label;
          if (target.kind === 'collect') label = '月华 ' + flight.collected + '/' + level.targetCollectibles + '（需 ' + target.value + ' 枚）';
          if (target.kind === 'perfect' && !met) {
            label = flight.revived ? '本局已复活，三星需全收集且不复活'
              : '离三星还差 ' + (level.targetCollectibles - flight.collected) + ' 枚月华';
          }
          return (met ? '已达成' : '未达成') + ' · ' + label;
        }).join('\n');
        status = targets + '\n' + (info.progressSaved ? '进度已保存到本机' : '保存失败，进度暂存于本次游戏');
      }
      this.setText('Result Status', status);
      this.setText('Result Streak', streak);
      this.node('Next Level').active = won;
      this.buttonStyles.set('Retry', won ? 'secondary' : 'primary');
      this.buttonEnabled.delete('Retry');
      this.enable('Retry', true);
      this.setText('Retry Text', won ? '再战本关' : '免费再试一次');
      this.node('Next Level').setPosition(0, -91);
      this.node('Retry').setPosition(0, won ? -145 : -96);
      this.node('Return from Result').setPosition(0, won ? -204 : -158);
      this.setText('Return from Result Text', level ? '返回星图' : '返回地图');
      this.setText('Next Level Text', level?.index === 8 ? level.chapter < 6 ? '查看下一章' : '返回星图' : '下一关');
    }
  }

  private drawMap(info: Presentation) {
    this.groups.get('Map')!.active = true;
    const signature = JSON.stringify([info.progress.unlockedLevel, info.progress.totalStars, info.progress.levelStars]);
    if (signature === this.mapSignature) return;
    this.mapSignature = signature;
    this.setText('Map Stars', '已点亮 ' + info.progress.totalStars + ' / 144 颗月华星');
    for (const chapter of LEVEL_CATALOG) {
      const unlocked = isChapterUnlocked(chapter.id, info.progress.unlockedLevel);
      const card = this.node('Chapter Card ' + chapter.id);
      card.getComponent(Button)!.interactable = unlocked;
      this.paintPanel(card, unlocked ? '#F3EBD9' : '#D9DCE5', 246, unlocked ? chapter.themeColor : '#ADB5C2');
      this.labels.get('Chapter Card ' + chapter.id + ' Text')!.color = color(unlocked ? '#27354A' : '#494E62');
      this.labels.get('Chapter Caption ' + chapter.id)!.color = color(unlocked ? '#364D53' : '#494E62');
      this.sprites.get('Chapter Emblem ' + chapter.id)!.color = unlocked ? Color.WHITE : color('#B0B8BF');
      const completed = chapter.levels.filter((level) => info.progress.levelStars[level.id] > 0).length;
      this.setText('Chapter Caption ' + chapter.id, unlocked ? completed + ' / 8 关已完成' : '通关第 ' + (chapter.id - 1) + ' 章解锁');
      this.node('Chapter Lock ' + chapter.id).active = !unlocked;
    }
  }

  private drawPickupFeedback(flight: Flight) {
    // Gameplay time freezes in the pause and resume overlays.
    const time = flight.elapsed;
    while (this.sparks.length && time - this.sparks[0].time >= .58) this.sparks.shift();
    const graphics = this.node('Pickup Sparks').getComponent(Graphics)!;
    const count = this.node('Pickup Count');
    count.active = graphics.node.active = flight.state === 'playing' && this.sparks.length > 0;
    if (!count.active) return;
    graphics.clear();
    for (const spark of this.sparks) {
      const t = (time - spark.time) / .58;
      const alpha = Math.round(255 * (1 - t * t));
      graphics.strokeColor = color('#FFF1AE', alpha * (1 - t));
      graphics.lineWidth = 2 * (1 - t);
      graphics.circle(spark.x, spark.y, 13 + 28 * t);
      graphics.stroke();
      graphics.fillColor = color('#FFDF79', alpha);
      for (let i = 0; i < 10; i++) {
        const phi = i * Math.PI / 5 + .3;
        const reach = 12 + (1 - (1 - t) ** 3) * (i % 2 ? 42 : 29);
        const x = spark.x + reach * Math.cos(phi) - 26 * t;
        const y = spark.y + reach * Math.sin(phi) + 21 * t - 16 * t * t;
        const size = (i % 2 ? 3.5 : 2.2) * (1 - t * t);
        graphics.moveTo(x, y + size * 1.5);
        graphics.lineTo(x + size, y);
        graphics.lineTo(x, y - size * 1.5);
        graphics.lineTo(x - size, y);
        graphics.close();
      }
      graphics.fill();
    }
    const newest = this.sparks[this.sparks.length - 1];
    const t = (time - newest.time) / .58;
    const scale = Math.min(1, (1 - t) * 6) * (1 + .14 * Math.sin(t * Math.PI));
    count.setScale(scale, scale, 1);
    count.setPosition(PLAYER_X - WIDTH / 2 - 31, newest.y + 54 + 30 * t);
  }

  private drawFeedback(flight: Flight, info: Presentation) {
    const flying = flight.state === 'playing';
    this.drawPickupFeedback(flight);
    const x = PLAYER_X - WIDTH / 2;
    const y = HEIGHT / 2 - flight.y;
    const tap = this.node('Tap Cue');
    tap.active = flying && !info.firstTap && !flight.revived && !flight.score;
    if (tap.active) tap.setPosition(x + 116, y + 20 + Math.sin(flight.elapsed * 6) * 5);

    const badge = this.node('Pass Badge');
    const flash = info.scoreFlash / .85;
    const graze = flight.lastPass === 'graze';
    const accent = graze ? '#91FFF2' : '#FFDF8E';
    badge.active = flying && flash > 0 && flight.lastPass !== 'normal';
    if (badge.active) {
      this.setText('Pass Rating', graze ? '极限擦边' : flight.combo > 1 ? '完美  ·  ' + flight.combo + ' 连击' : '完美穿越');
      this.labels.get('Pass Rating')!.color = color(accent);
      badge.setPosition(0, this.height / 2 - this.safeTop - 99 - flash * 12);
      const scale = Math.min(1, flash * 6) * (1 + .1 * Math.sin((1 - flash) * Math.PI));
      badge.setScale(scale, scale, 1);
    }

    const trail = this.node('Starlight Trail').getComponent(Graphics)!;
    const last = this.trail[this.trail.length - 1];
    if (!flying || (last && last.x > flight.distance)) this.trail.length = 0;
    trail.node.active = flying;
    if (flying) {
      trail.clear();
      if (!this.trail.length || flight.distance - last.x >= 6) this.trail.push({ x: flight.distance, y });
      while (this.trail.length && flight.distance - this.trail[0].x > 85) this.trail.shift();
      trail.fillColor = color(accent, 195);
      for (const point of this.trail) {
        const lag = flight.distance - point.x;
        trail.circle(x - 30 - lag, point.y - 8, 3.6 - lag * .036);
      }
      trail.fill();
      if (badge.active && flash > .35) {
        trail.fillColor = color(accent, Math.round((flash - .35) * 350));
        for (let i = 0; i < 10; i++) {
          const phi = i * Math.PI / 5 + .25;
          const radius = 27 + (1 - flash) * (i % 2 ? 62 : 84);
          trail.circle(x + Math.cos(phi) * radius, y + Math.sin(phi) * radius, i % 2 ? 2 : 3);
        }
        trail.fill();
      }
    }

    const petals = this.node('Osmanthus Petals').getComponent(Graphics)!;
    petals.node.active = info.selectedChapter === 2 && flight.mode === 'level';
    if (petals.node.active) {
      petals.clear();
      petals.fillColor = color('#FFD483', 155);
      for (let i = 0; i < 18; i++) {
        const px = this.width / 2 - (i * 137 + flight.distance * .23) % this.width;
        const py = this.height / 2 - (i * 233 + flight.elapsed * (17 + i % 4 * 5)) % this.height;
        const tilt = Math.sin(i + flight.elapsed * 2) * 3;
        petals.moveTo(px - 4, py - tilt);
        petals.quadraticCurveTo(px, py + 4, px + 4, py + tilt);
        petals.quadraticCurveTo(px, py - 4, px - 4, py - tilt);
        petals.close();
      }
      petals.fill();
    }
  }

  private drawLevels(info: Presentation) {
    this.groups.get('Levels')!.active = true;
    const signature = JSON.stringify([info.selectedChapter, info.progress.unlockedLevel, info.progress.levelStars, info.progressSaved]);
    if (signature === this.levelSignature) return;
    this.levelSignature = signature;
    const chapter = getChapter(info.selectedChapter);
    this.setText('Level Heading', chapter.title);
    this.setText('Level Subtitle', chapter.subtitle);
    this.setText('Level Stars', '本章 ' + chapter.levels.reduce((sum, level) => sum + (info.progress.levelStars[level.id] ?? 0), 0) + ' / 24 星');
    this.setText('Level Tip', info.progressSaved ? '进度保存在本机 · 点击关卡查看详情' : '本地保存失败，请释放存储后重试');
    for (const level of chapter.levels) {
      const unlocked = info.progress.unlockedLevel >= (chapter.id - 1) * 8 + level.index;
      const stars = info.progress.levelStars[level.id] ?? 0;
      const node = this.node('Level Card ' + level.index);
      node.getComponent(Button)!.interactable = unlocked;
      const current = info.progress.unlockedLevel === (chapter.id - 1) * 8 + level.index;
      this.paintPanel(node, unlocked ? '#F9E6BE' : '#526A71', 255, current ? '#FFF0C5' : stars > 0 ? '#F5D48E' : '#B8C5BC', 33);
      const preview = this.sprites.get('Level Preview ' + level.index)!;
      preview.spriteFrame = this.levelPreviews[(chapter.id - 1) * 8 + level.index - 1];
      preview.color = Color.WHITE;
      const shade = this.node('Level Preview Shade ' + level.index).getComponent(Graphics)!;
      shade.clear();
      if (!unlocked) {
        shade.fillColor = color('#173543', 66);
        shade.circle(0, 0, 30);
        shade.fill();
      }
      this.node('Level Lock ' + level.index).active = !unlocked;
      this.labels.get('Level Card ' + level.index + ' Text')!.color = color('#27354A');
      this.setText('Level Caption ' + level.index, level.title);
      this.setText('Level Star ' + level.index, stars > 0 ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : '');
      this.node('Level Star Plaque ' + level.index).active = stars > 0;
    }
  }

  private drawBriefing(info: Presentation) {
    this.groups.get('Briefing')!.active = true;
    const level = getLevel(info.selectedLevel)!;
    this.sprites.get('Briefing Emblem')!.spriteFrame = this.art!.emblems[level.chapter - 1];
    this.setText('Briefing Chapter', getChapter(level.chapter).title + '  ·  第 ' + level.index + ' 关' + (level.speed ? '  ·  ' + Math.round(level.finishDistance / level.speed) + '秒' : ''));
    this.setText('Briefing Title', level.title);
    const behavior = level.course.find((beat) => beat.behavior !== 'static')?.behavior ?? 'static';
    this.setText('Briefing Hint', (level.challengeHint ?? (behavior === 'static' ? '跟着月光练习，穿过第一道云门' : BEHAVIOR_COPY[behavior])) + '\n轻点上升，松手下落');
    level.targets.forEach((target, index) => {
      const count = target.kind === 'collect' ? '（' + target.value + '/' + level.targetCollectibles + ' 枚）' : '';
      this.setText('Briefing Target ' + (index + 1), '★'.repeat(index + 1) + '  ' + target.label + count);
    });
  }

  private makePair(): PairView {
    const parent = this.groups.get('World')!;
    const index = this.pairs.length;
    const warning = this.make('Obstacle Warning ' + index, parent, WIDTH, HEIGHT).addComponent(Graphics);
    return {
      sky: this.picture('Upper ' + index, this.hazards[0], parent, 120),
      ground: this.picture('Lower ' + index, this.hazards[3], parent, 120),
      bolt: this.picture('Bolt ' + index, this.hazards[6], parent, 24),
      warning,
    };
  }

  private drawMoonlights(flight: Flight) {
    const lights = this.node('Moonlights');
    lights.active = flight.mode === 'level';
    if (!lights.active) return;
    // Only allocate sprites for the visible span, including wide tablet screens.
    const glow = this.node('Moonlight Glow').getComponent(Graphics)!;
    glow.clear();
    let visible = 0;
    for (const item of flight.collectibles) {
      if (item.collected || item.x < -this.edge - 26 || item.x > WIDTH + this.edge + 26) continue;
      let sprite = this.pickups[visible];
      if (!sprite) {
        sprite = this.picture('Moonlight ' + visible, this.oldFrames.get('Title Spark Left')!, lights, 23);
        this.pickups.push(sprite);
      }
      visible++;
      const x = item.x - WIDTH / 2;
      const y = HEIGHT / 2 - item.y;
      const pulse = Math.sin(flight.elapsed * 5 - item.index * .9);
      const tint = item.kind === 'risk' ? '#FFAC68' : item.kind === 'reward' ? '#FFE582' : '#FFF1BB';
      const scale = 1 + pulse * .08;
      sprite.node.active = true;
      sprite.node.setPosition(x, y);
      sprite.node.setScale(scale, scale, 1);
      glow.fillColor = color(tint, 85);
      glow.circle(x, y, 20 + pulse * 2);
      glow.fill();
      glow.fillColor = color('#593622', 170);
      glow.circle(x, y, 14);
      glow.fill();
      glow.strokeColor = color(tint);
      glow.lineWidth = 1.5;
      glow.circle(x, y, 14);
      if (item.kind === 'risk') glow.circle(x, y, 17);
      glow.stroke();
      if (item.kind === 'reward') {
        glow.fillColor = color('#FFF3BC');
        for (let i = 0; i < 3; i++) {
          const angle = flight.elapsed * 2.4 + i * Math.PI * 2 / 3;
          glow.circle(x + 19 * Math.cos(angle), y + 19 * Math.sin(angle), 1.9);
        }
        glow.fill();
      }
    }
    for (let i = visible; i < this.pickups.length; i++) this.pickups[i].node.active = false;
  }

  private drawWorld(flight: Flight) {
    const world = this.groups.get('World')!;
    for (let index = 0; index < Math.max(this.pairs.length, flight.pairs.length); index += 1) {
      if (!this.pairs[index]) this.pairs.push(this.makePair());
      const view = this.pairs[index];
      const pair = flight.pairs[index];
      const extent = pair ? Math.max(120, pair.skyWidth / 2, pair.groundWidth / 2) : 120;
      const visible = !!pair && pair.x > -extent - this.edge && pair.x < WIDTH + extent + this.edge;
      view.sky.node.active = view.ground.node.active = visible;
      view.bolt.node.active = view.warning.node.active = false;
      if (!visible) continue;
      const skyIndex = { cloud: 0, lightning: 1, wheel: 2 }[pair.sky];
      const groundIndex = { mountain: 3, pillar: 4, fireball: 5 }[pair.ground];
      const frames = pair.endlessArt ? this.art!.endlessHazards : pair.illustrated ? this.art!.hazards : this.hazards;
      const shapes = pair.endlessArt ? ENDLESS_SHAPES : STORYBOOK_SHAPES;
      view.sky.spriteFrame = frames[skyIndex];
      view.ground.spriteFrame = frames[groundIndex];
      const sh = pair.skyWidth * (pair.illustrated ? shapes[skyIndex].aspect : view.sky.spriteFrame!.originalSize.height / view.sky.spriteFrame!.originalSize.width);
      const gh = pair.groundWidth * (pair.illustrated ? shapes[groundIndex].aspect : view.ground.spriteFrame!.originalSize.height / view.ground.spriteFrame!.originalSize.width);
      view.sky.node.getComponent(UITransform)!.setContentSize(pair.skyWidth, sh);
      view.ground.node.getComponent(UITransform)!.setContentSize(pair.groundWidth, gh);
      view.sky.node.setPosition(pair.x - WIDTH / 2, HEIGHT / 2 - pair.skyY);
      view.ground.node.setPosition(pair.x - WIDTH / 2, HEIGHT / 2 - (pair.illustrated || pair.ground === 'fireball' ? pair.groundY : pair.lower + gh / 2));
      view.sky.node.angle = pair.illustrated ? 0 : pair.sky === 'wheel' ? -pair.rotation * 180 / Math.PI : 0;
      view.ground.node.angle = 0;
      const chapter = getLevel(flight.levelId)?.chapter ?? 1;
      const theme = pair.illustrated || flight.mode === 'endless' ? '#FFFFFF' : getChapter(chapter).themeColor;
      view.sky.color = view.ground.color = color(theme, pair.solid ? 255 : pair.telegraph ? 145 : 58);
      if (!pair.illustrated && pair.ground !== 'fireball') {
        const height = this.height - this.worldY - pair.lower;
        view.ground.node.getComponent(UITransform)!.setContentSize(pair.groundWidth, height);
        view.ground.node.setPosition(pair.x - WIDTH / 2, HEIGHT / 2 - pair.lower - height / 2);
      }
      if (!pair.illustrated && pair.sky === 'lightning' && pair.phase === 'strike') {
        view.bolt.node.active = true;
        const height = Math.max(0, pair.upper - pair.skyY - 8);
        view.bolt.node.getComponent(UITransform)!.setContentSize(24, height);
        view.bolt.node.setPosition(pair.x - WIDTH / 2, HEIGHT / 2 - pair.skyY - 8 - height / 2);
      }
      this.drawWarning(view.warning, pair);
    }
    this.drawMoonlights(flight);
    const flow = this.node('Mechanic Flow').getComponent(Graphics)!;
    flow.clear();
    const active = flight.pairs.find(pair => pair.x > PLAYER_X - 120 && pair.x < WIDTH + 40 && !pair.scored);
    this.node('Rabbit Guide').active = active?.behavior === 'rabbit-guide';
    if (active?.behavior === 'rabbit-guide') {
      const item = flight.collectibles.find(item => !item.collected && item.x > PLAYER_X - 25);
      const targetX = item ? item.x : active.x;
      const targetY = item ? item.y : active.center;
      this.node('Rabbit Guide').setPosition(Math.min(WIDTH - 30, targetX) - WIDTH / 2, HEIGHT / 2 - targetY - 42);
      flow.fillColor = color('#FFECC3', 220);
      for (let step = 0.15; step < 1; step += 0.16) {
        flow.circle(PLAYER_X - WIDTH / 2 + (targetX - PLAYER_X) * step, HEIGHT / 2 - flight.y - (targetY - flight.y) * step, 2.5);
      }
      flow.fill();
    }
    for (const current of flight.pairs) {
      if (current.behavior !== 'cloud-current' || current.x < PLAYER_X - 120 || current.x > WIDTH + 55) continue;
      const direction = (current.wind ?? Math.sin(current.age * 1.5 + current.offset)) > 0 ? -1 : 1;
      flow.strokeColor = color(direction > 0 ? '#A1FFF0' : '#FFD098', 240);
      flow.lineWidth = 2.5;
      for (let index = 0; index < 3; index += 1) {
        const x = current.x - WIDTH / 2 - 70 + index * 20;
        const y = HEIGHT / 2 - current.center + direction * (9 + Math.sin(current.age * 5 - index) * 6);
        flow.moveTo(x - 5, y - direction * 8);
        flow.lineTo(x, y);
        flow.lineTo(x + 5, y - direction * 8);
        flow.moveTo(x, y - direction * 17);
        flow.lineTo(x, y);
      }
      flow.stroke();
      if (current.tuning && flight.levelId.startsWith('chapter-2-')) {
        flow.fillColor = color(direction > 0 ? '#B2FFDF' : '#FFCE75', 230);
        for (let i = 0; i < 7; i++) {
          const phase = (flight.elapsed * .95 + i * .37) % 1;
          const px = current.x - WIDTH / 2 - 86 + i * 11 + Math.sin(phase * 6) * 4;
          const py = HEIGHT / 2 - current.center + (phase - .5) * direction * 116;
          if (Math.abs(phase - .5) < .17) continue;
          flow.ellipse(px, py, 2, 4);
        }
        flow.fill();
      }
    }
    const portal = this.node('Portal');
    portal.active = flight.mode === 'level' && flight.portalX < WIDTH + 100 && flight.portalX > PLAYER_X - 30;
    portal.setPosition(flight.portalX - WIDTH / 2, HEIGHT / 2 - flight.finishY);
    this.sprites.get('Portal Art')!.spriteFrame = this.art!.emblems[5];
    this.attacks!.draw(flight, this.width);
    if (flight.wave) this.node('Attack Cues').setSiblingIndex(world.children.length - 1);
    const actor = this.sprites.get('Flight Character')!;
    const hit = flight.state === 'dying' || flight.state === 'reviveOffer' || (flight.state === 'result' && !flight.completed);
    const cue = this.node('Hit Cue').getComponent(Graphics)!;
    cue.clear(); cue.node.active = !!flight.lastHit && hit;
    if (flight.lastHit && hit) {
      cue.lineWidth = 3; cue.strokeColor = color('#FFD0BA');
      cue.circle(flight.lastHit.x - WIDTH / 2, HEIGHT / 2 - flight.lastHit.y, 24 + Math.min(1, flight.deathTime / 0.42) * 8);
      cue.stroke();
    }
    actor.spriteFrame = this.poses[hit ? 4 : flight.flapTime > 0.13 ? 2 : flight.flapTime > 0 ? 1 : flight.velocity > 70 ? 3 : 0];
    actor.node.setPosition(PLAYER_X - WIDTH / 2 - 7.7, HEIGHT / 2 - flight.y - 8.4);
    actor.node.angle = -flight.angle * 180 / Math.PI;
    actor.color = flight.invincibleTime > 0 ? color('#FFFFFF', Math.sin(flight.elapsed * 22) > 0 ? 150 : 255) : Color.WHITE;
    if (!flight.lastHit?.shot) actor.node.setSiblingIndex(world.children.length - 1);
  }

  private drawWarning(graphics: Graphics, pair: Obstacle) {
    graphics.clear();
    if (pair.illustrated && pair.tuning && pair.telegraph) {
      graphics.node.active = true; graphics.lineWidth = 2.5; graphics.strokeColor = color('#FFE6A8');
      const x = pair.x - WIDTH / 2;
      for (const y of [HEIGHT / 2 - pair.upper + 10, HEIGHT / 2 - pair.lower - 10]) {
        graphics.circle(x, y, 6); graphics.moveTo(x - 24, y); graphics.lineTo(x - 13, y);
        graphics.moveTo(x + 13, y); graphics.lineTo(x + 24, y);
      }
      graphics.stroke(); return;
    }
    // The old pale corridor bracket was read as an in-world vertical barrier.
    // Illustrated hazards already communicate their mechanic through motion and HUD hints.
    const warning = !pair.illustrated && (pair.telegraph || pair.sky === 'lightning' && pair.phase === 'warning');
    graphics.node.active = warning;
    if (!warning) return;
    graphics.lineWidth = 2;
    graphics.strokeColor = color('#FFE6A8', 210);
    const x = pair.x - WIDTH / 2;
    const upper = HEIGHT / 2 - pair.upper;
    const lower = HEIGHT / 2 - pair.lower;
    graphics.moveTo(x - 30, upper - 8);
    graphics.lineTo(x - 42, upper - 8);
    graphics.lineTo(x - 42, lower + 8);
    graphics.lineTo(x - 30, lower + 8);
    graphics.stroke();
  }
}
