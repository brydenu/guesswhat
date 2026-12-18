import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';

interface CacheEntry {
  url: string;
  expiresAt: number;
}

// Module-level cache shared across pages so navigating doesn't re-sign every card image
const signedUrlCache = new Map<string, CacheEntry>();
const SIGNED_URL_TTL_SECONDS = 3600; // 1 hour
const CACHE_BUFFER_MS = 5 * 60 * 1000; // Refresh 5 minutes early

export function invalidateSignedUrl(storagePath: string) {
  signedUrlCache.delete(storagePath);
}

export function useSignedImageUrls(paths: ReadonlyArray<string | null | undefined>) {
  const uniquePaths = useMemo(() => {
    const set = new Set<string>();
    for (const p of paths) {
      if (p) set.add(p);
    }
    return Array.from(set).sort();
  }, [paths]);

  const pathsKey = uniquePaths.join('|');

  const [urls, setUrls] = useState<Record<string, string>>(() => {
    const now = Date.now();
    const initial: Record<string, string> = {};
    for (const path of uniquePaths) {
      const cached = signedUrlCache.get(path);
      if (cached && cached.expiresAt > now) {
        initial[path] = cached.url;
      }
    }
    return initial;
  });

  const [failedPaths, setFailedPaths] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (uniquePaths.length === 0) {
      setUrls({});
      setFailedPaths(new Set());
      setLoading(false);
      return;
    }

    const now = Date.now();
    const resolved: Record<string, string> = {};
    const missing: string[] = [];

    for (const path of uniquePaths) {
      const cached = signedUrlCache.get(path);
      if (cached && cached.expiresAt > now) {
        resolved[path] = cached.url;
      } else {
        missing.push(path);
      }
    }

    setUrls(resolved);
    setFailedPaths(new Set());

    if (missing.length === 0) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    async function fetchMissing() {
      // Chunk requests in batches of 50 to keep Storage RPC payloads small
      const updated = { ...resolved };
      const failed = new Set<string>();
      const expiresAt = Date.now() + SIGNED_URL_TTL_SECONDS * 1000 - CACHE_BUFFER_MS;

      for (let i = 0; i < missing.length; i += 50) {
        const batch = missing.slice(i, i + 50);
        const { data, error } = await supabase.storage
          .from('card-images')
          .createSignedUrls(batch, SIGNED_URL_TTL_SECONDS);

        if (cancelled) return;

        if (!error && data) {
          const signedInBatch = new Set<string>();
          for (const item of data) {
            if (item.path && item.signedUrl) {
              signedUrlCache.set(item.path, { url: item.signedUrl, expiresAt });
              updated[item.path] = item.signedUrl;
              signedInBatch.add(item.path);
            }
          }
          for (const path of batch) {
            if (!signedInBatch.has(path)) {
              failed.add(path);
            }
          }
        } else {
          for (const path of batch) {
            failed.add(path);
          }
        }
      }

      if (!cancelled) {
        setUrls(updated);
        setFailedPaths(failed);
        setLoading(false);
      }
    }

    void fetchMissing();

    return () => {
      cancelled = true;
    };
  }, [pathsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return { urls, failedPaths, loading };
}
