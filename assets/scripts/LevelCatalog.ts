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

export interface CourseBeat {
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

export interface LevelTarget {
  kind: 'finish' | 'score' | 'collect' | 'no-revive' | 'perfect';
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
  speed?: number;
  challengeHint?: string;
  targetCollectibles: number;
  targets: readonly LevelTarget[];
  course: readonly CourseBeat[];
}

export interface ChapterDefinition {
  id: number;
  title: string;
  subtitle: string;
  mechanic: MapMechanic;
  unlockStars: number;
  themeColor: string;
  visualTheme: string;
  levels: readonly LevelDefinition[];
}

export const CHAPTER_ONE_SPEEDS = [180, 184, 188, 192, 196, 202, 208, 216] as const;
export const CHAPTER_ONE_SECONDS = [18, 22, 25, 28, 28, 30, 32, 38] as const;
const GAPS = [240, 224, 208, 192, 180, 168, 156, 148];
const CHALLENGE_HINTS = [
  '初次踏云 · 练习抬高与松手，稳稳穿过高低云门',
  '风灯指路 · 看清气流方向，及时补按或松手',
  '摘月险径 · 高低路线交替，月华藏在通道边缘',
  '踏云三连 · 连续抬高、下落、再抬高，难点后稍作调整',
  '循兔摘月 · 玉兔指向月华，提前选择全收集路线',
  '琉璃转月 · 玉门持续移动，提前判断到达时的高度',
  '月潮呼吸 · 光点亮起后通道将收拢，保持节奏',
  '广寒三试 · 踏云连门、御风转月、三叠月门依次登场',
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
    const pickup = i > 0 && i < centers.length - 1 && (i % 3 === 2 || (index === 1 && i === 4));
    return {
      atDistance, center, gap, behavior, pickup,
      sky: center <= 315 ? 'cloud' : (['cloud', 'lightning', 'wheel'] as const)[i % 3],
      ground: center >= 420 ? 'mountain' : (['pillar', 'fireball', 'mountain'] as const)[i % 3],
      pickupOffset: (i % 2 === 0 ? -1 : 1) * Math.min(64, gap / 2 - 24),
      tuning: {
        amplitude: index < 3 ? 0 : index < 6 ? 12 : index === 6 ? 22 : 16,
        periodSeconds: index === 6 ? 4.2 : 4.8,
        phaseSeconds: -atDistance / CHAPTER_ONE_SPEEDS[index - 1],
        windAcceleration: (i % 2 === 0 ? -1 : 1) * (index === 2 ? 210 : 260),
        gapReduction: index >= 7 ? 24 : 0,
        skyWidth: index >= 3 && center <= 315 ? 310 : 112 + (i % 3) * 6,
        groundWidth: index >= 3 && center >= 420 ? 224 : 116 + (i % 3) * 6,
        minGap: 140,
      },
    };
  });
}

const CHAPTERS: readonly Omit<ChapterDefinition, 'levels'>[] = [
  { id: 1, title: '月宫云阶', subtitle: '沿着月光，学会穿越云门', mechanic: 'none', unlockStars: 0, themeColor: '#d6b47c', visualTheme: 'jade-palace' },
  { id: 2, title: '桂影天河', subtitle: '读懂风向，在桂影间借风飞行', mechanic: 'cloud-current', unlockStars: 8, themeColor: '#81bdb0', visualTheme: 'osmanthus-river' },
  { id: 3, title: '广寒霜原', subtitle: '看清冰纹预兆，抓住通道节拍', mechanic: 'frost-pulse', unlockStars: 16, themeColor: '#a9c7e6', visualTheme: 'frost-garden' },
  { id: 4, title: '星桥流光', subtitle: '踏着星桥节奏，收集散落星辉', mechanic: 'star-bridge', unlockStars: 24, themeColor: '#edc487', visualTheme: 'star-bridge' },
  { id: 5, title: '玄兔迷境', subtitle: '跟随玉兔灯火，辨认安全路线', mechanic: 'rabbit-guide', unlockStars: 32, themeColor: '#df9dad', visualTheme: 'rabbit-maze' },
  { id: 6, title: '月门终章', subtitle: '穿越三重门阵，抵达广寒月门', mechanic: 'moon-gate', unlockStars: 40, themeColor: '#efd88c', visualTheme: 'triple-moon-gate' },
];

const LEVEL_TITLES: readonly (readonly string[])[] = [
  ['初登云阶', '风灯回廊', '桂雨庭', '霓裳回廊', '玉兔引航', '琉璃转月', '月潮试炼', '广寒门前'],
  ['风起天河', '逆流桂渡', '浮叶逐风', '双涡回旋', '花灯长廊', '乱云归路', '风眼穿行', '云河合流'],
  ['初霜照影', '冰莲微绽', '霜桥渐隐', '寒星落羽', '冰棱回廊', '雪幕之间', '凝霜三候', '广寒破晓'],
  ['星桥初现', '拾星一程', '流光回环', '断桥续辉', '银汉错落', '星阵交替', '万点归桥', '天河尽头'],
  ['兔灯来信', '月兔岔路', '影径初探', '真假灯火', '林间回环', '迷雾寻踪', '灯阵试炼', '月兔归巢'],
  ['月门初鸣', '第一重门', '浮月转轴', '双环试飞', '隐月回廊', '三门将启', '守门星阵', '广寒终章'],
];

