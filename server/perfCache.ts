import crypto from 'node:crypto';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class TtlLruCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();
  private hits = 0;
  private misses = 0;
  private readonly name: string;
  private readonly maxEntries: number;
  private readonly ttlMs: number;

  constructor(name: string, maxEntries: number, ttlMs: number) {
    this.name = name;
    this.maxEntries = maxEntries;
    this.ttlMs = ttlMs;
  }

  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses += 1;
      return undefined;
    }
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      this.misses += 1;
      return undefined;
    }
    // Refresh LRU order
    this.store.delete(key);
    this.store.set(key, entry);
    this.hits += 1;
    return entry.value;
  }

  set(key: string, value: T): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + this.ttlMs,
    });
  }

  stats() {
    return {
      name: this.name,
      entries: this.store.size,
      hits: this.hits,
      misses: this.misses,
    };
  }
}

export function sha256Hex(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export const pdfExtractCache = new TtlLruCache<{
  text: string;
  extractionNote: string;
}>('pdf_extract', 80, 24 * 60 * 60 * 1000);

export const domainDetectCache = new TtlLruCache<{
  primaryDomain: string;
  secondaryDomains: string[];
  suggestedJurisdiction: string;
  rationale: string;
}>('domain_detect', 120, 60 * 60 * 1000);

export const researchResultCache = new TtlLruCache<unknown>(
  'legal_research',
  80,
  20 * 60 * 1000
);

export function getAllCacheStats() {
  const caches = [
    pdfExtractCache.stats(),
    domainDetectCache.stats(),
    researchResultCache.stats(),
  ];
  const totalHits = caches.reduce((acc, c) => acc + c.hits, 0);
  const totalMisses = caches.reduce((acc, c) => acc + c.misses, 0);
  return {
    totalHits,
    totalMisses,
    caches,
  };
}
