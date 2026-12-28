export interface RewardedAdResult {
  granted: boolean;
  reason: 'completed' | 'cancelled' | 'unavailable' | 'error';
}

interface RewardedVideoAdLike {
  load(): Promise<void>;
  show(): Promise<void>;
  onClose(callback: (result?: { isEnded?: boolean }) => void): void;
  onError(callback: (error: unknown) => void): void;
  offClose?(callback: (result?: { isEnded?: boolean }) => void): void;
  offError?(callback: (error: unknown) => void): void;
  destroy?(): void;
}

declare const wx: {
  createRewardedVideoAd?(options: { adUnitId: string }): RewardedVideoAdLike;
} | undefined;

export class RewardedAdService {
  private ad?: RewardedVideoAdLike;
  private available = false;
  private showing = false;
  private disposed = false;
  private loading?: Promise<boolean>;
  private cancelLoad?: () => void;
  private cancelPending?: () => void;
  private readonly loadError = () => { this.available = false; };

  get ready(): boolean {
    return this.available && !this.disposed && !this.showing;
  }

  constructor(adUnitId: string) {
    if (adUnitId && typeof wx !== 'undefined' && typeof wx.createRewardedVideoAd === 'function') {
      try {
        this.ad = wx.createRewardedVideoAd({ adUnitId });
        this.ad.onError(this.loadError);
        void this.preload();
      } catch {
        this.dispose();
      }
    }
  }

  preload(): Promise<boolean> {
    if (!this.ad || this.disposed) return Promise.resolve(false);
    if (this.loading) return this.loading;
    const ad = this.ad;
    const loading = new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (loaded: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        this.cancelLoad = undefined;
        this.available = loaded && !this.disposed;
        resolve(this.available);
      };
      const timeout = setTimeout(() => finish(false), 15000);
      this.cancelLoad = () => finish(false);
      void Promise.resolve().then(() => ad.load()).then(() => finish(true), () => finish(false));
    }).then((loaded) => { this.loading = undefined; return loaded; });
    this.loading = loading;
    return loading;
  }

  async show(): Promise<RewardedAdResult> {
    if (this.showing) return { granted: false, reason: 'error' };
    if (this.disposed) return { granted: false, reason: 'unavailable' };
    // Reserve before awaiting preload so rapid taps cannot show two videos.
    this.showing = true;
    if (!this.ad || !this.available) {
      const loaded = await this.preload();
      if (!loaded || this.disposed) {
        this.showing = false;
        return { granted: false, reason: 'unavailable' };
      }
    }
    const ad = this.ad!;
    return new Promise<RewardedAdResult>((resolve) => {
      let settled = false;
      const finish = (result: RewardedAdResult) => {
        if (settled) return;
        settled = true;
        this.showing = false;
        this.available = false;
        this.cancelPending = undefined;
        try { ad.offClose?.(onClose); } catch { /* SDK cleanup is best effort. */ }
        try { ad.offError?.(onError); } catch { /* SDK cleanup is best effort. */ }
        resolve(result);
        void this.preload();
      };
      const onClose = (result?: { isEnded?: boolean }) => finish(result?.isEnded === true
        ? { granted: true, reason: 'completed' }
        : { granted: false, reason: 'cancelled' });
      const onError = () => finish({ granted: false, reason: 'error' });
      this.cancelPending = () => finish({ granted: false, reason: 'cancelled' });
      try {
        ad.onClose(onClose);
        ad.onError(onError);
        void Promise.resolve(ad.show()).catch(onError);
      } catch { onError(); }
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.available = false;
    this.cancelPending?.();
    this.cancelLoad?.();
    this.showing = false;
    try { this.ad?.offError?.(this.loadError); } catch { /* SDK cleanup is best effort. */ }
    try { this.ad?.destroy?.(); } catch { /* A destroyed SDK object must not stop scene cleanup. */ }
    this.ad = undefined;
  }
}
