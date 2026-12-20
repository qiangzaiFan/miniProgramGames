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

export interface CourseBeat {
  atDistance: number;
  center: number;
  gap: number;
  sky: 'cloud' | 'lightning' | 'wheel';
  ground: 'mountain' | 'pillar' | 'fireball';
  behavior: CourseBehavior;
  pickup: boolean;
}

export interface LevelTarget {
  kind: 'finish' | 'score' | 'collect' | 'no-revive';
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

const CHAPTER_ONE_CENTERS: readonly (readonly number[])[] = [
  [345, 394, 315, 420, 354, 292, 408, 350],
  [330, 410, 360, 295, 430, 374, 310, 400],
  [410, 342, 295, 385, 438, 330, 405, 347],
  [350, 427, 320, 390, 295, 414, 362, 305],
  [380, 315, 424, 350, 296, 405, 340, 420],
  [328, 395, 300, 431, 360, 310, 415, 350],
  [405, 330, 390, 300, 425, 350, 295, 400],
  [350, 410, 300, 430, 320, 390, 340, 405],
];

const CHAPTER_ONE_BEHAVIORS: readonly (readonly CourseBehavior[])[] = [
  ['static', 'static', 'static', 'static', 'static', 'static', 'static', 'static'],
  ['static', 'cloud-current', 'cloud-current', 'static', 'cloud-current', 'static', 'cloud-current', 'static'],
  ['static', 'petal-drift', 'petal-drift', 'static', 'petal-drift', 'static', 'petal-drift', 'static'],
  ['static', 'silk-rhythm', 'silk-rhythm', 'static', 'silk-rhythm', 'static', 'silk-rhythm', 'static'],
  ['static', 'rabbit-guide', 'rabbit-guide', 'static', 'rabbit-guide', 'static', 'rabbit-guide', 'static'],
  ['static', 'jade-shift', 'jade-shift', 'static', 'jade-shift', 'static', 'jade-shift', 'static'],
  ['static', 'moon-tide', 'moon-tide', 'static', 'moon-tide', 'static', 'moon-tide', 'static'],
  ['cloud-current', 'petal-drift', 'silk-rhythm', 'jade-shift', 'rabbit-guide', 'moon-tide', 'moon-gate', 'moon-gate'],
];

const CHAPTER_ONE_PAIRS: readonly (readonly [CourseBeat['sky'], CourseBeat['ground']][])[] = [
  [['cloud', 'mountain'], ['lightning', 'pillar'], ['wheel', 'fireball'], ['cloud', 'pillar'], ['lightning', 'mountain'], ['wheel', 'pillar'], ['cloud', 'fireball'], ['lightning', 'pillar']],
  [['cloud', 'pillar'], ['wheel', 'mountain'], ['lightning', 'fireball'], ['cloud', 'mountain'], ['wheel', 'pillar'], ['lightning', 'mountain'], ['cloud', 'fireball'], ['wheel', 'pillar']],
  [['wheel', 'fireball'], ['cloud', 'mountain'], ['lightning', 'pillar'], ['wheel', 'pillar'], ['cloud', 'fireball'], ['lightning', 'mountain'], ['wheel', 'pillar'], ['cloud', 'mountain']],
  [['lightning', 'pillar'], ['wheel', 'mountain'], ['cloud', 'fireball'], ['lightning', 'mountain'], ['wheel', 'pillar'], ['cloud', 'pillar'], ['lightning', 'fireball'], ['wheel', 'mountain']],
  [['cloud', 'mountain'], ['wheel', 'pillar'], ['lightning', 'fireball'], ['cloud', 'pillar'], ['wheel', 'mountain'], ['lightning', 'pillar'], ['cloud', 'fireball'], ['wheel', 'pillar']],
  [['wheel', 'pillar'], ['lightning', 'mountain'], ['cloud', 'fireball'], ['wheel', 'mountain'], ['lightning', 'pillar'], ['cloud', 'mountain'], ['wheel', 'fireball'], ['lightning', 'pillar']],
  [['lightning', 'fireball'], ['cloud', 'pillar'], ['wheel', 'mountain'], ['lightning', 'mountain'], ['cloud', 'fireball'], ['wheel', 'pillar'], ['lightning', 'pillar'], ['cloud', 'mountain']],
  [['cloud', 'pillar'], ['lightning', 'mountain'], ['wheel', 'fireball'], ['cloud', 'mountain'], ['lightning', 'pillar'], ['wheel', 'mountain'], ['cloud', 'fireball'], ['lightning', 'pillar']],
];

const CHAPTER_BEHAVIORS: readonly (readonly CourseBehavior[])[] = [
  CHAPTER_ONE_BEHAVIORS[0],
  ['static', 'cloud-current', 'petal-drift', 'cloud-current', 'silk-rhythm', 'cloud-current', 'petal-drift', 'cloud-current'],
  ['static', 'frost-pulse', 'frost-pulse', 'jade-shift', 'frost-pulse', 'silk-rhythm', 'frost-pulse', 'frost-pulse'],
  ['static', 'star-bridge', 'silk-rhythm', 'star-bridge', 'jade-shift', 'star-bridge', 'moon-tide', 'star-bridge'],
  ['static', 'rabbit-guide', 'petal-drift', 'rabbit-guide', 'jade-shift', 'rabbit-guide', 'silk-rhythm', 'rabbit-guide'],
  ['moon-gate', 'jade-shift', 'moon-gate', 'silk-rhythm', 'moon-tide', 'moon-gate', 'frost-pulse', 'moon-gate'],
];

function makeCourse(chapter: Omit<ChapterDefinition, 'levels'>, index: number, finishDistance: number): CourseBeat[] {
  const course: CourseBeat[] = [];
  const behaviorSet = chapter.id === 1 ? CHAPTER_ONE_BEHAVIORS[index - 1] : CHAPTER_BEHAVIORS[chapter.id - 1];
  const chapterOneCenters = chapter.id === 1 ? CHAPTER_ONE_CENTERS[index - 1] : undefined;
  const chapterOnePairs = chapter.id === 1 ? CHAPTER_ONE_PAIRS[index - 1] : undefined;
  const step = (finishDistance - 700) / 7;
  for (let beat = 0; beat < 8; beat += 1) {
    const behavior = behaviorSet[beat];
    const pairing = chapterOnePairs?.[beat];
    const center = chapterOneCenters
      ? chapterOneCenters[beat]
      : 315 + ((chapter.id * 83 + index * 57 + beat * 71) % 126);
    const pickup = chapter.id === 4 || (chapter.id === 1 && index >= 3)
      ? beat === 2 || beat === 5
      : (chapter.id === 5 && (beat === 3 || beat === 6));
    const sky = pairing?.[0] ?? (['cloud', 'wheel', 'lightning'][(chapter.id + index + beat) % 3] as CourseBeat['sky']);
    const ground = pairing?.[1] ?? (['pillar', 'mountain', 'fireball'][(chapter.id * 2 + index + beat) % 3] as CourseBeat['ground']);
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
  const finishDistance = 2520 + (index - 1) * 130 + (chapter.id - 1) * 140;
  const course = makeCourse(chapter, index, finishDistance);
  const targetCollectibles = course.filter((beat) => beat.pickup).length;
  const targets: LevelTarget[] = [
    { kind: 'finish', value: finishDistance, label: '抵达月门' },
    { kind: 'score', value: 3 + Math.floor(index / 2) + Math.floor((chapter.id - 1) / 3), label: '穿过指定数量的障碍' },
  ];
  if (targetCollectibles > 0) targets.push({ kind: 'collect', value: targetCollectibles, label: '收集全部月华' });
  else targets.push({ kind: 'no-revive', value: 1, label: '不使用复活完成' });
  return {
    id: 'chapter-' + chapter.id + '-level-' + index,
    chapter: chapter.id,
    index,
    title: LEVEL_TITLES[chapter.id - 1][index - 1],
    theme: chapter.title,
    mechanic: chapter.mechanic,
    seed: (0x9e3779b9 ^ (chapter.id * 7919) ^ (index * 104729)) >>> 0,
    finishDistance,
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
