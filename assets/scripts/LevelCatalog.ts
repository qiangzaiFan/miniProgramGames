export type MapMechanic =
  | 'none'
  | 'cloud-current'
  | 'frost-pulse'
  | 'star-bridge'
  | 'rabbit-guide'
  | 'moon-gate'
  | 'osmanthus-drift'
  | 'silk-rhythm'
  | 'jade-shift'
  | 'moon-tide';

export type CourseBehavior =
  | 'static'
  | 'cloud-current'
  | 'petal-drift'
  | 'silk-rhythm'
  | 'rabbit-guide'
  | 'jade-shift'
  | 'moon-tide'
  | 'moon-gate'
  | 'frost-pulse'
  | 'star-bridge';

export interface BeatTuning {
  amplitude?: number;
  periodSeconds?: number;
  phaseSeconds?: number;
  windAcceleration?: number;
  gapReduction?: number;
  skyWidth?: number;
  groundWidth?: number;
  minGap?: number;
}

export type AttackKind = 'ember' | 'frost' | 'aim' | 'split';

export interface CourseBeat {
  attack?: AttackKind;
  atDistance: number;
  center: number;
  gap: number;
  sky: 'cloud' | 'lightning' | 'wheel';
  ground: 'mountain' | 'pillar' | 'fireball';
  behavior: CourseBehavior;
  pickup: boolean;
  pickupOffset?: number;
  tuning?: BeatTuning;
}

export interface MoonPickup {
  atDistance: number;
  y: number;
  kind: 'guide' | 'risk' | 'reward';
}

export interface LevelTarget {
  kind: 'finish' | 'collect' | 'perfect';
  value: number;
  label: string;
}

export interface LevelDefinition {
  id: string;
  chapter: number;
  index: number;
  title: string;
  theme: string;
  mechanic: MapMechanic;
  seed: number;
  finishDistance: number;
  speed: number;
  challengeHint: string;
  pickups: readonly MoonPickup[];
  targetCollectibles: number;
  targets: readonly LevelTarget[];
  course: readonly CourseBeat[];
  attacks: readonly (CourseBeat & { attack: AttackKind })[];
}

export interface ChapterDefinition {
  id: number;
  title: string;
  subtitle: string;
  mechanic: MapMechanic;
  themeColor: string;
  visualTheme: string;
  levels: readonly LevelDefinition[];
}

export const CHAPTER_ONE_SPEEDS = [180, 184, 188, 192, 196, 202, 208, 216] as const;
export const CHAPTER_ONE_SECONDS = [18, 22, 25, 28, 28, 30, 32, 38] as const;
const GAPS = [240, 224, 208, 178, 188, 174, 162, 150];
const CHALLENGE_HINTS = [
  '初次踏云 · 轻点上升，松手下落，顺路摘月华',
  '风灯指路 · 看清气流方向，及时补按或松手',
  '焰珠初现 · 看见红线，轻点飞到上方',
  '冰火交替 · 红线往上躲，蓝线往下躲',
  '循兔摘月 · 玉兔指向月华，提前选择全收集路线',
  '琉璃转月 · 紫线锁定后换高度，星弹不追踪',
  '月潮夹击 · 两道光线亮起，从中间穿过',
  '章末三试 · 连门、御风、三叠月门',
];
const ROUTES: readonly (readonly number[])[] = [
  [350, 400, 310, 410, 340, 300, 405, 350],
  [350, 410, 300, 420, 315, 435, 305, 400, 325, 370],
  [350, 275, 450, 280, 440, 315, 450, 275, 430, 300, 445, 350],
  [350, 440, 265, 445, 310, 445, 270, 440, 320, 445, 270, 430, 300, 350],
  [350, 280, 450, 300, 440, 270, 450, 310, 440, 280, 450, 305, 435, 350],
  [350, 430, 280, 450, 300, 440, 270, 445, 310, 450, 280, 440, 300, 450, 285, 350],
  [350, 275, 450, 280, 440, 300, 450, 270, 435, 290, 450, 275, 440, 310, 450, 280, 430, 350],
  [350, 440, 275, 450, 290, 435, 310, 440, 280, 450, 300, 440, 270, 445, 300, 440, 280, 450, 300, 350],
];
const PATTERNS: readonly (readonly CourseBehavior[])[] = [
  ['static'],
  ['static', 'cloud-current', 'cloud-current', 'static'],
  ['static', 'petal-drift', 'static', 'petal-drift'],
  ['static', 'silk-rhythm', 'silk-rhythm', 'static'],
  ['static', 'rabbit-guide', 'rabbit-guide'],
  ['static', 'jade-shift', 'jade-shift', 'static'],
  ['static', 'moon-tide', 'moon-tide', 'static'],
  ['static', 'silk-rhythm', 'cloud-current', 'static', 'jade-shift', 'moon-gate'],
];
const RHYTHMS: readonly (readonly number[])[] = [
  [1, 1.1, 1, 1.15], [1, 0.9, 1.1, 1.25], [1, 0.95, 1, 1.3],
  [1.05, 0.92, 0.92, 1.35], [1, 1.1, 0.95, 1.3],
  [1, 0.95, 1.1, 1.35], [1, 1.05, 0.95, 1.4], [1, 0.92, 1.05, 1.4],
];

