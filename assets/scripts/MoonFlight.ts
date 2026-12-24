import {
  _decorator, assetManager, AudioClip, AudioSource, Button, Component, Director, director, EventKeyboard, EventTouch,
  Game, game, Input, input, KeyCode, Node, ResolutionPolicy, screen, SpriteFrame, sys, view,
} from 'cc';
import { Flight, HEIGHT, PREPARATION_COUNTDOWN_SECONDS, WIDTH } from './Flight';
import type { FlightEvent, FlightState } from './Flight';
import { MoonStage } from './MoonStage';
import type { Presentation } from './MoonStage';
import { calculateLevelStars, getChapter } from './LevelCatalog';
import type { LevelDefinition } from './LevelCatalog';
import { ProgressStore } from './ProgressStore';
import { RewardedAdService } from './RewardedAdService';
import { createDeviceStorage } from './DeviceStorage';

const { ccclass, property } = _decorator;
const SAVE_KEY = 'change-wont-fly-v1';
const deviceStorage = createDeviceStorage({
  getItem: (key) => sys.localStorage.getItem(key),
  setItem: (key, value) => sys.localStorage.setItem(key, value),
});

interface SavedGame { best: number; muted: boolean }

function readSave(): SavedGame {
  try {
    const raw = deviceStorage.getItem(SAVE_KEY);
    const saved = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return {
      best: Number.isSafeInteger(saved?.best) && saved.best > 0 ? saved.best : 0,
      muted: saved?.muted === true,
    };
  } catch {
    return { best: 0, muted: false };
  }
}

type WeChatWindow = { getMenuButtonBoundingClientRect?(): { top: number; bottom: number; left: number; width: number } };
declare const wx: WeChatWindow | undefined;

@ccclass('MoonFlight')
export class MoonFlight extends Component {
  @property(Node)
  stageRoot: Node | null = null;

  @property({ type: [SpriteFrame], tooltip: '顺序为待机、上拍、下拍、下落、受击' })
  poses: SpriteFrame[] = [];

  @property({ type: [SpriteFrame], tooltip: '顺序为乌云、雷云、风火轮、山峰、石柱、火球、闪电' })
  hazards: SpriteFrame[] = [];

  @property(SpriteFrame)
  mutedIcon: SpriteFrame | null = null;

  @property(SpriteFrame)
  startupFrame: SpriteFrame | null = null;

  @property(AudioSource)
  music: AudioSource | null = null;

  @property(AudioSource)
  effects: AudioSource | null = null;

  @property(AudioClip)
  flapSound: AudioClip | null = null;

  @property(AudioClip)
  scoreSound: AudioClip | null = null;

  @property(AudioClip)
  hitSound: AudioClip | null = null;

  @property({ tooltip: '微信激励视频广告位 ID，留空时复活按钮会进入不可用状态' })
  rewardedVideoAdUnitId = '';

  private readonly flight = new Flight((event, score) => this.onFlightEvent(event, score));
  private readonly progressStore = new ProgressStore(deviceStorage);
  private readonly info: Presentation = {
    screen: 'home',
    best: 0,
    muted: false,
    record: false,
    time: 0,
    scoreFlash: 0,
    selectedChapter: 1,
    selectedLevel: '',
    progress: this.progressStore.load(),
    resultStars: 0,
    resultCompleted: false,
    reviveVisible: false,
    reviveHint: '完整观看广告，从月光驿站继续',
    adPending: false,
    startupProgress: (globalThis as { __moonStartupProgress?: number }).__moonStartupProgress ?? 0,
    progressSaved: true,
  };
  private readonly buttons = new Map<Node, () => void>();
  private stage?: MoonStage;
  private visible = true;
  private renderedState?: FlightState;
  private dirty = true;
  private currentLevel?: LevelDefinition;
  private adService?: RewardedAdService;
  private reviveRequestPending = false;
  private artworkReady = false;
  private runId = 0;

