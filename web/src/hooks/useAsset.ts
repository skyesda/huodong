// 读取 IndexedDB 中图片素材 dataURL 的 Hook（带内存缓存与订阅刷新）
import { useEffect, useState } from 'react';
import { idbGetAsset } from '../lib/assets';

const cache = new Map<string, string>();
const listeners = new Map<string, Set<(url: string) => void>>();

export function primeAsset(assetId: string, dataUrl: string): void {
  cache.set(assetId, dataUrl);
  const set = listeners.get(assetId);
  if (set) {
    for (const fn of set) fn(dataUrl);
  }
}

export function invalidateAsset(assetId: string): void {
  cache.delete(assetId);
}

export function useAsset(assetId: string | null | undefined): { url: string | null; loading: boolean } {
  const [url, setUrl] = useState<string | null>(() => (assetId && cache.has(assetId) ? cache.get(assetId)! : null));
  const [loading, setLoading] = useState<boolean>(() => !!assetId && !cache.has(assetId));

  useEffect(() => {
    if (!assetId) {
      setUrl(null);
      setLoading(false);
      return;
    }
    const cached = cache.get(assetId);
    if (cached) {
      setUrl(cached);
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    const listener = (u: string) => {
      if (alive) {
        setUrl(u);
        setLoading(false);
      }
    };
    let set = listeners.get(assetId);
    if (!set) {
      set = new Set();
      listeners.set(assetId, set);
    }
    set.add(listener);
    idbGetAsset(assetId)
      .then((d) => {
        if (!alive) return;
        if (d) {
          cache.set(assetId, d);
          setUrl(d);
        } else {
          setUrl(null);
        }
        setLoading(false);
      })
      .catch(() => {
        if (alive) {
          setUrl(null);
          setLoading(false);
        }
      });
    return () => {
      alive = false;
      set?.delete(listener);
    };
  }, [assetId]);

  return { url, loading };
}