export function createChapterOneCourse(index: number, finishDistance: number): CourseBeat[] {
  const centers = ROUTES[index - 1];
  const rhythm = RHYTHMS[index - 1];
  const weights = centers.slice(1).map((_, i) => rhythm[i % rhythm.length]);
  const unit = (finishDistance - 800) / weights.reduce((sum, weight) => sum + weight, 0);
  let distance = 340;
  return centers.map((center, i) => {
    if (i) distance += weights[i - 1] * unit;
    const atDistance = Math.round(distance);
    const finale: readonly CourseBehavior[] = ['static', 'silk-rhythm', 'static', 'silk-rhythm', 'static', 'silk-rhythm', 'static', 'cloud-current', 'jade-shift', 'cloud-current', 'jade-shift', 'static', 'cloud-current', 'jade-shift', 'moon-tide', 'moon-gate', 'moon-tide', 'moon-gate', 'moon-gate', 'moon-gate'];
    const behavior = index === 8 ? finale[i]
      : PATTERNS[index - 1][i % PATTERNS[index - 1].length];
    const gap = GAPS[index - 1] + (index >= 3 && i === 0 ? 24 : 0);
    return {
      atDistance, center, gap, behavior, pickup: false,
      sky: center <= 315 ? 'cloud' : (['cloud', 'lightning', 'wheel'] as const)[i % 3],
      ground: center >= 420 ? 'mountain' : (['pillar', 'fireball', 'mountain'] as const)[i % 3],
      tuning: {
        amplitude: index < 3 ? 0 : index < 6 ? 12 : index === 6 ? 22 : 16,
        periodSeconds: index === 6 ? 4.2 : 4.8,
        phaseSeconds: (behavior === 'moon-tide' || behavior === 'moon-gate' ? 1.5 : 0) - atDistance / CHAPTER_ONE_SPEEDS[index - 1],
        windAcceleration: (i % 2 === 0 ? -1 : 1) * (index === 2 ? 210 : 260),
        gapReduction: index >= 7 ? 24 : 0,
        skyWidth: index >= 3 && center <= 315 ? 310 : 112 + (i % 3) * 6,
        groundWidth: index >= 3 && center >= 420 ? 224 : 116 + (i % 3) * 6,
        minGap: 140,
      },
    };
  });
}

interface WindLesson {
  speed: number;
  seconds: number;
  hint: string;
  // Times are measured at the gate. Negative wind lifts the player.
  gates: readonly [seconds: number, center: number, gap: number, wind: number, pickupOffset?: number][];
}

