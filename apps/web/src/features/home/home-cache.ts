/**
 * Stale-while-revalidate cache for Home's background data. Pure (no React,
 * no fetch) so the node --test file can exercise it directly.
 */

type Entry<T> = { data: T; fetchedAt: number };

export class SwrCache<T> {
  private entries = new Map<string, Entry<T>>();
  private inflight = new Map<string, Promise<T | null>>();
  private readonly minIntervalMs: number;

  constructor(minIntervalMs: number) {
    this.minIntervalMs = minIntervalMs;
  }

  /** Cached data for instant display, or null before the first success. */
  get(key: string): T | null {
    return this.entries.get(key)?.data ?? null;
  }

  /** Forgets timestamps so the next revalidation fetches, keeping the data. */
  invalidate(): void {
    for (const [key, entry] of this.entries)
      this.entries.set(key, {
        data: entry.data,
        fetchedAt: Number.NEGATIVE_INFINITY,
      });
  }

  /**
   * Fetches fresh data and replaces the cache. Unforced calls (focus or
   * visibility) are throttled to once per interval; mounts pass force.
   * Concurrent calls share one request. On failure the cached data stays
   * and null is returned, so callers keep showing what they have.
   */
  async revalidate(
    key: string,
    now: number,
    fetcher: () => Promise<T>,
    force: boolean,
  ): Promise<T | null> {
    const running = this.inflight.get(key);
    if (running) return running;
    const entry = this.entries.get(key);
    if (!force && entry && now - entry.fetchedAt < this.minIntervalMs)
      return entry.data;
    const request = fetcher()
      .then((data) => {
        this.entries.set(key, { data, fetchedAt: now });
        return data;
      })
      .catch(() => null)
      .finally(() => this.inflight.delete(key));
    this.inflight.set(key, request);
    return request;
  }
}