  start() {
    if (!this.stageRoot || !this.mutedIcon || !this.startupFrame || this.poses.length !== 5 || this.hazards.length !== 7) {
      throw new Error('MoonFlight needs its scene root and all sprite frames.');
    }
    Object.assign(this.info, readSave());
    this.info.progress = this.progressStore.load();
    this.adService = new RewardedAdService(this.rewardedVideoAdUnitId);
    this.stage = new MoonStage(this.stageRoot, this.poses, this.hazards, this.mutedIcon, this.startupFrame);
    this.bindButton('Start', this.openMap);
    this.bindButton('Endless', this.startEndless);
    this.bindButton('Pause', this.pauseFlight);
    this.bindButton('Sound', this.toggleMute);
    this.bindButton('Resume', this.resumeFlight);
    this.bindButton('Return from Pause', this.returnHome);
    this.bindButton('Retry', this.retryCurrent);
    this.bindButton('Return from Result', this.returnFromResult);
    this.bindButton('Next Level', this.nextLevel);
    this.bindButton('Begin Level', this.beginSelectedLevel);
    this.bindButton('Briefing Back', () => this.openLevels(this.info.selectedChapter));
    this.bindButton('Map Back', this.returnHome);
    this.bindButton('Levels Back', this.openMap);
    this.bindButton('Revive Button', this.requestRevive);
    this.bindButton('Quick Retry', this.retryCurrent);
    this.bindButton('Give Up Button', this.giveUpAfterDeath);
    for (let index = 1; index <= 6; index += 1) {
      const chapter = index;
      this.bindButton('Chapter Card ' + chapter, () => this.openLevels(chapter));
    }
    for (let index = 1; index <= 8; index += 1) {
      const levelIndex = index;
      this.bindButton('Level Card ' + levelIndex, () => this.startSelectedLevel(levelIndex));
    }
    this.stage.node('Touch Surface').on(Node.EventType.TOUCH_START, this.tapFlight, this);
    input.on(Input.EventType.KEY_DOWN, this.keyDown, this);
    game.on(Game.EVENT_HIDE, this.hide, this);
    game.on(Game.EVENT_SHOW, this.show, this);
    view.on('canvas-resize', this.layout, this);
    this.layout();
    this.refresh();
    void this.loadArtwork();
    if (sys.isBrowser) game.canvas?.focus({ preventScroll: true });
  }

  private async loadArtwork() {
    try {
      const setProgress = (progress: number) => {
        if (!this.isValid) return;
        this.info.startupProgress = Math.max(this.info.startupProgress, progress);
        this.refresh();
      };
      setProgress(0.6);
      const bundle = await new Promise<import('cc').AssetManager.Bundle>((resolve, reject) => {
        assetManager.loadBundle('storybook', {
          onFileProgress: (event: { progress?: number }) => setProgress(0.6 + 0.12 * Math.min(1, (event.progress ?? 0) / 100)),
        }, (error, value) => error ? reject(error) : resolve(value));
      });
      setProgress(0.74);
      let finished = 0;
      const paths = ['map-overview', 'chapter-1-scene',
        ...Array.from({ length: 6 }, (_, index) => 'chapter-' + (index + 1)),
        ...Array.from({ length: 6 }, (_, index) => 'hazard-' + (index + 1)), 'level-previews',
        ...Array.from({ length: 6 }, (_, index) => 'endless-' + (index + 1))];
      const load = (path: string) => new Promise<SpriteFrame>((resolve, reject) => {
        bundle.load(path + '/spriteFrame', SpriteFrame, (error, value) => {
          if (error) { reject(error); return; }
          setProgress(0.74 + 0.25 * (++finished / paths.length));
          resolve(value);
        });
      });
      const frames = await Promise.all(paths.map(load));
      if (!this.isValid) return;
      setProgress(1);
      await new Promise<void>((resolve) => {
        const timeout = setTimeout(resolve, 250);
        director.once(Director.EVENT_AFTER_DRAW, () => {
          clearTimeout(timeout);
          resolve();
        });
      });
      if (!this.isValid) return;
      this.stage!.setArtwork({ map: frames[0], scene: frames[1], emblems: frames.slice(2, 8), hazards: frames.slice(8, 14), levelPreviews: frames[14], endlessHazards: frames.slice(15, 21) });
      this.artworkReady = true;
      this.layout();
      this.refresh();
    } catch (error) {
      console.error('Moon palace artwork failed to load:', error);
      this.stage?.showAssetError();
      this.refresh();
    }
  }

