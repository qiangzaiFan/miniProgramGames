import type { StorageLike } from './ProgressStore';

declare const wx: {
  getStorageSync?(key: string): unknown;
  setStorageSync?(key: string, value: string): void;
  removeStorageSync?(key: string): void;
} | undefined;

/** WeChat persists on the current device; browser previews persist on their current origin. */
export function createDeviceStorage(browserStorage: StorageLike): StorageLike {
  if (typeof wx !== 'undefined' && typeof wx.getStorageSync === 'function' && typeof wx.setStorageSync === 'function') {
    const platform = wx;
    return {
      getItem(key) {
        const value = platform.getStorageSync!(key);
        if (value === undefined || value === null || value === '') return null;
        return typeof value === 'string' ? value : JSON.stringify(value);
      },
      setItem(key, value) { platform.setStorageSync!(key, value); },
      removeItem(key) { platform.removeStorageSync?.(key); },
    };
  }
  return browserStorage;
}
