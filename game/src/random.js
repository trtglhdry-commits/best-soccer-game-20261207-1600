// Seeded PRNG (mulberry32). All match randomness flows through one of
// these, seeded once per match, so the same seed replays the same match.

// Make a deterministic random-number function from a 32-bit seed.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Pick a value in [min, max) from a rng function.
export function range(rng, min, max) {
  return min + rng() * (max - min);
}

// Pick one element of an array from a rng function.
export function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}
