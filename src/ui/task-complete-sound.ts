import taskCompleteUrl from "../assets/task-complete.mp3";
import { shouldPlayTaskCompleteSound } from "./task-complete-sound-policy";

/**
 * Task-complete SFX (Web Audio).
 *
 * Root cause of the recurring “works, then dies while developing other features”
 * bug: Chromium/Electron caps hardware AudioContexts (~6 per tab). Our `dev`
 * pipeline writes `.hotreload` on every rebuild, so Hot Reload runs
 * unload→close→load→new AudioContext for unrelated edits. Closed contexts keep
 * their slot until GC; after a handful of reloads `new AudioContext()` fails or
 * yields a dead context, and silent catches make it look like “sound broke again”.
 *
 * Contract (Chromium + Hot Reload):
 * - ONE AudioContext per Obsidian window, stored on `window` so plugin reload
 *   reuses it (do not close on onunload)
 * - Decode once; play via a fresh BufferSource each time
 * - Failed decodes are not sticky
 * - Enable gate lives here; settings preview uses `{ force: true }`
 *
 * @see https://stackoverflow.com/questions/25046470 (context cap)
 * @see GeekBye / Howler: reuse context; close+recreate under reload thrash fails
 */

type AudioContextCtor = typeof AudioContext;

const PLAYBACK_GAIN = 0.85;
const RESUME_WAIT_MS = 250;

/**
 * Survives Hot Reload module re-evaluation. Must not be a module-local binding
 * alone — those reset on every reload while the old closed context still holds
 * a hardware slot.
 */
const RUNTIME_KEY = "__weaveTodoTaskCompleteSoundRuntime";

interface SoundRuntime {
	ctx: AudioContext | null;
	decodedBuffer: AudioBuffer | null;
	decodePromise: Promise<AudioBuffer | null> | null;
}

type RuntimeHost = Window & { [RUNTIME_KEY]?: SoundRuntime };

let enabledReader: () => boolean = () => true;

export function bindTaskCompleteSoundEnabled(reader: () => boolean): void {
	enabledReader = reader;
}

export function isTaskCompleteSoundEnabled(): boolean {
	return enabledReader() === true;
}

function runtime(): SoundRuntime {
	const host = window as RuntimeHost;
	let state = host[RUNTIME_KEY];
	if (!state) {
		state = { ctx: null, decodedBuffer: null, decodePromise: null };
		host[RUNTIME_KEY] = state;
	}
	return state;
}

function resolveAudioContextCtor(): AudioContextCtor | null {
	const w = window as Window & { webkitAudioContext?: AudioContextCtor };
	return window.AudioContext ?? w.webkitAudioContext ?? null;
}

function getAudioContext(): AudioContext | null {
	const state = runtime();
	if (state.ctx && state.ctx.state !== "closed") return state.ctx;
	const Ctor = resolveAudioContextCtor();
	if (!Ctor) return null;
	try {
		state.ctx = new Ctor();
	} catch {
		/* Cap exhausted — leave null; next gesture/warm may retry after GC. */
		state.ctx = null;
		return null;
	}
	return state.ctx;
}

function assertPlayableDataUrl(url: string): boolean {
	return /^data:audio\/mpeg;base64,[A-Za-z0-9+/]+=*$/i.test(url);
}

function rememberDecode(
	state: SoundRuntime,
	promise: Promise<AudioBuffer | null>,
): Promise<AudioBuffer | null> {
	return promise.then((buffer) => {
		if (!buffer) {
			state.decodePromise = null;
			state.decodedBuffer = null;
			return null;
		}
		state.decodedBuffer = buffer;
		return buffer;
	});
}

async function decodeFromBundledUrl(ctx: AudioContext): Promise<AudioBuffer | null> {
	const url = String(taskCompleteUrl || "").trim();
	if (!assertPlayableDataUrl(url)) return null;
	try {
		const response = await fetch(url);
		const bytes = await response.arrayBuffer();
		return await ctx.decodeAudioData(bytes.slice(0));
	} catch {
		return null;
	}
}

function loadBuffer(ctx: AudioContext): Promise<AudioBuffer | null> {
	const state = runtime();
	if (state.decodedBuffer) return Promise.resolve(state.decodedBuffer);
	if (!state.decodePromise) {
		state.decodePromise = rememberDecode(state, decodeFromBundledUrl(ctx));
	}
	return state.decodePromise;
}

function startBuffer(ctx: AudioContext, buffer: AudioBuffer): void {
	const source = ctx.createBufferSource();
	const gain = ctx.createGain();
	gain.gain.value = PLAYBACK_GAIN;
	source.buffer = buffer;
	source.connect(gain);
	gain.connect(ctx.destination);
	source.start(0);
}

async function ensureRunning(ctx: AudioContext, waitMs: number): Promise<boolean> {
	const running = () => ctx.state === "running";
	if (running()) return true;
	const resumed = ctx.resume().then(
		() => true,
		() => false,
	);
	const timeout = new Promise<boolean>((resolve) => {
		window.setTimeout(() => resolve(false), waitMs);
	});
	return (await Promise.race([resumed, timeout])) && running();
}

/** Pre-decode on the shared context (creates it once per Obsidian window). */
export function warmTaskCompleteSound(): void {
	try {
		const ctx = getAudioContext();
		if (!ctx) return;
		void loadBuffer(ctx);
	} catch {
		/* ignore */
	}
}

/**
 * Play the bundled cue.
 * @param options.force — settings preview; ignores the enable toggle
 */
export function playTaskCompleteSound(options?: { force?: boolean }): void {
	if (!shouldPlayTaskCompleteSound(isTaskCompleteSoundEnabled(), options)) return;
	try {
		const ctx = getAudioContext();
		if (!ctx) return;
		if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);

		const ready = runtime().decodedBuffer;
		if (ready && ctx.state === "running") {
			startBuffer(ctx, ready);
			return;
		}

		void (async () => {
			if (!(await ensureRunning(ctx, RESUME_WAIT_MS))) return;
			const buffer = await loadBuffer(ctx);
			if (!buffer) return;
			if (ctx.state !== "running") return;
			startBuffer(ctx, buffer);
		})();
	} catch {
		/* ignore */
	}
}

/**
 * Plugin unload / Hot Reload: drop the enable bind only.
 * Do NOT close the shared AudioContext — that is what exhausted Chromium’s
 * ~6-context cap across unrelated `dev` rebuilds.
 */
export function disposeTaskCompleteSound(): void {
	enabledReader = () => false;
}