const WIND_LESSONS: readonly WindLesson[] = [
  {
    speed: 196, seconds: 23, hint: '借风上升，少点一下 · 顺风下落时松手',
    gates: [
      [1.8, 350, 236, 0], [3.9, 310, 224, -210], [5.8, 270, 212, -230, -24],
      [8.0, 350, 224, 0], [9.9, 405, 212, 190], [11.7, 445, 202, 220, 28],
      [13.9, 350, 224, 0], [15.6, 270, 200, -250], [17.3, 350, 208, 0],
      [19.0, 445, 200, 220, 36], [20.8, 350, 216, 0],
    ],
  },
  {
    speed: 204, seconds: 27, hint: '逆流过门 · 遇到下沉气流，提前轻点抬高',
    gates: [
      [1.7, 350, 218, 0], [3.6, 420, 200, 0], [5.4, 275, 196, 240, -32],
      [7.1, 440, 190, -230], [9.3, 350, 208, 0],
      [11.0, 265, 180, 280], [12.6, 450, 176, -260, 38], [14.2, 280, 184, 280],
      [16.4, 390, 210, 0], [18.1, 450, 180, -260], [19.7, 270, 176, 300, -44],
      [21.3, 445, 174, -275], [22.9, 270, 176, 300, -48], [24.8, 350, 200, 0],
    ],
  },
  {
    speed: 212, seconds: 30, hint: '中路稳过门 · 摘月华时提前飞向通道边缘',
    gates: [
      [1.7, 350, 212, 0], [3.6, 270, 182, -260, -58], [5.3, 430, 174, 240],
      [6.9, 350, 186, 0, 62], [8.9, 450, 168, -275], [10.5, 265, 166, 285],
      [12.0, 350, 180, 0, -62], [13.6, 445, 166, 265], [15.8, 350, 196, 0],
      [17.4, 270, 168, 295, 56], [19.0, 450, 164, -280], [20.5, 350, 180, 0, -64],
      [22.5, 265, 166, -270], [24.0, 445, 164, 285, 56], [25.5, 270, 166, 300],
      [27.7, 350, 194, 0],
    ],
  },
];

function windCourse(lesson: WindLesson): CourseBeat[] {
  return lesson.gates.map(([seconds, center, gap, wind, pickupOffset], i) => {
    const atDistance = Math.round(seconds * lesson.speed);
    const drift = wind === 0 && pickupOffset !== undefined;
    return {
      atDistance, center, gap, pickupOffset, pickup: pickupOffset !== undefined,
      sky: center <= 315 ? 'cloud' : (['wheel', 'cloud', 'lightning'] as const)[i % 3],
      ground: center >= 420 ? 'mountain' : (['pillar', 'fireball', 'mountain'] as const)[i % 3],
      behavior: wind ? 'cloud-current' : drift ? 'petal-drift' : 'static',
      tuning: {
        windAcceleration: wind, amplitude: drift ? 14 : 0, phaseSeconds: -atDistance / lesson.speed,
        skyWidth: center <= 315 ? 310 : 120, groundWidth: center >= 420 ? 224 : 120, minGap: 160,
      },
    };
  });
}

const CHAPTERS: readonly Omit<ChapterDefinition, 'levels'>[] = [
  { id: 1, title: '月宫云阶', subtitle: '沿着月光，学会穿越云门', mechanic: 'none', themeColor: '#d6b47c', visualTheme: 'jade-palace' },
  { id: 2, title: '桂影天河', subtitle: '读懂风向，在桂影间借风飞行', mechanic: 'cloud-current', themeColor: '#81bdb0', visualTheme: 'osmanthus-river' },
  { id: 3, title: '广寒霜原', subtitle: '看清冰纹预兆，抓住通道节拍', mechanic: 'frost-pulse', themeColor: '#a9c7e6', visualTheme: 'frost-garden' },
  { id: 4, title: '星桥流光', subtitle: '踏着星桥节奏，收集散落星辉', mechanic: 'star-bridge', themeColor: '#edc487', visualTheme: 'star-bridge' },
  { id: 5, title: '玄兔迷境', subtitle: '跟随玉兔灯火，辨认安全路线', mechanic: 'rabbit-guide', themeColor: '#df9dad', visualTheme: 'rabbit-maze' },
  { id: 6, title: '月门终章', subtitle: '穿越三重门阵，抵达广寒月门', mechanic: 'moon-gate', themeColor: '#efd88c', visualTheme: 'triple-moon-gate' },
];

const LEVEL_TITLES: readonly (readonly string[])[] = [
  ['初登云阶', '风灯回廊', '桂雨庭', '霓裳回廊', '玉兔引航', '琉璃转月', '月潮试炼', '广寒门前'],
  ['风起天河', '逆流桂渡', '浮叶逐风', '双涡回旋', '花灯长廊', '乱云归路', '风眼穿行', '云河合流'],
  ['初霜照影', '冰莲微绽', '霜桥渐隐', '寒星落羽', '冰棱回廊', '雪幕之间', '凝霜三候', '广寒破晓'],
  ['星桥初现', '拾星一程', '流光回环', '断桥续辉', '银汉错落', '星阵交替', '万点归桥', '天河尽头'],
  ['兔灯来信', '月兔岔路', '影径初探', '真假灯火', '林间回环', '迷雾寻踪', '灯阵试炼', '月兔归巢'],
  ['月门初鸣', '第一重门', '浮月转轴', '双环试飞', '隐月回廊', '三门将启', '守门星阵', '广寒终章'],
];

