import taskCompleteUrl from "../assets/task-complete.mp3";

/**
 * Task-complete SFX via Web Audio (same layer Howler uses in Tick-Tones /
 * Checkbox Sounds). Avoids shared HTMLAudioElement pause/seek races that go
 * silent after hot-reload or a rejected play().
 */

type AudioContextCtor = typeof AudioContext;

let audioCtx: AudioContext | null = null;
let decodedBuffer: AudioBuffer | null = null;
let decodePromise: Promise<AudioBuffer | null> | null = null;

function resolveAudioContextCtor(): AudioContextCtor | null {
	const w = window as Window & { webkitAudioContext?: AudioContextCtor };
	return window.AudioContext ?? w.webkitAudioContext ?? null;
}

function getAudioContext(): AudioContext | null {
	const Ctor = resolveAudioContextCtor();
	if (!Ctor) return null;
	if (!audioCtx) audioCtx = new Ctor();
	return audioCtx;
}

/** Start resume in the same turn as the user gesture (do not await first). */
function kickResume(ctx: AudioContext): Promise<void> {
	if (ctx.state !== "suspended") return Promise.resolve();
	return ctx.resume().then(() => undefined);
}

function assertPlayableDataUrl(url: string): boolean {
	return /^data:audio\/mpeg;base64,[A-Za-z0-9+/]+=*$/i.test(url);
}

async function loadBuffer(ctx: AudioContext): Promise<AudioBuffer | null> {
	if (decodedBuffer) return decodedBuffer;
	if (!decodePromise) {
		decodePromise = (async () => {
			const url = String(taskCompleteUrl || "").trim();
			if (!assertPlayableDataUrl(url)) return null;
			const response = await fetch(url);
			const bytes = await response.arrayBuffer();
			/* slice() copies — decodeAudioData may detach the buffer. */
			return await ctx.decodeAudioData(bytes.slice(0));
		})()
			.then((buffer) => {
				decodedBuffer = buffer;
				return buffer;
			})
			.catch(() => null);
	}
	return decodePromise;
}

function startBuffer(ctx: AudioContext, buffer: AudioBuffer): void {
	const source = ctx.createBufferSource();
	const gain = ctx.createGain();
	gain.gain.value = 0.85;
	source.buffer = buffer;
	source.connect(gain);
	gain.connect(ctx.destination);
	source.start(0);
}

/**
 * Play the bundled task-complete cue.
 * Safe to call from checkbox / Space handlers; failures stay silent.
 */
export function playTaskCompleteSound(): void {
	try {
		const ctx = getAudioContext();
		if (!ctx) return;
		const resumed = kickResume(ctx);
		void (async () => {
			await resumed;
			if (ctx.state === "suspended") await ctx.resume();
			const buffer = await loadBuffer(ctx);
			if (!buffer) return;
			startBuffer(ctx, buffer);
		})();
	} catch {
		/* ignore */
	}
}
