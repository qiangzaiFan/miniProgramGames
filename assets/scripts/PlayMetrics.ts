import type { StorageLike } from './ProgressStore';

export const METRICS_KEY = 'change-wont-fly-metrics-v1';
const MAX_EVENTS = 96;
const LEVEL = /^(?:chapter-[1-6]-level-[1-8]|endless)$/;
const EVENTS = ['launch', 'home_ready', 'load_error', 'day_return', 'run_start', 'control',
  'first_tap', 'first_gate', 'fail', 'ad', 'revive', 'clear'];
const SOURCES = ['home', 'map', 'next', 'retry'];
const CAUSES = ['ceiling', 'floor', 'obstacle', 'projectile'];
const AD_STATES = ['ready', 'request', 'completed', 'cancelled', 'error', 'unavailable'];
type RunSource = 'home' | 'map' | 'next' | 'retry';
type AdState = 'ready' | 'request' | 'completed' | 'cancelled' | 'error' | 'unavailable';
declare const wx: { reportEvent?(event: string, data: Record<string, string | number>): void } | undefined;

function emptySummary() {
  return {
    firstDay: 0, launches: 0, homeReady: 0, loadErrors: 0, runs: 0, activeRuns: 0, gates: 0,
    failures: 0, clears: 0, revives: 0, firstSessionActiveRuns: 0, secondRunActive: false,
    firstRunTap: false, firstRunGate: false, firstFail: false, retryWithin10s: false,
    nextDayReturn: false, nextDayActive: false,
    firstHomeMs: -1, firstControlMs: -1, firstTapMs: -1, firstRetryMs: -1,
  };
}

interface MetricEvent {
  name: string;
  session: number;
  ms: number;
  run: number;
  level: string;
  detail: string;
  value: number;
  progress: number;
}

function count(value: unknown, fallback = 0) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : fallback;
}

function localDay(now: number) {
  const date = new Date(now);
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
}

/** Only bounded, enumerated gameplay events. Device-local by default. */
export class PlayMetrics {
  private readonly storage: StorageLike;
  private readonly now: () => number;
  private readonly reportToWeChat: boolean;
  private readonly summary = emptySummary();
  private readonly events: MetricEvent[] = [];
  private launchedAt?: number;
  private homeShown = false;
  private today = 0;
  private dirty = false;
  private run?: {
    level: string; controlled: boolean; tapped: boolean; gate: boolean; failed: boolean;
    revived: boolean; cleared: boolean; firstFailureAt?: number;
  };

  constructor(storage: StorageLike, options: { now?: () => number; reportToWeChat?: boolean } = {}) {
    this.storage = storage;
    this.now = options.now ?? Date.now;
    this.reportToWeChat = options.reportToWeChat === true;
    try {
      const raw = storage.getItem(METRICS_KEY);
      if (!raw || raw.length > 32768) return;
      const saved = JSON.parse(raw);
      if (saved?.version !== 1 || !saved.summary || !Array.isArray(saved.events)) return;
      // Reconstruct known fields only. Never replay stored events to an SDK.
      for (const key of Object.keys(this.summary) as (keyof ReturnType<typeof emptySummary>)[]) {
        const fallback = this.summary[key];
        const value = saved.summary[key];
        Object.assign(this.summary, { [key]: typeof fallback === 'boolean' ? value === true : count(value, fallback) });
      }
      for (const e of saved.events.slice(-MAX_EVENTS)) {
        if (EVENTS.indexOf(e?.name) < 0) continue;
        this.events.push({
          name: e.name, session: count(e.session), ms: count(e.ms), run: count(e.run),
          level: typeof e.level === 'string' && LEVEL.test(e.level) ? e.level : '',
          detail: SOURCES.indexOf(e.detail) >= 0 || CAUSES.indexOf(e.detail) >= 0 || AD_STATES.indexOf(e.detail) >= 0 ? e.detail : '',
          value: count(e.value), progress: Math.min(100, count(e.progress)),
        });
      }
    } catch { /* Storage may be unavailable. Keep the in-memory session usable. */ }
  }

  launch() {
    if (this.launchedAt !== undefined) return;
    this.launchedAt = this.now();
    if (!this.summary.launches) this.summary.firstDay = localDay(this.launchedAt);
    this.summary.launches++;
    this.record('launch');
    this.resume();
    this.flush();
  }

