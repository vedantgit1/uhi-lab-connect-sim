// Seeded, deterministic ID generation. No Math.random, no crypto.randomUUID:
// every ID in a response is derived from the request itself (action, `now` and
// the main ids), so the same input always produces the same output. That makes
// runs reproducible for review and lets tests compare whole responses.

/** 32-bit string hash: FNV-1a over UTF-16 code units, then murmur3's fmix32 avalanche. */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** mulberry32 PRNG. Returns a function yielding unsigned 32-bit integers. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}

/** Float in [0, 1) from a seeded stream. */
export function seededRandom(seed: string): () => number {
  const next = mulberry32(hashString(seed));
  return () => next() / 4294967296;
}

export interface IdSource {
  /** Prefixed short id, e.g. `log-3F9K2A`. */
  rid(prefix: string): string;
  /** RFC 4122 version-4-shaped UUID built from the seeded stream. */
  uuid(): string;
}

const RID_SPACE = 36 ** 6; // fits in 32 bits

/** Builds an id source seeded from the given parts (joined with a separator that cannot appear in a part ambiguously). */
export function idSource(...parts: (string | number | boolean | undefined | null)[]): IdSource {
  const seed = parts.map((p) => (p === undefined || p === null ? "" : String(p)).replace(/\|/g, "||")).join("|");
  const next = mulberry32(hashString(seed));
  const hex8 = () => next().toString(16).padStart(8, "0");
  return {
    rid(prefix) {
      return `${prefix}-${(next() % RID_SPACE).toString(36).padStart(6, "0").toUpperCase()}`;
    },
    uuid() {
      const h = hex8() + hex8() + hex8() + hex8();
      const variant = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
    },
  };
}