// Each digit is a flight lane, high to low. Adjacent digits form a phrase.
// Spaces mark recovery beats. Every fourth level revisits earlier skills in combination.
interface Route {
  lanes: string;
  speed: number;
  gap: number;
  hint: string;
}

const ROUTE_BOOK: Record<number, readonly Route[]> = {
  2: [
    // The first three wind lessons have individual timings above.
    { lanes: '20420 42040 24204 02', speed: 216, gap: 166, hint: '小试双涡 · 两次逆风后稳住高度' },
    { lanes: '24012 34012 43012', speed: 210, gap: 182, hint: '花灯长廊 · 顺风过门，留意下一盏灯' },
    { lanes: '20432 10402 43014 02', speed: 215, gap: 170, hint: '乱云归路 · 先顺风再逆风，注意箭头' },
    { lanes: '24013 04024 01340 142', speed: 218, gap: 164, hint: '风眼穿行 · 下沉时提前补按' },
    { lanes: '20401 34042 04130 40302', speed: 222, gap: 158, hint: '章末合流 · 借风上升，逆风连过三门' },
  ],
  3: [
    { lanes: '20412 30432 01402', speed: 210, gap: 190, hint: '初见冰门 · 金光闪过，冰门收拢' },
    { lanes: '24012 43042 014302', speed: 212, gap: 186, hint: '冰莲微绽 · 留在中央，等冰门打开' },
    { lanes: '20431 40402 40314 02', speed: 215, gap: 180, hint: '冰桥渐隐 · 连续穿过两道冰门' },
    { lanes: '24040 12403 14040 142', speed: 221, gap: 166, hint: '小试落羽 · 看清预警，过门后立刻抬高' },
    { lanes: '20413 04214 03041 2', speed: 215, gap: 178, hint: '冰棱回廊 · 先过移动门，再摘月华' },
    { lanes: '24030 41204 13040 312', speed: 219, gap: 172, hint: '雪幕之间 · 起伏的玉门后有冰门' },
    { lanes: '20404 21304 01413 0402', speed: 222, gap: 168, hint: '凝霜三候 · 连过三门，留意收拢节拍' },
    { lanes: '24013 04042 14040 31404 2', speed: 225, gap: 162, hint: '章末破晓 · 预判移动，穿过三重冰门' },
  ],
  4: [
    { lanes: '24021 40312 040312', speed: 215, gap: 178, hint: '初见星桥 · 虚影可穿，闪光后凝实' },
    { lanes: '20431 40412 30140 32', speed: 217, gap: 174, hint: '拾星一程 · 认准实门，顺路摘月华' },
    { lanes: '24040 32140 41304 012', speed: 220, gap: 168, hint: '流光回环 · 星桥消隐时准备换位' },
    { lanes: '20404 13042 40140 4302', speed: 226, gap: 154, hint: '小试断桥 · 两虚一实，提前找准门心' },
    { lanes: '24031 02413 04130 42', speed: 220, gap: 170, hint: '银汉错落 · 星桥之后跟着玉门升降' },
    { lanes: '20401 34104 02304 1402', speed: 224, gap: 162, hint: '星阵交替 · 切换高度，连过实门' },
    { lanes: '24014 03140 40241 30402', speed: 226, gap: 158, hint: '万点归桥 · 穿过星桥后小心月潮' },
    { lanes: '20430 41304 02040 14304 02', speed: 230, gap: 150, hint: '章末天河 · 认准虚实，穿过星桥连阵' },
  ],
  5: [
    { lanes: '20431 04123 01431 02', speed: 221, gap: 172, hint: '兔灯来信 · 跟随玉兔找月华' },
    { lanes: '24014 03102 41043 012', speed: 223, gap: 166, hint: '月兔岔路 · 稳走中路，贴边摘月华' },
    { lanes: '20403 14042 03401 3042', speed: 226, gap: 160, hint: '影径初探 · 沿兔灯飞过移动门' },
    { lanes: '24041 30402 41040 31402', speed: 231, gap: 148, hint: '小试灯火 · 先认实门，再追兔灯' },
    { lanes: '20413 04031 20403 142', speed: 224, gap: 164, hint: '林间回环 · 跟着兔灯连转两次' },
    { lanes: '24030 41402 14031 40412', speed: 228, gap: 156, hint: '迷雾寻踪 · 冰门收拢时靠近门心' },
    { lanes: '20404 10314 04203 14040 2', speed: 231, gap: 152, hint: '灯阵试炼 · 连续转向后留意逆风' },
    { lanes: '24040 13042 04031 40401 342', speed: 235, gap: 144, hint: '章末归巢 · 循灯越过星桥和三重门' },
  ],
  6: [
    { lanes: '24013 04120 41403 102', speed: 225, gap: 170, hint: '月门初鸣 · 看准金光，预留收拢空间' },
    { lanes: '20401 34024 01431 0402', speed: 228, gap: 164, hint: '第一重门 · 过门后提前换位' },
    { lanes: '24031 04041 20430 41402', speed: 230, gap: 158, hint: '浮月转轴 · 移动门后留意收紧的月门' },
    { lanes: '20404 13040 24104 03140 2', speed: 236, gap: 148, hint: '小试双环 · 穿过两轮交替月门' },
    { lanes: '24014 03041 20401 3402', speed: 231, gap: 158, hint: '隐月回廊 · 看清虚实，跟着月华转弯' },
    { lanes: '20403 14040 21430 41040 32', speed: 234, gap: 152, hint: '三门将启 · 一次看准连续三道门' },
    { lanes: '24040 31401 20404 03140 142', speed: 237, gap: 148, hint: '守门星阵 · 穿星桥、借风、过月门' },
    { lanes: '20404 13040 24104 03410 4042', speed: 240, gap: 144, hint: '广寒终章 · 御风穿冰，越星桥，闯三重月门' },
  ],
};

