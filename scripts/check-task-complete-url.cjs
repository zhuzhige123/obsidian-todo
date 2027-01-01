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

console.log("ok", url.slice(0, 48) + "...", `(${url.length} chars)`);
