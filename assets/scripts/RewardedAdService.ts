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
}

declare const wx: {
  createRewardedVideoAd?(options: { adUnitId: string }): RewardedVideoAdLike;
} | undefined;

export class RewardedAdService {
  private ad?: RewardedVideoAdLike;
  private available = false;
  private showing = false;
  private readonly adUnitId: string;

  constructor(adUnitId: string) {
    this.adUnitId = adUnitId;
    if (adUnitId && typeof wx !== 'undefined' && typeof wx.createRewardedVideoAd === 'function') {
      this.ad = wx.createRewardedVideoAd({ adUnitId });
      this.ad.onError(() => { this.available = false; });
      void this.preload();
    }
  }

  async preload(): Promise<boolean> {
    if (!this.ad) return false;
    try {
      await this.ad.load();
      this.available = true;
      return true;
    } catch {
      this.available = false;
      return false;
    }
  }

  async show(): Promise<RewardedAdResult> {
    if (this.showing) return { granted: false, reason: 'error' };
    if (!this.ad || !this.available) {
      const loaded = await this.preload();
      if (!loaded) return { granted: false, reason: 'unavailable' };
    }
    return new Promise<RewardedAdResult>((resolve) => {
      let settled = false;
      const finish = (result: RewardedAdResult) => {
        if (settled) return;
        settled = true;
        this.showing = false;
        this.available = false;
        this.ad?.offClose?.(onClose);
        this.ad?.offError?.(onError);
        resolve(result);
        void this.preload();
      };
      const onClose = (result?: { isEnded?: boolean }) => finish(result?.isEnded === true
        ? { granted: true, reason: 'completed' }
        : { granted: false, reason: 'cancelled' });
      const onError = () => finish({ granted: false, reason: 'error' });
      this.showing = true;
      this.ad!.onClose(onClose);
      this.ad!.onError(onError);
      void this.ad!.show().catch(onError);
    });
  }
}
