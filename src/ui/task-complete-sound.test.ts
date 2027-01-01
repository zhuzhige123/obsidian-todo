import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { pathToFileURL } from "node:url";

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
