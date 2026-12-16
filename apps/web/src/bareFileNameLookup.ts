// A message re-renders and remounts often (virtualized rows, streaming), so each name is
// looked up once. A miss expires: the agent may create the file after it first names it.
const MAX_ENTRIES = 2_000;
const MISS_TTL_MS = 30_000;

type Settled = { readonly match: string | null; readonly at: number };

const settled = new Map<string, Settled>();
const pending = new Map<string, Promise<string | null>>();

// The matched path, `null` for a miss, `undefined` when not looked up yet.
export function peekBareFileName(key: string): string | null | undefined {
  const entry = settled.get(key);
  if (entry === undefined) return undefined;
  if (entry.match === null && Date.now() - entry.at > MISS_TTL_MS) {
    settled.delete(key);
    return undefined;
  }
  return entry.match;
}

export function lookupBareFileName(key: string, find: () => Promise<string | null>) {
  const known = peekBareFileName(key);
  if (known !== undefined) return Promise.resolve(known);
  const inFlight = pending.get(key);
  if (inFlight) return inFlight;
  const lookup = find().catch(() => null);
  pending.set(key, lookup);
  void lookup.then((match) => {
    pending.delete(key);
    if (settled.size >= MAX_ENTRIES) settled.clear();
    settled.set(key, { match, at: Date.now() });
  });
  return lookup;
}
