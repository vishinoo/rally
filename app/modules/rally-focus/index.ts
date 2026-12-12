/**
 * rally-focus: native iOS features for Rally.
 *
 *  - Lock:    Screen Time (FamilyControls + ManagedSettings + DeviceActivity) blocks other apps
 *             for the length of a focus session. Unlocks itself at endsAt even if Rally is killed.
 *  - Capture: front-camera timelapse, 1 frame every N seconds, written straight to an mp4.
 *  - Recap:   on-device split-screen composition of everyone's clips into a 1080x1920 video.
 *
 * Everything degrades safely: in Expo Go, on web, on Android or in tests the native module is
 * absent, isAvailable() is false and every call rejects with RallyFocusUnavailableError.
 */
import * as React from 'react';
import type { ViewProps } from 'react-native';
import { requireOptionalNativeModule, requireNativeView } from 'expo';

import { recapPlan, type RecapPlan } from './src/layout';

export * from './src/layout';

// ------------------------------------------------------------------ types

export type LockAuthStatus = 'approved' | 'denied' | 'notDetermined' | 'unavailable';
export type UnlockReason = 'ended' | 'emergency';

/**
 * 'block': only the apps, categories and sites the user picked are blocked (e.g. Instagram, YouTube).
 * 'allow': everything is blocked except the apps the user allows ("strict").
 * Apple keeps app identities private: lists are chosen in Apple's picker and live only on this device.
 */
export type LockMode = 'block' | 'allow';

export interface SelectionCounts {
  apps: number;
  categories: number;
  webDomains: number;
}

/** Most individual apps iOS will shield at once; past this, pick categories. */
export const MAX_SHIELDED_APPS = 50;

export interface StartLockOptions {
  sessionId: string;
  /** Server ends_at, already corrected by the client's measured clock offset. ISO 8601. */
  endsAtIso: string;
  /** Shown on the shield screen: "Locked in with <roomName>". */
  roomName?: string;
  /** Default: the user's preferred mode (getPreferredMode). */
  mode?: LockMode;
}

export interface LockState {
  locked: boolean;
  sessionId: string | null;
  endsAtIso: string | null;
  mode: LockMode | null;
}

export interface StartCaptureOptions {
  sessionId: string;
  /** Seconds between frames. Default 5. */
  intervalSeconds?: number;
}

export interface CaptureResult {
  /** file:// URI of the mp4 segment for this session (720x960, frame i at i/30 s). */
  fileUri: string;
  frames: number;
  /** Frames written as "stepped away" placeholders while Rally was not in the foreground. */
  awayFrames: number;
}

export interface RecapTile {
  name: string;
  /** Frames in this person's clip (sum of segments, from CaptureResult.frames). */
  frames: number;
  /** Local file:// URIs of this person's segments, in session order. */
  clipUris: string[];
  goal: string;
  completedGoal: boolean;
}

export interface RecapInput {
  tiles: RecapTile[]; // 1..6
  /** Opening text, e.g. "Our 5-person Orgo lock-in". */
  hook: string;
  /** Total focus time the running clock counts up to. */
  focusSeconds: number;
  /** End-card lines, e.g. ["3h 12m · 5 people", "4 sessions · 0 phones touched"]. */
  endCardLines: string[];
  /** People in the session who did not film; shown on the end card when > 0. */
  offCameraCount?: number;
}

export interface RecapResult {
  fileUri: string;
  durationSeconds: number;
}

export class RallyFocusUnavailableError extends Error {
  constructor() {
    super('rally-focus native module is not available (Expo Go, web, Android or tests)');
    this.name = 'RallyFocusUnavailableError';
  }
}

// ------------------------------------------------------------------ native binding

interface NativeRallyFocus {
  isLockSupported(): boolean;
  getAuthorizationStatus(): LockAuthStatus;
  requestAuthorization(): Promise<LockAuthStatus>;
  pickApps(mode: LockMode): Promise<SelectionCounts>;
  getSelectionCounts(mode: LockMode): SelectionCounts;
  getPreferredMode(): LockMode;
  setPreferredMode(mode: LockMode): void;
  startLock(sessionId: string, endsAtIso: string, roomName: string | null, mode: LockMode): Promise<number>;
  stopLock(reason: UnlockReason): Promise<void>;
  getLockState(): Partial<LockState>;
  getCameraPermission(): Promise<'granted' | 'denied' | 'undetermined'>;
  requestCameraPermission(): Promise<'granted' | 'denied' | 'undetermined'>;
  startCapture(sessionId: string, intervalSeconds: number): Promise<void>;
  stopCapture(): Promise<CaptureResult>;
  isCapturing(): boolean;
  composeRecap(input: RecapInput, plan: RecapPlan): Promise<RecapResult>;
}

const native = requireOptionalNativeModule<NativeRallyFocus>('RallyFocus');

function need(): NativeRallyFocus {
  if (!native) throw new RallyFocusUnavailableError();
  return native;
}

// ------------------------------------------------------------------ lock

/** True only in an iOS build that includes this module (dev build / TestFlight / App Store). */
export function isAvailable(): boolean {
  return native != null;
}

