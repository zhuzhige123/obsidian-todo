import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { pathToFileURL } from "node:url";
import { shouldPlayTaskCompleteSound } from "./task-complete-sound-policy";

describe("mp3 audio/mpeg data URL build contract", () => {
	it("encodes mp3 bytes as audio/mpeg data URL", async () => {
		const mod = await import(
			pathToFileURL(path.join(process.cwd(), "scripts/mp3-audio-mpeg-dataurl.mjs")).href
		);
		const bytes = readFileSync(path.join(process.cwd(), "src/assets/task-complete.mp3"));
		const url = mod.encodeMp3AsAudioMpegDataUrl(bytes);
		assert.match(url, /^data:audio\/mpeg;base64,[A-Za-z0-9+/]+=*$/);
		assert.equal(url.includes("application/octet-stream"), false);
		assert.equal(url.startsWith("data:audio/mpeg;base64,data:"), false);
	});
});

describe("task complete sound enable policy", () => {
	it("blocks when disabled unless force (preview)", () => {
		assert.equal(shouldPlayTaskCompleteSound(true), true);
		assert.equal(shouldPlayTaskCompleteSound(false), false);
		assert.equal(shouldPlayTaskCompleteSound(false, { force: true }), true);
		assert.equal(shouldPlayTaskCompleteSound(true, { force: true }), true);
		assert.equal(shouldPlayTaskCompleteSound(false, { force: false }), false);
	});
});

describe("task complete sound Hot Reload contract (source)", () => {
	it("keeps a window runtime key and does not close AudioContext on dispose", () => {
		const src = readFileSync(
			path.join(process.cwd(), "src/ui/task-complete-sound.ts"),
			"utf8",
		);
		assert.match(src, /__weaveTodoTaskCompleteSoundRuntime/);
		assert.match(src, /Do NOT close the shared AudioContext/);
		const disposeBlock = src.slice(src.indexOf("export function disposeTaskCompleteSound"));
		assert.equal(/\bclose\s*\(/.test(disposeBlock), false);
	});
});
