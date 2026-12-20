import type { LevelDefinition } from './LevelCatalog';

export interface ProgressData {
  version: 2;
  totalStars: number;
  moonlight: number;
  unlockedLevel: number;
  levelStars: Record<string, number>;
  unlockedSkins: string[];
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const PROGRESS_KEY = 'change-wont-fly-progress-v2';

export function emptyProgress(): ProgressData {
  return {
    version: 2,
    totalStars: 0,
    moonlight: 0,
    unlockedLevel: 1,
    levelStars: {},
    unlockedSkins: ['default'],
  };
}

export class ProgressStore {
  private readonly storage: StorageLike;
  private readonly key: string;

  constructor(storage: StorageLike, key = PROGRESS_KEY) {
    this.storage = storage;
    this.key = key;
  }

  load(): ProgressData {
    try {
      const raw = this.storage.getItem(this.key);
      if (!raw) return emptyProgress();
      const parsed = JSON.parse(raw) as Partial<ProgressData>;
      const levelStars = parsed.levelStars && typeof parsed.levelStars === 'object' ? parsed.levelStars : {};
      let totalStars = 0;
      for (const value of Object.keys(levelStars).map((id) => levelStars[id])) {
        totalStars += Math.max(0, Math.min(3, Number(value) || 0));
      }
      const normalizedStars: Record<string, number> = {};
      for (const id of Object.keys(levelStars)) normalizedStars[id] = Math.max(0, Math.min(3, Number(levelStars[id]) || 0));
      return {
        version: 2,
        totalStars,
        moonlight: Math.max(0, Number(parsed.moonlight) || 0),
        unlockedLevel: Math.max(1, Number(parsed.unlockedLevel) || 1),
        levelStars: normalizedStars,
        unlockedSkins: Array.isArray(parsed.unlockedSkins) && parsed.unlockedSkins.length > 0 ? parsed.unlockedSkins.filter((skin): skin is string => typeof skin === 'string') : ['default'],
      };
    } catch {
      return emptyProgress();
    }
  }

  save(progress: ProgressData): void {
    try {
      this.storage.setItem(this.key, JSON.stringify(progress));
    } catch {
      // Storage failure should not interrupt a run.
    }
  }

  recordLevel(level: LevelDefinition, stars: number, moonlight: number): ProgressData {
    const progress = this.load();
    const previous = progress.levelStars[level.id] ?? 0;
    const nextStars = Math.max(previous, Math.min(3, Math.max(0, Math.floor(stars))));
    progress.levelStars[level.id] = nextStars;
    progress.totalStars = 0;
    for (const id of Object.keys(progress.levelStars)) progress.totalStars += progress.levelStars[id];
    progress.moonlight += Math.max(0, Math.floor(moonlight));
    progress.unlockedLevel = Math.max(progress.unlockedLevel, (level.chapter - 1) * 8 + level.index + 1);
    this.save(progress);
    return progress;
  }
}