const MOON_COUNTS = [
  [7, 8, 8, 9, 9, 10, 10, 10], [9, 10, 10, 11, 10, 10, 11, 12],
  [10, 11, 12, 13, 11, 12, 13, 14], [12, 13, 14, 15, 13, 14, 15, 16],
  [12, 13, 14, 16, 14, 16, 17, 18], [15, 16, 17, 18, 16, 18, 19, 20],
];

// One pattern per stage. A space in the lane score adds breathing room and a wider gate.
const MOTIFS: Record<number, readonly string[]> = {
  2: ['ww-sw', 'w-pw', 'wpww-', 'wwsw', 'wpwwsw'],
  3: ['f--f', 'f-f-', 'ff-f', 'ffsf', 'j-fj', 'fjfs', 'fffj', 'jfjsfff'],
  4: ['b--b', 'b-b-', 'bsb-', 'bbbs', 'jb-b', 'bsbb', 'btbs', 'bjbtbsb'],
  5: ['r--r', 'r-pr', 'rjr-', 'rbrb', 'rjrs', 'rfrj', 'rwrw', 'rbrjrfm'],
  6: ['m--m', 'm-mt', 'mjmt', 'mtmj', 'mbmj', 'mmmt', 'mbwmf', 'wmfjbtm'],
};
const ACTIONS: Record<string, CourseBehavior> = {
  '-': 'static', w: 'cloud-current', p: 'petal-drift', s: 'silk-rhythm', j: 'jade-shift',
  f: 'frost-pulse', b: 'star-bridge', t: 'moon-tide', r: 'rabbit-guide', m: 'moon-gate',
};

