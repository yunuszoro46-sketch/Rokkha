// Reading the user's own position as accurately as the device allows.
//
// One quick getCurrentPosition() call often returns the first, rough fix
// (Wi-Fi or cell tower, hundreds of metres off) or nothing at all on laptops.
// Instead we watch the position for a few seconds and keep the most accurate
// reading, stopping early once it is good enough. The flood check works on
// ~90 m grid cells, so a fix within about 50 m is enough.
//
// If no precise (GPS) reading comes, the device's rough location is used,
// which works on most laptops without a GPS chip.

export type LocationProblem = "unsupported" | "insecure" | "denied" | "unavailable" | "timeout";

export interface GpsFix {
  lng: number;
  lat: number;
  /** Radius in metres the device is ~68% sure the user is inside, or null if not given. */
  accuracy_m: number | null;
}

export class LocationError extends Error {
  problem: LocationProblem;
  constructor(problem: LocationProblem, isBn = false) {
    super(locationProblemText(problem, isBn));
    this.problem = problem;
  }
}

/** A short explanation of what went wrong (max 3 words to avoid breaking layouts). */
export function locationProblemText(problem: LocationProblem, isBn = false): string {
  switch (problem) {
    case "unsupported":
      return isBn
        ? "ব্রাউজারে অবস্থান অনুপলব্ধ"
        : "Location unsupported";
    case "insecure":
      return isBn
        ? "নিরাপদ সংযোগ প্রয়োজন"
        : "HTTPS required";
    case "denied":
      return isBn
        ? "অবস্থানের অনুমতি বন্ধ"
        : "Location permission blocked";
    case "unavailable":
      return isBn
        ? "অবস্থান পাওয়া যায়নি"
        : "Location unavailable";
    case "timeout":
      return isBn
        ? "সময়মতো অবস্থান মেলেনি"
        : "Location timed out";
  }
}

function problemFromCode(code: number): LocationProblem {
  // GeolocationPositionError: 1 = PERMISSION_DENIED, 2 = POSITION_UNAVAILABLE, 3 = TIMEOUT
  if (code === 1) return "denied";
  if (code === 3) return "timeout";
  return "unavailable";
}

function toFix(pos: GeolocationPosition): GpsFix {
  const accuracy = pos.coords.accuracy;
  return {
    lng: pos.coords.longitude,
    lat: pos.coords.latitude,
    accuracy_m: Number.isFinite(accuracy) ? Math.round(accuracy) : null,
  };
}

const QUICK_FALLBACK_MS = 3000; // no reading this long after permission: also ask for the rough location
const ROUGH_TRIES = 3; // laptops often fail the first request while Wi-Fi scanning starts up
const NO_ANSWER_MS = 60000; // how long the permission question may stay unanswered

/**
 * One request, one permission question. Precise readings are watched, and the rough (Wi-Fi) location is
 * asked for as well when none arrives quickly. The clock starts only once the person has answered the
 * permission question, so taking a moment to press "Allow" never fails the first try.
 * Rejects with the browser's error code.
 */