  onDestroy() {
    this.adService?.dispose();
    this.stage?.dispose();
    this.stage?.node('Touch Surface').off(Node.EventType.TOUCH_START, this.tapFlight, this);
    for (const [node, action] of this.buttons) node.off(Button.EventType.CLICK, action, this);
    input.off(Input.EventType.KEY_DOWN, this.keyDown, this);
    game.off(Game.EVENT_HIDE, this.hide, this);
    game.off(Game.EVENT_SHOW, this.show, this);
    view.off('canvas-resize', this.layout, this);
  }

  private bindButton(name: string, action: () => void) {
    const node = this.stage!.node(name);
    node.on(Button.EventType.CLICK, action, this);
    this.buttons.set(node, action);
  }

  private layout() {
    if (!this.stage) return;
    const window = screen.windowSize;
    const portrait = window.width / window.height <= WIDTH / HEIGHT;
    view.setDesignResolutionSize(WIDTH, HEIGHT, portrait ? ResolutionPolicy.FIXED_WIDTH : ResolutionPolicy.FIXED_HEIGHT);
    const visible = view.getVisibleSize();
    const safe = sys.getSafeAreaRect(false);
    const menu = typeof wx !== 'undefined' ? wx.getMenuButtonBoundingClientRect?.() : undefined;
    const menuScale = screen.devicePixelRatio / view.getScaleY();
    const paddingX = Math.max(0, (visible.width - WIDTH) / 2);
    this.stage.layout(
      visible.width, visible.height,
      visible.height - safe.yMax, safe.y,
      menu?.width ? menu.bottom * menuScale : 0,
      menu?.width ? menu.left * menuScale - paddingX : Infinity,
    );
    this.flight.setBounds(-this.stage.worldY, this.stage.height - this.stage.worldY, this.stage.edge);
    this.refresh();
  }

  private save() {
    const { best, muted } = this.info;
    try {
      deviceStorage.setItem(SAVE_KEY, JSON.stringify({ best, muted }));
    } catch {
      // Keep the current session playable even if storage is disabled.
    }
  }

  private startFlight() {
    this.info.record = false;
    this.info.scoreFlash = 0;
    this.flight.start(Math.floor(Math.random() * 4294967296));
    if (!this.info.muted) {
      this.music?.stop();
      this.music?.play();
    }
  }

  private openMap() {
    if (!this.artworkReady) return;
    this.music?.stop();
    this.flight.reset();
    this.currentLevel = undefined;
    this.info.screen = 'map';
    this.info.reviveVisible = false;
    this.refresh();
  }

  private openLevels(chapterId: number) {
    const chapter = getChapter(chapterId);
    if (chapter.unlockStars > this.info.progress.totalStars) return;
    this.info.selectedChapter = chapterId;
    this.info.screen = 'levels';
    this.info.reviveVisible = false;
    this.refresh();
  }

  private startSelectedLevel(index: number) {
    const chapter = getChapter(this.info.selectedChapter);
    const level = chapter.levels[index - 1];
    if (!level) return;
    const unlockIndex = (chapter.id - 1) * 8 + index;
    if (this.info.progress.unlockedLevel < unlockIndex) return;
    this.currentLevel = level;
    this.info.selectedLevel = level.id;
    this.info.screen = 'briefing';
    this.refresh();
  }