function buildRoute(chapter: number, index: number, route: Route, motif: string): CourseBeat[] {
  const course: CourseBeat[] = [];
  const lanes = [265, 305, 350, 404, 450];
  const trial = index === 4 || index === 8;
  const count = route.lanes.replace(/ /g, '').length;
  let distance = 360, rest = false, bridges = 0;
  for (const digit of route.lanes) {
    if (digit === ' ') { rest = true; continue; }
    const i = course.length;
    if (i) distance += rest ? 462 : (trial ? 348 : 366) + [8, -12, 20, -4][(index + i) % 4];
    const center = lanes[Number(digit)];
    const closingRun = index === 8 && i >= count - 4 && i < count - 1;
    const behavior = i === 0 || i === count - 1 ? 'static'
      : closingRun && chapter >= 5 ? 'moon-gate'
      : closingRun && chapter === 3 ? 'frost-pulse' : ACTIONS[motif[(i - 1) % motif.length]];
    const gap = route.gap + (!i || rest || i === count - 1 ? 18 : 0);
    const bridge = behavior === 'star-bridge';
    const closing = behavior === 'frost-pulse' || behavior === 'moon-gate' || behavior === 'moon-tide';
    // Every bridge flickers before becoming solid. Some can still be crossed as a ghost.
    const ghost = bridge && (++bridges % 3 === 1 || (index === 4 && bridges % 3 === 2));
    const phase = bridge ? (ghost ? 0.32 : 1.68) : closing ? (i % 3 === 0 ? 0 : 1.55) : 0;
    const direction = Math.sign(center - (course[i - 1]?.center ?? 350)) || 1;
    const against = index === 4 || (index >= 6 && i % 3 !== 1);
    course.push({
      atDistance: distance, center, gap, behavior, pickup: false,
      sky: center <= 305 ? 'cloud' : (['wheel', 'cloud', 'lightning'] as const)[(i + index) % 3],
      ground: center >= 404 ? 'mountain' : (['pillar', 'fireball', 'mountain'] as const)[(i + chapter) % 3],
      tuning: {
        phaseSeconds: phase - distance / route.speed, periodSeconds: 4.2,
        amplitude: (trial ? 25 : 19) + chapter,
        gapReduction: chapter === 3 ? 28 : 20, minGap: chapter < 5 ? 134 : 126,
        windAcceleration: direction * (against ? -1 : 1) * (trial ? 285 : 245),
        skyWidth: center <= 305 ? 310 : 120, groundWidth: center >= 404 ? 224 : 120,
      },
    });
    rest = false;
  }
  return course;
}

// Insert after the specified original gate. Keep the opening and the closing run intact.
type Volley = [after: number, kind: AttackKind];
const fire = (after: number): Volley => [after, 'ember'];
const ice = (after: number): Volley => [after, 'frost'];
const aim = (after: number): Volley => [after, 'aim'];
const split = (after: number): Volley => [after, 'split'];
const ATTACK_ROUTES: Volley[][][] = [
  [
    [], [], [fire(5)], [fire(4), ice(10)],
    [ice(5), fire(9)], [aim(4), fire(7), aim(12)],
    [split(3), ice(8), split(13)], [fire(4), ice(7), aim(11), split(15)],
  ],
  [
    [fire(3), ice(8)], [ice(4), aim(9)], [aim(4), fire(7), ice(12)],
    [fire(3), ice(6), aim(11), fire(14)], [ice(5), split(11)],
    [aim(4), ice(8), fire(14)], [ice(3), aim(7), split(10), fire(15)],
    [fire(3), aim(6), ice(9), split(13), aim(16)],
  ],
  [
    [ice(3), ice(7), fire(12)], [ice(5), aim(10), ice(13)], [ice(4), split(8), aim(13)],
    [ice(3), aim(8), ice(11), split(15)], [aim(5), ice(8), ice(13)],
    [split(4), ice(7), fire(12), ice(15)], [aim(4), split(9), aim(12), ice(16)],
    [ice(3), split(6), ice(11), aim(14), split(17)],
  ],
  [
    [aim(4), fire(7), aim(12)], [aim(3), ice(9), split(14)],
    [fire(3), aim(7), ice(10), aim(15)], [aim(3), split(6), ice(9), aim(13), split(16)],
    [ice(4), fire(9), aim(14)], [split(4), aim(7), split(12), fire(16)],
    [aim(3), fire(6), ice(11), aim(14), split(17)], [split(4), aim(7), fire(10), split(15), aim(18)],
  ],
  [
    [fire(4), aim(9), split(13)], [aim(3), ice(6), split(11), aim(15)],
    [split(4), fire(7), aim(12), ice(16)], [ice(3), split(6), aim(10), split(14), fire(17)],
    [aim(4), fire(10), split(14)], [fire(4), ice(7), split(10), aim(14), fire(17)],
    [split(3), ice(8), aim(11), fire(14), aim(18)], [aim(3), split(6), fire(10), ice(13), aim(16), split(19)],
  ],
  [
    [split(3), fire(7), ice(12), aim(15)], [fire(4), aim(8), split(11), ice(16)],
    [ice(3), fire(6), split(10), aim(14), split(17)], [aim(3), ice(7), split(10), fire(15), aim(18)],
    [split(5), aim(8), split(13), fire(16)], [fire(3), split(8), ice(11), aim(14), split(18)],
    [split(4), aim(7), ice(10), fire(14), split(17), aim(20)],
    [fire(3), ice(6), aim(9), split(12), ice(15), aim(18), split(20)],
  ],
];