const CHAPTER_BEHAVIORS: readonly (readonly CourseBehavior[])[] = [
  ['static', 'static', 'static', 'static', 'static', 'static', 'static', 'static'],
  ['static', 'cloud-current', 'petal-drift', 'cloud-current', 'silk-rhythm', 'cloud-current', 'petal-drift', 'cloud-current'],
  ['static', 'frost-pulse', 'frost-pulse', 'jade-shift', 'frost-pulse', 'silk-rhythm', 'frost-pulse', 'frost-pulse'],
  ['static', 'star-bridge', 'silk-rhythm', 'star-bridge', 'jade-shift', 'star-bridge', 'moon-tide', 'star-bridge'],
  ['static', 'rabbit-guide', 'petal-drift', 'rabbit-guide', 'jade-shift', 'rabbit-guide', 'silk-rhythm', 'rabbit-guide'],
  ['moon-gate', 'jade-shift', 'moon-gate', 'silk-rhythm', 'moon-tide', 'moon-gate', 'frost-pulse', 'moon-gate'],
];

function makeCourse(chapter: Omit<ChapterDefinition, 'levels'>, index: number, finishDistance: number): CourseBeat[] {
  if (chapter.id === 1) return createChapterOneCourse(index, finishDistance);
  const course: CourseBeat[] = [];
  const behaviorSet = CHAPTER_BEHAVIORS[chapter.id - 1];
  const step = (finishDistance - 700) / 7;
  for (let beat = 0; beat < 8; beat += 1) {
    const behavior = behaviorSet[beat];
    const center = 315 + ((chapter.id * 83 + index * 57 + beat * 71) % 126);
    const pickup = chapter.id === 4
      ? beat === 2 || beat === 5
      : (chapter.id === 5 && (beat === 3 || beat === 6));
    const sky = (['cloud', 'wheel', 'lightning'][(chapter.id + index + beat) % 3] as CourseBeat['sky']);
    const ground = (['pillar', 'mountain', 'fireball'][(chapter.id * 2 + index + beat) % 3] as CourseBeat['ground']);
    course.push({
      atDistance: Math.round(300 + step * beat),
      center,
      gap: Math.max(206, 258 - Math.floor(index / 3) * 7 - Math.floor(chapter.id / 3) * 8),
      sky,
      ground,
      behavior,
      pickup,
    });
  }
  return course;
}

function makeLevel(chapter: Omit<ChapterDefinition, 'levels'>, index: number): LevelDefinition {
  const speed = chapter.id === 1 ? CHAPTER_ONE_SPEEDS[index - 1] : undefined;
  const finishDistance = speed ? speed * CHAPTER_ONE_SECONDS[index - 1] : 2520 + (index - 1) * 130 + (chapter.id - 1) * 140;
  const course = makeCourse(chapter, index, finishDistance);
  const targetCollectibles = course.filter((beat) => beat.pickup).length;
  const targets: LevelTarget[] = chapter.id === 1 ? [
    { kind: 'finish', value: finishDistance, label: '抵达终点月门' },
    { kind: 'collect', value: targetCollectibles, label: '收集全部月华' },
    { kind: 'perfect', value: 1, label: '全收集且不使用复活' },
  ] : [
    { kind: 'finish', value: finishDistance, label: '抵达月门' },
    { kind: 'score', value: 3 + Math.floor(index / 2) + Math.floor((chapter.id - 1) / 3), label: '穿过指定数量的障碍' },
  ];
  if (chapter.id !== 1) {
    if (targetCollectibles > 0) targets.push({ kind: 'collect', value: targetCollectibles, label: '收集全部月华' });
    else targets.push({ kind: 'no-revive', value: 1, label: '不使用复活完成' });
  }
  return {
    id: 'chapter-' + chapter.id + '-level-' + index,
    chapter: chapter.id,
    index,
    title: LEVEL_TITLES[chapter.id - 1][index - 1],
    theme: chapter.title,
    mechanic: chapter.mechanic,
    seed: (0x9e3779b9 ^ (chapter.id * 7919) ^ (index * 104729)) >>> 0,
    finishDistance,
    speed,
    challengeHint: chapter.id === 1 ? CHALLENGE_HINTS[index - 1] : undefined,
    targetCollectibles,
    targets,
    course,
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

export function isChapterUnlocked(chapterId: number, stars: number): boolean {
  return getChapter(chapterId).unlockStars <= stars;
}

export interface LevelPerformance { completed: boolean; collected: number; score: number; revived: boolean }

export function levelTargetMet(level: LevelDefinition, kind: string, run: LevelPerformance): boolean {
  const target = level.targets.find((item) => item.kind === kind);
  if (!target || !run.completed) return false;
  if (kind === 'finish') return true;
  if (kind === 'collect') return run.collected >= target.value;
  if (kind === 'perfect') return run.collected >= level.targetCollectibles && !run.revived;
  if (kind === 'score') return run.score >= target.value;
  return kind === 'no-revive' && !run.revived;
}

export function calculateLevelStars(level: LevelDefinition, run: LevelPerformance): number {
  return level.targets.reduce((stars, target) => stars + (levelTargetMet(level, target.kind, run) ? 1 : 0), 0);
}
