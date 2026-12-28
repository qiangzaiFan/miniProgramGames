import type { LevelDefinition } from './LevelCatalog';

export interface ProgressData {
  version: 2;
  totalStars: number;
  moonlight: number;
  unlockedLevel: number;
  levelStars: Record<string, number>;
  levelBestProgress: Record<string, number>;
  unlockedSkins: string[];
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export const PROGRESS_KEY = 'change-wont-fly-progress-v2';
const LEVEL_ID = /^chapter-[1-6]-level-[1-8]$/;
const MAX_SAVE_LENGTH = 64 * 1024;

function integer(value: unknown, maximum: number, fallback = 0): number {
  const number = typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(number) ? Math.max(fallback, Math.min(maximum, Math.floor(number))) : fallback;
}

export function emptyProgress(): ProgressData {
  return {
    version: 2,
    totalStars: 0,
    moonlight: 0,
    unlockedLevel: 1,
    levelStars: {},
    levelBestProgress: {},
    unlockedSkins: ['default'],
  };
}

export class ProgressStore {
  private readonly storage: StorageLike;
  private readonly key: string;
  private session?: ProgressData;
  lastSaveSucceeded = true;

  constructor(storage: StorageLike, key = PROGRESS_KEY) {
    this.storage = storage;
    this.key = key;
  }

  load(): ProgressData {
    try {
      const raw = this.storage.getItem(this.key);
      if (!raw || raw.length > MAX_SAVE_LENGTH) return this.sessionCopy();
      const parsed = JSON.parse(raw) as Partial<ProgressData>;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return this.sessionCopy();
      const levelStars = parsed.levelStars && typeof parsed.levelStars === 'object' && !Array.isArray(parsed.levelStars) ? parsed.levelStars : {};
      let totalStars = 0;
      const normalizedStars: Record<string, number> = {};
      for (const id of Object.keys(levelStars)) {
        if (!LEVEL_ID.test(id)) continue;
        normalizedStars[id] = integer(levelStars[id], 3);
        totalStars += normalizedStars[id];
      }
      const skins = Array.isArray(parsed.unlockedSkins) ? parsed.unlockedSkins.slice(0, 32).filter(
        (skin): skin is string => typeof skin === 'string' && /^[a-z][a-z0-9_-]{0,31}$/.test(skin),
      ) : [];
      const best = parsed.levelBestProgress;
      const levelBestProgress: Record<string, number> = {};
      if (best && typeof best === 'object' && !Array.isArray(best)) {
        for (const id of Object.keys(best)) if (LEVEL_ID.test(id)) levelBestProgress[id] = integer(best[id], 100);
      }
      for (const id of Object.keys(normalizedStars)) if (normalizedStars[id] > 0) levelBestProgress[id] = 100;
      const normalized: ProgressData = {
        version: 2,
        totalStars,
        moonlight: integer(parsed.moonlight, Number.MAX_SAFE_INTEGER),
        unlockedLevel: integer(parsed.unlockedLevel, 49, 1),
        levelStars: normalizedStars,
        levelBestProgress,
        // Creator's loose ES5 array-spread transform does not expand Set iterators.
        unlockedSkins: ['default', ...skins].filter((skin, index, values) => values.indexOf(skin) === index),
      };
      // A failed write or temporary stale read must not erase levels already cleared this session.
      if (this.session) {
        for (const id of Object.keys(this.session.levelStars)) {
          normalized.levelStars[id] = Math.max(normalized.levelStars[id] ?? 0, this.session.levelStars[id]);
        }
        normalized.totalStars = Object.keys(normalized.levelStars).reduce((sum, id) => sum + normalized.levelStars[id], 0);
        normalized.unlockedLevel = Math.max(normalized.unlockedLevel, this.session.unlockedLevel);
        normalized.moonlight = Math.max(normalized.moonlight, this.session.moonlight);
        for (const id of Object.keys(this.session.levelBestProgress)) {
          normalized.levelBestProgress[id] = Math.max(normalized.levelBestProgress[id] ?? 0, this.session.levelBestProgress[id]);
        }
      }
      this.session = JSON.parse(JSON.stringify(normalized)) as ProgressData;
      return normalized;
    } catch {
      return this.sessionCopy();
    }
  }

  private sessionCopy(): ProgressData {
    return this.session ? JSON.parse(JSON.stringify(this.session)) as ProgressData : emptyProgress();
  }

  save(progress: ProgressData): void {
    this.session = JSON.parse(JSON.stringify(progress)) as ProgressData;
    try {
      this.storage.setItem(this.key, JSON.stringify(progress));
      this.lastSaveSucceeded = true;
    } catch {
      this.lastSaveSucceeded = false;
    }
  }

  recordLevel(level: LevelDefinition, stars: number, moonlight: number): ProgressData {
    const progress = this.load();
    if (!LEVEL_ID.test(level.id) || level.id !== `chapter-${level.chapter}-level-${level.index}` || !integer(stars, 3)) return progress;
    const previous = progress.levelStars[level.id] ?? 0;
    const nextStars = Math.max(previous, integer(stars, 3));
    progress.levelStars[level.id] = nextStars;
    if (nextStars > 0) progress.levelBestProgress[level.id] = 100;
    progress.totalStars = 0;
    for (const id of Object.keys(progress.levelStars)) progress.totalStars += progress.levelStars[id];
    progress.moonlight = Math.min(Number.MAX_SAFE_INTEGER, progress.moonlight + integer(moonlight, Number.MAX_SAFE_INTEGER));
    progress.unlockedLevel = Math.max(progress.unlockedLevel, (level.chapter - 1) * 8 + level.index + 1);
    this.save(progress);
    return progress;
  }

  recordAttempt(levelId: string, percent: number): ProgressData {
    const progress = this.load();
    if (!LEVEL_ID.test(levelId)) return progress;
    const best = Math.max(progress.levelBestProgress[levelId] ?? 0, integer(percent, 100));
    if (best > (progress.levelBestProgress[levelId] ?? 0)) {
      progress.levelBestProgress[levelId] = best;
      this.save(progress);
    }
    return progress;
  }
}