function addAttackGates(base: CourseBeat[], plan: Volley[], speed: number, chapter: number) {
  const course: CourseBeat[] = [];
  const attacks: LevelDefinition['attacks'][number][] = [];
  const interval = speed * 3;
  for (let i = 0; i < base.length; i++) {
    const beat = base[i];
    const extra = attacks.length * interval;
    beat.atDistance += extra;
    // Shifting the timeline must preserve each wind, contraction and bridge window.
    if (beat.tuning?.phaseSeconds !== undefined) beat.tuning.phaseSeconds -= extra / speed;
    course.push(beat);
    const volley = plan[attacks.length];
    if (!volley || volley[0] !== i + 1) continue;
    const attack = volley[1];
    const center = Math.round((beat.center + base[i + 1].center) / 2);
    const gate: LevelDefinition['attacks'][number] = {
      attack, center, atDistance: beat.atDistance + interval, gap: 214 - chapter * 6,
      sky: 'wheel', ground: 'fireball', behavior: 'static',
      tuning: { skyWidth: 120, groundWidth: 120, minGap: 160, windAcceleration: 0 },
      pickup: true, pickupOffset: attack === 'ember' ? -32 : attack === 'frost' ? 32 : 0,
    };
    course.push(gate);
    attacks.push(gate);
  }
  return { course, attacks, extension: attacks.length * interval };
}

// Spread pickups across the original gates, preserving authored wind and cloud detours.
function markMoonlight(course: CourseBeat[], chapter: number, index: number) {
  const total = MOON_COUNTS[chapter - 1][index - 1];
  const last = course.length - 1;
  const wind = chapter === 2 && index <= 3;
  // Keep the authored wind detours. Other routes distribute pickups evenly between the first and last gate.
  const windPositions = [[0, 2, 4, 5, 7, 9], [0, 2, 4, 6, 8, 10, 12], [0, 1, 3, 6, 9, 11, 13]];
  const positions = wind ? windPositions[index - 1]
    : Array.from({ length: total - 3 }, (_, n) => Math.round(n * last / (total - 3)));
  positions.forEach((i, n) => {
    const beat = course[i];
    const detour = chapter === 1 ? index === 2 ? n === 3 : index >= 3 && n % 3 === 2
      : !wind && i > 0 && (n % 3 === 1 || (chapter >= 5 && n % 3 === 2));
    if (detour) {
      // Leave room for both the player and the largest contraction, even on a closing gate.
      const reduction = ['moon-gate', 'moon-tide', 'frost-pulse'].indexOf(beat.behavior) >= 0 ? beat.tuning?.gapReduction ?? 0 : 0;
      const reach = Math.min(chapter === 1 && index === 2 ? 38 : 62, (beat.gap - reduction) / 2 - 24);
      beat.pickupOffset = (i + index) % 2 ? reach : -reach;
    }
    beat.pickup = true;
    beat.pickupOffset = beat.pickupOffset ?? 0;
  });
}

function placeMoonlight(course: CourseBeat[], speed: number): MoonPickup[] {
  const pickups: MoonPickup[] = [];
  const last = course.length - 1;
  for (let i = 0; i < last; i++) {
    const beat = course[i];
    if (!beat.pickup && course[i + 1].attack && course[i + 1].atDistance - pickups[pickups.length - 1].atDistance > speed * 6) {
      beat.pickup = true;
      beat.pickupOffset = 0;
    }
    if (!beat.pickup) continue;
    const offset = beat.pickupOffset ?? 0;
    pickups.push({
      atDistance: beat.atDistance, y: beat.center + offset,
      kind: Math.abs(offset) > 33 ? 'risk' : 'guide',
    });
  }
  const exit = course[last];
  exit.pickup = true;
  exit.pickupOffset = 0;
  for (const offset of [0, 90, 180]) {
    pickups.push({ atDistance: exit.atDistance + offset, y: exit.center + (offset === 90 ? -16 : 0), kind: 'reward' });
  }
  return pickups;
}

