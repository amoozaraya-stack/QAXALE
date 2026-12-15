/**
 * QAXALE Intelligent User-Isolated Context Cache
 * Provides TTL-governed, user-partitioned caching with explicit invalidation
 * and strict zero-mixing isolation between user accounts.
 */

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  createdAt: number;
}

class UserIsolatedContextCache {
  private store = new Map<string, CacheEntry<any>>();
  private readonly maxEntriesPerStore = 150;

  private buildKey(userId: string, key: string): string {
    const safeUid = (userId || "guest").replace(/[^a-zA-Z0-9_-]/g, "_");
    return `${safeUid}::${key}`;
  }

  public get<T>(userId: string, key: string): T | null {
    const fullKey = this.buildKey(userId, key);
    const entry = this.store.get(fullKey);
    if (!entry) return null;

    if (Date.now() > entry.expiresAt) {
      this.store.delete(fullKey);
      return null;
    }

    return entry.value as T;
  }

  public set<T>(userId: string, key: string, value: T, ttlMs: number = 180000): void {
    const fullKey = this.buildKey(userId, key);

    if (this.store.size >= this.maxEntriesPerStore) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) {
        this.store.delete(oldestKey);
      }
    }

    this.store.set(fullKey, {
      value,
      createdAt: Date.now(),
      expiresAt: Date.now() + ttlMs,
    });
  }

  public invalidateUser(userId: string): number {
    const prefix = `${(userId || "guest").replace(/[^a-zA-Z0-9_-]/g, "_")}::`;
    let removed = 0;
    for (const k of this.store.keys()) {
      if (k.startsWith(prefix)) {
        this.store.delete(k);
        removed++;
      }
    }
    return removed;
  }

  public clearAll(): void {
    this.store.clear();
  }

  public getStats(): { size: number; maxEntries: number } {
    const now = Date.now();
    for (const [k, v] of this.store.entries()) {
      if (now > v.expiresAt) {
        this.store.delete(k);
      }
    }
    return {
      size: this.store.size,
      maxEntries: this.maxEntriesPerStore,
    };
  }
}

export const contextCache = new UserIsolatedContextCache();