/**
 * True when this build can lock apps. False in Expo Go/web/tests and in builds made without
 * the Family Controls entitlement (RALLY_SCREEN_TIME=off), where filming still works.
 */
export function isLockSupported(): boolean {
  return native ? native.isLockSupported() : false;
}

export function getAuthorizationStatus(): LockAuthStatus {
  return native ? native.getAuthorizationStatus() : 'unavailable';
}

/** Shows the system Screen Time prompt (Face ID / passcode). Safe to call again; returns current status. */
export async function requestAuthorization(): Promise<LockAuthStatus> {
  return native ? native.requestAuthorization() : 'unavailable';
}

const NO_SELECTION: SelectionCounts = { apps: 0, categories: 0, webDomains: 0 };

/**
 * Presents Apple's app picker for the block list ('block') or the allowed list ('allow').
 * While a lock is running, a block list can only grow and the allowed list can't change.
 */
export async function pickApps(mode: LockMode): Promise<SelectionCounts> {
  if (!isLockSupported()) throw new Error('The phone lock isn’t available in this build.');
  return need().pickApps(mode);
}

/** @deprecated use pickApps('allow') */
export async function pickAllowedApps(): Promise<SelectionCounts> {
  return pickApps('allow');
}

export function getSelectionCounts(mode: LockMode): SelectionCounts {
  return native ? native.getSelectionCounts(mode) : NO_SELECTION;
}

/** The mode this device locks in unless a room requires strict. Default 'block'. */
export function getPreferredMode(): LockMode {
  return native ? native.getPreferredMode() : 'block';
}

export function setPreferredMode(mode: LockMode): void {
  native?.setPreferredMode(mode);
}

/**
 * Blocks the user's block list ('block') or everything except Rally, Phone and the allowed
 * apps ('allow') until endsAtIso. A system extension removes the block at endsAtIso even if
 * Rally is not running. Rejects if not authorized, or in 'block' mode with an empty list.
 * Sessions shorter than 15 minutes still lock, but only Rally itself (in the foreground)
 * can unlock them on time. Resolves to the number of things blocked ('block'), else 0.
 */
export async function startLock(opts: StartLockOptions): Promise<number> {
  return need().startLock(opts.sessionId, opts.endsAtIso, opts.roomName ?? null, opts.mode ?? getPreferredMode());
}

/** Removes the block. Use 'emergency' for the 3-second-hold unlock (the app reports it to the room). */
export async function stopLock(reason: UnlockReason = 'ended'): Promise<void> {
  return need().stopLock(reason);
}

export function getLockState(): LockState {
  const s = native?.getLockState() ?? {};
  return { locked: s.locked ?? false, sessionId: s.sessionId ?? null, endsAtIso: s.endsAtIso ?? null, mode: s.mode ?? null };
}

// ------------------------------------------------------------------ capture

export async function getCameraPermission() {
  return native ? native.getCameraPermission() : ('denied' as const);
}

export async function requestCameraPermission() {
  return native ? native.requestCameraPermission() : ('denied' as const);
}

/**
 * Starts the front-camera timelapse for this session. Keeps the screen awake.
 * While Rally is backgrounded the camera stops; on return, the gap is filled with
 * "stepped away" frames so the clip stays in sync with the session clock.
 */
export async function startCapture(opts: StartCaptureOptions): Promise<void> {
  return need().startCapture(opts.sessionId, opts.intervalSeconds ?? 5);
}

/** Finishes the mp4 for the current session. Upload it to timelapses/<session>/<user>/clip.mp4. */
export async function stopCapture(): Promise<CaptureResult> {
  return need().stopCapture();
}

export function isCapturing(): boolean {
  return native ? native.isCapturing() : false;
}

// ------------------------------------------------------------------ recap

/** Builds the 1080x1920 split-screen recap on this device. Clips must be local files. */
export async function composeRecap(input: RecapInput): Promise<RecapResult> {
  if (input.tiles.length < 1 || input.tiles.length > 6) {
    throw new Error('composeRecap: 1 to 6 tiles');
  }
  const longest = Math.max(...input.tiles.map((t) => t.frames));
  return need().composeRecap(input, recapPlan(input.tiles.length, longest, input.focusSeconds));
}

// ------------------------------------------------------------------ camera preview view

/** Live front-camera preview for the framing step and Film mode. Renders nothing when unavailable. */
export function CameraPreview(props: ViewProps & { mirrored?: boolean }) {
  if (!NativePreview) return null;
  return React.createElement(NativePreview, props);
}

const NativePreview: React.ComponentType<ViewProps & { mirrored?: boolean }> | null = native
  ? requireNativeView('RallyFocus')
  : null;

// ------------------------------------------------------------------ selected apps view

type SelectedAppsProps = ViewProps & { mode: LockMode; version?: number };

/**
 * Icons of the apps in the block or allowed list, drawn by iOS from private tokens.
 * Bump `version` after pickApps resolves to refresh. Renders nothing when unavailable.
 */
export function SelectedApps(props: SelectedAppsProps) {
  if (!NativeSelectedApps) return null;
  return React.createElement(NativeSelectedApps, props);
}

const NativeSelectedApps: React.ComponentType<SelectedAppsProps> | null = native
  ? requireNativeView('RallyFocus', 'SelectedAppsView')
  : null;