function makeLevel(chapter: Omit<ChapterDefinition, 'levels'>, index: number): LevelDefinition {
  const id = chapter.id;
  const wind = id === 2 ? WIND_LESSONS[index - 1] : undefined;
  const slot = index - (id === 2 ? 4 : 1);
  const route = ROUTE_BOOK[id]?.[slot];
  const speed = id === 1 ? CHAPTER_ONE_SPEEDS[index - 1] : wind?.speed ?? route.speed;
  const base = id === 1 ? createChapterOneCourse(index, CHAPTER_ONE_SECONDS[index - 1] * speed)
    : wind ? windCourse(wind) : buildRoute(id, index, route, MOTIFS[id][slot]);
  const baseDistance = id === 1 ? CHAPTER_ONE_SECONDS[index - 1] * speed
    : wind ? wind.seconds * speed : base[base.length - 1].atDistance + 460;
  markMoonlight(base, id, index);
  const { course, attacks, extension } = addAttackGates(base, ATTACK_ROUTES[id - 1][index - 1], speed, id);
  const finishDistance = baseDistance + extension;
  const pickups = placeMoonlight(course, speed);
  const targetCollectibles = pickups.length;
  const targets: LevelTarget[] = [
    { kind: 'finish', value: finishDistance, label: '抵达终点月门' },
    { kind: 'collect', value: Math.ceil(targetCollectibles * 4 / 5), label: '收集至少80%月华' },
    { kind: 'perfect', value: 1, label: '全收集且不使用复活' },
  ];
  return {
    id: 'chapter-' + id + '-level-' + index,
    chapter: id,
    index,
    title: LEVEL_TITLES[id - 1][index - 1],
    theme: chapter.title,
    mechanic: chapter.mechanic,
    seed: (0x9e3779b9 ^ (id * 7919) ^ (index * 104729)) >>> 0,
    finishDistance, speed,
    challengeHint: id === 1 ? CHALLENGE_HINTS[index - 1] : wind?.hint ?? route.hint,
    targetCollectibles, pickups, targets, course, attacks,
  };
}

const LEVELS: readonly LevelDefinition[] = (() => {
  const result: LevelDefinition[] = [];
  for (const chapter of CHAPTERS) {
    for (let index = 1; index <= 8; index += 1) result.push(makeLevel(chapter, index));
  }
  return result;
})();

export const LEVEL_CATALOG: readonly ChapterDefinition[] = CHAPTERS.map((chapter) => ({
  ...chapter,
  levels: LEVELS.filter((level) => level.chapter === chapter.id),
}));

export function getChapter(chapterId: number): ChapterDefinition {
  return LEVEL_CATALOG.find((chapter) => chapter.id === chapterId) ?? LEVEL_CATALOG[0];
}

export function getLevel(levelId: string): LevelDefinition | undefined {
  return LEVELS.find((level) => level.id === levelId);
}

export function getFirstLevel(): LevelDefinition {
  return LEVELS[0];
}

export function isChapterUnlocked(chapterId: number, unlockedLevel: number): boolean {
  return Number.isInteger(chapterId) && chapterId >= 1 && chapterId <= LEVEL_CATALOG.length
    && unlockedLevel >= (chapterId - 1) * 8 + 1;
}

export interface LevelPerformance { completed: boolean; collected: number; score: number; revived: boolean }

export function levelTargetMet(level: LevelDefinition, kind: string, run: LevelPerformance): boolean {
  const target = level.targets.find((item) => item.kind === kind);
  if (!target || !run.completed) return false;
  if (kind === 'finish') return true;
  if (kind === 'collect') return run.collected >= target.value;
  return kind === 'perfect' && run.collected >= level.targetCollectibles && !run.revived;
}

export function calculateLevelStars(level: LevelDefinition, run: LevelPerformance): number {
  return level.targets.reduce((stars, target) => stars + (levelTargetMet(level, target.kind, run) ? 1 : 0), 0);
}
