import { test, expect } from "@playwright/test";

// "Use my location" has to work on the first press. A stand-in for the browser's geolocation, with times in ms;
// setTimeout runs 100 times faster than real, so the waits in the code stay the real ones.

type Ok = (p: unknown) => void;
type Bad = (e: { code: number }) => void;
const FAST = 100;
const realTimeout = setTimeout;
const at = (accuracy: number) => ({ coords: { longitude: 90.4, latitude: 23.8, accuracy } });

function browser(geo: { watch: (ok: Ok, bad: Bad) => void; once?: (ok: Ok, bad: Bad, call: number) => void }, state = "granted") {
  const calls = { watch: 0, once: 0 };
  const permission = { state, onchange: null as null | (() => void) };
  const g = globalThis as unknown as Record<string, unknown>;
  g.window = globalThis;
  g.setTimeout = (run: () => void, ms = 0) => realTimeout(run, ms / FAST);
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: {
    geolocation: {
      watchPosition: (ok: Ok, bad: Bad) => { calls.watch += 1; realTimeout(() => geo.watch(ok, bad), 0); return 1; },
      getCurrentPosition: (ok: Ok, bad: Bad) => { calls.once += 1; geo.once?.(ok, bad, calls.once); },
      clearWatch: () => undefined,
    },
    permissions: { query: async () => permission },
  } });
  return { calls, allow: () => { permission.state = "granted"; permission.onchange?.(); } };
}
const later = (ms: number, run: () => void) => realTimeout(run, ms / FAST);
const load = () => import("../../src/services/location");
const fresh = { reuseMs: 0 };

test.describe.configure({ mode: "serial" });
test.afterEach(() => { globalThis.setTimeout = realTimeout; delete (globalThis as unknown as Record<string, unknown>).window; });

test("taking 30 seconds to press Allow does not fail the first try, and asks only once", async () => {
  const { readPreciseLocation } = await load();
  const b = browser({ watch: (ok) => later(30_000, () => { b.allow(); ok(at(20)); }) }, "prompt");
  expect((await readPreciseLocation(fresh)).accuracy_m).toBe(20);
  expect(b.calls).toEqual({ watch: 1, once: 0 });
});

test("a first 'not available yet' is tried again without another press", async () => {
  const { readPreciseLocation } = await load();
  browser({ watch: (_ok, bad) => bad({ code: 2 }), once: (ok, bad, call) => (call === 1 ? bad({ code: 2 }) : ok(at(900))) });
  expect((await readPreciseLocation(fresh)).accuracy_m).toBe(900);
});

test("a laptop that never gives a precise reading uses its rough one", async () => {
  const { readPreciseLocation } = await load();
  browser({ watch: () => undefined, once: (ok) => ok(at(1500)) });
  expect((await readPreciseLocation(fresh)).accuracy_m).toBe(1500);
});

test("the precise reading wins over an earlier rough one", async () => {
  const { readPreciseLocation } = await load();
  browser({ watch: (ok) => later(6_000, () => ok(at(12))), once: (ok) => ok(at(1500)) });
  expect((await readPreciseLocation(fresh)).accuracy_m).toBe(12);
});

test("refused is said at once, and no location at all ends with an error", async () => {
  const { readPreciseLocation } = await load();
  const no = browser({ watch: (_ok, bad) => bad({ code: 1 }) });
  await expect(readPreciseLocation(fresh)).rejects.toMatchObject({ problem: "denied" });
  expect(no.calls.once).toBe(0);
  browser({ watch: (_ok, bad) => bad({ code: 2 }), once: (_ok, bad) => bad({ code: 2 }) });
  await expect(readPreciseLocation(fresh)).rejects.toMatchObject({ problem: "unavailable" });
});

test("another page uses the reading already given; SOS always takes a new one", async () => {
  const { readPreciseLocation } = await load();
  const b = browser({ watch: (ok) => ok(at(15)) });
  await readPreciseLocation(fresh);
  await readPreciseLocation();
  expect(b.calls.watch).toBe(1);
  await readPreciseLocation(fresh);
  expect(b.calls.watch).toBe(2);
});