  private beginSelectedLevel() {
    if (this.currentLevel && this.artworkReady) this.startLevel(this.currentLevel);
  }

  private startLevel(level: LevelDefinition) {
    this.runId += 1;
    this.currentLevel = level;
    this.info.screen = 'run';
    this.info.selectedLevel = level.id;
    this.info.resultStars = 0;
    this.info.resultCompleted = false;
    this.info.reviveVisible = false;
    this.info.record = false;
    this.info.scoreFlash = 0;
    this.flight.startLevel(level, PREPARATION_COUNTDOWN_SECONDS);
    this.music?.stop();
    this.refresh();
  }

  private startEndless() {
    this.runId += 1;
    if (!this.artworkReady) return;
    this.currentLevel = undefined;
    this.info.screen = 'run';
    this.info.selectedLevel = '';
    this.info.resultCompleted = false;
    this.info.resultStars = 0;
    this.info.reviveVisible = false;
    this.info.record = false;
    this.info.scoreFlash = 0;
    this.flight.start(Math.floor(Math.random() * 4294967296));
    if (!this.info.muted) {
      this.music?.stop();
      this.music?.play();
    }
    this.refresh();
  }

  private retryCurrent() {
    if (this.reviveRequestPending) return;
    if (this.currentLevel) this.startLevel(this.currentLevel);
    else this.startEndless();
  }

  private returnFromResult() {
    if (this.currentLevel) this.openLevels(this.currentLevel.chapter);
    else this.openMap();
  }

  private nextLevel() {
    if (!this.currentLevel || !this.flight.completed) return;
    const chapter = getChapter(this.currentLevel.chapter);
    const next = chapter.levels[this.currentLevel.index];
    if (next && this.info.progress.unlockedLevel >= (next.chapter - 1) * 8 + next.index) {
      this.startLevel(next);
      return;
    }
    const nextChapter = getChapter(chapter.id + 1);
    if (nextChapter.id > chapter.id && nextChapter.unlockStars <= this.info.progress.totalStars) {
      this.openLevels(nextChapter.id);
      return;
    }
    this.openLevels(chapter.id);
  }

  private pauseFlight() {
    this.flight.pause();
    this.music?.pause();
    this.refresh();
  }

  private resumeFlight() { this.flight.resume(); this.refresh(); }

  private returnHome() {
    this.runId += 1;
    this.music?.stop();
    this.flight.reset();
    this.currentLevel = undefined;
    this.info.screen = 'home';
    this.info.reviveVisible = false;
    this.refresh();
  }

  private toggleMute() {
    this.info.muted = !this.info.muted;
    this.save();
    this.refresh();
    if (this.info.muted) this.music?.pause();
    else if (this.flight.state === 'playing') this.music?.play();
  }

  private onFlightEvent(event: FlightEvent, score?: number) {
    if (event === 'score') this.info.scoreFlash = 0.6;
    if ((event === 'result' || event === 'complete' || event === 'reviveOffer') && score !== undefined && score > this.info.best) {
      this.info.best = score;
      this.info.record = true;
      this.save();
    }
    if (event === 'reviveOffer') {
      this.info.reviveVisible = true;
      this.info.reviveHint = this.flight.mode === 'endless'
        ? '完整观看广告，保留 ' + this.flight.score + ' 分继续飞行\n每局可复活一次'
        : this.currentLevel?.chapter === 1 ? '调整节奏，再挑战一次\n也可观看广告从驿站继续'
        : '完整观看广告，从月光驿站继续\n每局可复活一次';
      this.music?.pause();
      this.refresh();
    }
    if (event === 'revive') {
      this.info.reviveVisible = false;
      this.refresh();
    }
    if (event === 'complete' && this.currentLevel) {
      this.music?.stop();
      this.info.resultCompleted = true;
      const stars = this.calculateStars(this.currentLevel);
      this.info.resultStars = stars;
      this.info.progress = this.progressStore.recordLevel(this.currentLevel, stars, this.flight.collected);
      this.info.progressSaved = this.progressStore.lastSaveSucceeded;
      this.info.reviveVisible = false;
      this.refresh();
    }
    if (event === 'hit') {
      this.music?.stop();
      if (this.currentLevel) {
        this.info.progress = this.progressStore.recordAttempt(this.currentLevel.id, Math.min(99, Math.floor(this.flight.distance / this.currentLevel.finishDistance * 100)));
        this.info.progressSaved = this.progressStore.lastSaveSucceeded;
      }
    }
    const clip = event === 'flap' ? this.flapSound : event === 'score' ? this.scoreSound : event === 'hit' ? this.hitSound : null;
    if (!this.info.muted && clip) this.effects?.playOneShot(clip, 0.56);
  }