function bestFix(goodEnoughM: number, maxWaitMs: number): Promise<GpsFix> {
  return new Promise((resolve, reject) => {
    const geo = navigator.geolocation;
    let best: GpsFix | null = null;
    let done = false;
    let answered = false;
    let late = false; // past maxWaitMs: take the first reading that comes
    let tries = 0;
    let roughBusy = false;
    let lastCode = 3;
    let watchId: number | null = null;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const after = (ms: number, run: () => void) => { timers.push(setTimeout(() => !done && run(), ms)); };

    const finish = (code?: number) => {
      if (done) return;
      done = true;
      if (watchId !== null) geo.clearWatch(watchId);
      timers.forEach(clearTimeout);
      if (best) resolve(best);
      else reject(code ?? lastCode);
    };

    const take = (pos: GeolocationPosition) => {
      if (done) return;
      const fix = toFix(pos);
      if (!best || (fix.accuracy_m ?? Infinity) < (best.accuracy_m ?? Infinity)) best = fix;
      if (late || (best.accuracy_m ?? Infinity) <= goodEnoughM) finish();
      else start();
    };

    const askRough = () => {
      if (done || best || roughBusy) return;
      if (tries >= ROUGH_TRIES) { if (late) finish(); return; }
      tries += 1;
      roughBusy = true;
      geo.getCurrentPosition(
        (pos) => { roughBusy = false; take(pos); },
        (error) => {
          roughBusy = false;
          if (error.code === 1) return finish(1);
          lastCode = error.code;
          after(1000, askRough);
        },
        { enableHighAccuracy: false, maximumAge: 5 * 60 * 1000, timeout: 10000 }
      );
    };

    const start = () => {
      if (answered || done) return;
      answered = true;
      after(QUICK_FALLBACK_MS, askRough);
      after(maxWaitMs, () => {
        late = true;
        if (best) finish();
        else askRough();
      });
      after(maxWaitMs + 10000, () => finish());
    };

    watchId = geo.watchPosition(
      take,
      (error) => {
        if (done) return;
        if (error.code === 1) return finish(1);
        // "Not available yet" is common for the first second or two. Keep watching, and try the rough location now.
        lastCode = error.code;
        start();
        askRough();
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: maxWaitMs }
    );
    if (done) { geo.clearWatch(watchId); return; }

    after(NO_ANSWER_MS, start);
    navigator.permissions?.query({ name: "geolocation" }).then((p) => {
      if (p.state === "granted") return start();
      p.onchange = () => { if (p.state === "granted") start(); };
    }).catch(() => undefined); // not supported here: the first answer starts the clock instead
  });
}

let lastFix: { fix: GpsFix; at: number } | null = null;

/**
 * The user's position, as accurate as the device allows. Asks for permission.
 * Throws LocationError with a message the page can show as it is.
 *
 * `reuseMs`: a reading taken this recently on another page is used again, if it is accurate enough, so the
 * person is not asked twice. It is kept in memory only. Pass 0 when only a new reading will do (SOS).
 */
export async function readPreciseLocation(
  options: { isBn?: boolean; goodEnoughM?: number; maxWaitMs?: number; reuseMs?: number } = {}
): Promise<GpsFix> {
  const { isBn = false, goodEnoughM = 50, maxWaitMs = 12000, reuseMs = 5 * 60 * 1000 } = options;

  if (typeof window === "undefined" || !("geolocation" in navigator)) {
    throw new LocationError("unsupported", isBn);
  }
  if (window.isSecureContext === false) {
    throw new LocationError("insecure", isBn);
  }
  if (lastFix && Date.now() - lastFix.at < reuseMs && (lastFix.fix.accuracy_m ?? Infinity) <= goodEnoughM) {
    return lastFix.fix;
  }

  try {
    const fix = await bestFix(goodEnoughM, maxWaitMs);
    lastFix = { fix, at: Date.now() };
    return fix;
  } catch (code) {
    throw new LocationError(problemFromCode(code as number), isBn);
  }
}

/** Good enough to say which district someone is in: answers in a second or two on most devices. */
export const DISTRICT_ACCURACY_M = 3000;

/** "±20 m" style text for a reading's accuracy. */
export function accuracyText(fix: GpsFix, isBn = false): string {
  if (fix.accuracy_m === null) return "";
  const m = fix.accuracy_m >= 1000 ? `${(fix.accuracy_m / 1000).toFixed(1)} km` : `${fix.accuracy_m} m`;
  if (!isBn) return `±${m}`;
  const bnDigits = "০১২৩৪৫৬৭৮৯";
  return `±${m.replace(/\d/g, (d) => bnDigits[Number(d)]).replace("km", "কিমি").replace(" m", " মি")}`;
}
