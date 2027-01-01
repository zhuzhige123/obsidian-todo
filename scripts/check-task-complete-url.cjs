const fs = require("fs");
const path = require("path");

const mainJs = fs.readFileSync(path.join(__dirname, "..", "main.js"), "utf8");

const importMatch = mainJs.match(
	/(?:var|const|let) task_complete_default = "(data:audio\/mpeg;base64,[A-Za-z0-9+/=]+)"/,
);
if (!importMatch) {
	console.error(
		"task-complete.mp3 must bundle as data:audio/mpeg;base64,... (mp3-audio-mpeg-dataurl plugin)",
	);
	process.exit(1);
}

const url = importMatch[1];
if (url.includes("application/octet-stream") || url.startsWith("data:audio/mpeg;base64,data:")) {
	console.error("invalid task-complete data URL:", url.slice(0, 80));
	process.exit(1);
}

if (/resolveTaskCompleteUrl/.test(mainJs)) {
	console.error("runtime resolveTaskCompleteUrl leftover — build-time URL should be final");
	process.exit(1);
}

if (/sharedAudio/.test(mainJs) || !/AudioContext/.test(mainJs)) {
	console.error(
		"task-complete playback must use Web Audio (AudioContext), not shared HTMLAudioElement",
	);
	process.exit(1);
}

if (!/bindTaskCompleteSoundEnabled/.test(mainJs) || !/disposeTaskCompleteSound/.test(mainJs)) {
	console.error(
		"task-complete sound must bind settings enable + dispose on unload",
	);
	process.exit(1);
}

/* Window-scoped runtime: survives Hot Reload so we do not burn Chromium's ~6 context cap. */
if (!/__weaveTodoTaskCompleteSoundRuntime/.test(mainJs)) {
	console.error(
		"task-complete sound must keep AudioContext on window (__weaveTodoTaskCompleteSoundRuntime)",
	);
	process.exit(1);
}

/*
 * dispose must not close() the shared context — that recreates the Hot Reload
 * create/close thrash that silently kills sound after a few unrelated rebuilds.
 */
const disposeIdx = mainJs.indexOf("function disposeTaskCompleteSound");
if (disposeIdx < 0) {
	console.error("missing disposeTaskCompleteSound");
	process.exit(1);
}
const disposeSlice = mainJs.slice(disposeIdx, disposeIdx + 280);
if (/\.close\s*\(/.test(disposeSlice)) {
	console.error(
		"disposeTaskCompleteSound must not call AudioContext.close (Hot Reload context-cap)",
	);
	process.exit(1);
}

/* Failed decode must clear the in-flight promise so the next play can retry. */
if (!/decodePromise = null/.test(mainJs)) {
	console.error("task-complete decode failures must clear decodePromise for retry");
	process.exit(1);
}

/* Wiring still present after view refactors (complete path + settings preview). */
const playCalls = mainJs.match(/playTaskCompleteSound\(/g) ?? [];
if (playCalls.length < 2) {
	console.error(
		`expected playTaskCompleteSound( at least twice (complete + preview), found ${playCalls.length}`,
	);
	process.exit(1);
}

console.log("ok", url.slice(0, 48) + "...", `(${url.length} chars)`);