  private async requestRevive() {
    if (!this.info.reviveVisible || this.flight.state !== 'reviveOffer' || this.reviveRequestPending) return;
    this.reviveRequestPending = true;
    const requestedRun = this.runId;
    this.info.adPending = true;
    this.info.reviveHint = '正在准备广告…';
    this.refresh();
    let result;
    try { result = await this.adService?.show(); }
    catch { result = { granted: false, reason: 'error' }; }
    finally { this.reviveRequestPending = false; this.info.adPending = false; }
    if (!this.isValid) return;
    if (requestedRun !== this.runId || this.flight.state !== 'reviveOffer') { this.refresh(); return; }
    if (result?.granted) this.flight.revive();
    else {
      const end = this.flight.mode === 'endless' ? '本局' : '本关';
      this.info.reviveHint = result?.reason === 'cancelled'
        ? '广告未看完，可重试或结束' + end
        : '广告暂不可用，可重试或结束' + end;
      this.refresh();
    }
  }

  private giveUpAfterDeath() {
    if (this.reviveRequestPending) return;
    this.info.reviveVisible = false;
    this.flight.continueAfterDeath();
    this.refresh();
  }

  private refresh() {
    if (!this.stage) return;
    this.stage.draw(this.flight, this.info);
    this.renderedState = this.flight.state;
    this.dirty = false;
  }

  private calculateStars(level: LevelDefinition): number {
    return calculateLevelStars(level, this.flight);
  }

  private tapFlight(event: EventTouch) {
    if (event.getAllTouches().length <= 1) this.flight.flap();
  }

  private keyDown(event: EventKeyboard) {
    const state = this.flight.state;
    switch (event.keyCode) {
      case KeyCode.KEY_M: this.toggleMute(); break;
      case KeyCode.ESCAPE:
      case KeyCode.KEY_P:
        if (state === 'playing' || state === 'countdown') this.pauseFlight();
        else if (state === 'paused') this.resumeFlight();
        break;
      case KeyCode.SPACE:
      case KeyCode.ENTER:
      case KeyCode.ARROW_UP:
        if (state === 'ready' && this.info.screen === 'home') this.openMap();
        else if (state === 'result') this.retryCurrent();
        else if (state === 'paused') this.resumeFlight();
        else this.flight.flap();
        break;
    }
  }

  private hide() {
    this.visible = false;
    this.pauseFlight();
  }

  private show() {
    this.visible = true;
    this.layout();
  }

  update(dt: number) {
    if (!this.stage || !this.visible) return;
    const previous = this.flight.state;
    this.flight.advance(dt);
    if (this.flight.state === 'ready' && this.info.screen === 'home') this.info.time += dt;
    if (this.flight.state === 'playing') this.info.scoreFlash = Math.max(0, this.info.scoreFlash - dt);
    if (previous === 'countdown' && this.flight.state === 'playing' && !this.info.muted) this.music?.play();
    const current = this.flight.state;
    if (this.dirty || current !== this.renderedState || (current !== 'paused' && current !== 'result')) {
      this.stage.draw(this.flight, this.info);
      this.renderedState = current;
      this.dirty = false;
    }
  }
}