  resume() {
    if (this.launchedAt === undefined) return;
    this.today = localDay(this.now());
    if (this.today === this.summary.firstDay + 1 && !this.summary.nextDayReturn) {
      this.summary.nextDayReturn = true;
      this.record('day_return');
      this.flush();
    }
  }

  homeReady() {
    if (this.homeShown) return;
    this.homeShown = true;
    this.summary.homeReady++;
    const ms = this.record('home_ready');
    if (this.summary.launches === 1) this.summary.firstHomeMs = ms;
    this.flush();
  }

  loadError() {
    this.summary.loadErrors++;
    this.record('load_error');
    this.flush();
  }

  startRun(level: string, source: RunSource) {
    if (typeof level !== 'string' || !LEVEL.test(level) || SOURCES.indexOf(source) < 0) return;
    const previous = this.run;
    if (source === 'retry' && previous?.firstFailureAt !== undefined && previous.level === level &&
        !previous.revived && !previous.cleared) {
      const delay = this.now() - previous.firstFailureAt;
      if (delay >= 0) {
        this.summary.firstRetryMs = delay;
        this.summary.retryWithin10s = delay <= 10000;
      }
    }
    this.run = { level, controlled: false, tapped: false, gate: false, failed: false, revived: false, cleared: false };
    this.summary.runs++;
    this.record('run_start', source);
  }

  control() {
    if (!this.run || this.run.controlled) return;
    this.run.controlled = true;
    const ms = this.record('control');
    if (this.summary.launches === 1 && this.summary.firstControlMs < 0) this.summary.firstControlMs = ms;
  }

  // Call only from an accepted player input. Automatic takeoff also emits a flap.
  tap() {
    if (!this.run || this.run.tapped) return;
    this.run.tapped = true;
    const ms = this.record('first_tap');
    const s = this.summary;
    s.activeRuns++;
    if (s.runs === 1) s.firstRunTap = true;
    if (s.launches === 1 && this.today === s.firstDay) {
      if (s.firstTapMs < 0) s.firstTapMs = ms;
      s.secondRunActive = ++s.firstSessionActiveRuns >= 2;
    }
    if (this.today === s.firstDay + 1 && localDay(this.now()) === this.today) s.nextDayActive = true;
  }

  gate() {
    if (!this.run || this.run.gate) return;
    this.run.gate = true;
    this.summary.gates++;
    if (this.summary.runs === 1) this.summary.firstRunGate = true;
    this.record('first_gate');
  }

  fail(cause: string | undefined, score: number, percent = 0) {
    if (!this.run || this.run.failed || this.run.cleared) return;
    this.run.failed = true;
    if (!this.summary.firstFail) {
      this.run.firstFailureAt = this.now();
      this.summary.firstFail = true;
    }
    this.summary.failures++;
    this.record('fail', cause && CAUSES.indexOf(cause) >= 0 ? cause : '', count(score), Math.min(100, count(percent)));
    this.flush();
  }

  ad(state: AdState) {
    if (!this.run?.failed || this.run.revived || AD_STATES.indexOf(state) < 0) return;
    this.record('ad', state);
  }

  revive() {
    if (!this.run?.failed || this.run.revived) return;
    this.run.revived = true;
    this.summary.revives++;
    this.record('revive');
  }

  complete(stars: number) {
    if (!this.run || this.run.level === 'endless' || this.run.cleared) return;
    this.run.cleared = true;
    this.summary.clears++;
    this.record('clear', '', Math.min(3, count(stars)), 100);
    this.flush();
  }

  snapshot() {
    return { version: 1, summary: { ...this.summary }, events: this.events.map(e => ({ ...e })) };
  }

  flush() {
    if (!this.dirty) return;
    try {
      this.storage.setItem(METRICS_KEY, JSON.stringify({ version: 1, summary: this.summary, events: this.events }));
      this.dirty = false;
    } catch { /* Retry on the next lifecycle boundary, never on every frame. */ }
  }

  private record(name: string, detail = '', value = 0, progress = 0) {
    const ms = this.launchedAt === undefined ? 0 : Math.max(0, this.now() - this.launchedAt);
    const event = { name, session: this.summary.launches, ms, run: this.run ? this.summary.runs : 0,
      level: this.run?.level ?? '', detail, value, progress };
    this.events.push(event);
    if (this.events.length > MAX_EVENTS) this.events.shift();
    this.dirty = true;
    if (this.reportToWeChat && typeof wx !== 'undefined') {
      try { wx.reportEvent?.('moon_play', { ...event }); } catch { /* Analytics must never block gameplay. */ }
    }
    return ms;
  }
}
