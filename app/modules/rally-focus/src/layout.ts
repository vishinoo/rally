/**
 * Pure layout and timing maths for the group recap. The native compositor receives a
 * RecapPlan built here, so all geometry and timing lives in one tested place.
 */

export const RECAP_WIDTH = 1080;
export const RECAP_HEIGHT = 1920;
export const RECAP_FPS = 30;

/** Seconds the grid plays before the freeze (min..max). */
export const MAIN_MIN_SECONDS = 4;
export const MAIN_MAX_SECONDS = 11;
/** Freeze on everyone's last frame with goals shown. */
export const FREEZE_SECONDS = 2.5;
/** End card. */
export const END_CARD_SECONDS = 1.5;
/** Hook text shown over the start of the grid. */
export const HOOK_SECONDS = 0.8;

export interface Rect { x: number; y: number; width: number; height: number }

export interface Grid {
  cols: number;
  rows: number;
  /** One rect per person, in reading order. */
  tiles: Rect[];
  /** Cells left empty (3 or 5 people); the compositor fills them with room stats. */
  empty: Rect[];
}

/** 1 = full screen, 2 = stacked, 3-4 = 2x2, 5-6 = 2x3. */
export function gridFor(people: number, width = RECAP_WIDTH, height = RECAP_HEIGHT): Grid {
  if (!Number.isInteger(people) || people < 1 || people > 6) {
    throw new RangeError(`gridFor: people must be 1..6, got ${people}`);
  }
  const [cols, rows] = people === 1 ? [1, 1] : people === 2 ? [1, 2] : people <= 4 ? [2, 2] : [2, 3];
  const cells: Rect[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      // integer edges so tiles meet exactly with no seams
      const x0 = Math.round((c * width) / cols);
      const x1 = Math.round(((c + 1) * width) / cols);
      const y0 = Math.round((r * height) / rows);
      const y1 = Math.round(((r + 1) * height) / rows);
      cells.push({ x: x0, y: y0, width: x1 - x0, height: y1 - y0 });
    }
  }
  return { cols, rows, tiles: cells.slice(0, people), empty: cells.slice(people) };
}

export interface RecapTiming {
  /** Seconds the grid plays (all clips retimed to this). */
  mainSeconds: number;
  /** Multiply each clip's duration by this to fit mainSeconds (<1 = faster). */
  timeScale: number;
  freezeStart: number;
  endCardStart: number;
  totalSeconds: number;
}

/**
 * Clips are written at 30 fps with one captured frame per video frame, so a clip of N
 * frames lasts N/30 s. The longest clip sets the pace; everyone is retimed by the same
 * factor so tiles stay in sync with the shared session clock.
 */
export function recapTiming(longestClipFrames: number): RecapTiming {
  if (!(longestClipFrames > 0)) throw new RangeError('recapTiming: need at least one frame');
  const natural = longestClipFrames / RECAP_FPS;
  const mainSeconds = clamp(natural, MAIN_MIN_SECONDS, MAIN_MAX_SECONDS);
  const freezeStart = mainSeconds;
  const endCardStart = freezeStart + FREEZE_SECONDS;
  return {
    mainSeconds,
    timeScale: mainSeconds / natural,
    freezeStart,
    endCardStart,
    totalSeconds: endCardStart + END_CARD_SECONDS,
  };
}

/** "3h 12m", "25m", "45s". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

/** Running clock text: "0:00", "25:00", "3:12:00". */
export function clockLabel(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(h > 0 ? 2 : 1, '0');
  const ss = String(sec).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/**
 * The clock is drawn from pre-rendered images, one per step. Returns the labels to render,
 * evenly spaced from 0 to focusSeconds (inclusive), at most `steps` + 1 of them.
 */
export function clockSteps(focusSeconds: number, steps = 60): string[] {
  const n = Math.max(1, Math.floor(steps));
  return Array.from({ length: n + 1 }, (_, i) => clockLabel((focusSeconds * i) / n));
}

/** Default opening text. `subject` is the room name or group objective, e.g. "Orgo". */
export function defaultHook(people: number, subject: string): string {
  const what = subject.trim() ? `${subject.trim()} lock-in` : 'lock-in';
  return people <= 1 ? `My ${what}` : `Our ${people}-person ${what}`;
}

/** Suggested caption for the share sheet. */
export function defaultCaption(people: number, subject: string, focusSeconds: number, totalSeconds: number): string {
  return `${defaultHook(people, subject)}, ${formatDuration(focusSeconds)} in ${Math.round(totalSeconds)} seconds`;
}

export interface EndCardStats {
  focusSeconds: number;
  people: number;
  sessions: number;
  /** People whose lock broke (emergency unlock or permission revoked). */
  phonesTouched: number;
  offCamera?: number;
}

export function endCardLines(s: EndCardStats): string[] {
  const lines = [
    `${formatDuration(s.focusSeconds)} · ${s.people} ${s.people === 1 ? 'person' : 'people'}`,
    `${s.sessions} ${s.sessions === 1 ? 'session' : 'sessions'} · ${s.phonesTouched} ${s.phonesTouched === 1 ? 'phone' : 'phones'} touched`,
  ];
  if (s.offCamera && s.offCamera > 0) lines.push(`+${s.offCamera} studying off-camera`);
  return lines;
}

export interface RecapPlan {
  width: number;
  height: number;
  fps: number;
  grid: Grid;
  timing: RecapTiming;
  hookSeconds: number;
  clockLabels: string[];
}

export function recapPlan(people: number, longestClipFrames: number, focusSeconds: number): RecapPlan {
  return {
    width: RECAP_WIDTH,
    height: RECAP_HEIGHT,
    fps: RECAP_FPS,
    grid: gridFor(people),
    timing: recapTiming(longestClipFrames),
    hookSeconds: HOOK_SECONDS,
    clockLabels: clockSteps(focusSeconds),
  };
}

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}
