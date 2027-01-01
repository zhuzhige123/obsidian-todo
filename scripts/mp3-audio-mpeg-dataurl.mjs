import path from "node:path";
import { readFile } from "node:fs/promises";

/**
 * Build-time contract for bundled MP3 cues:
 * always emit a playable `data:audio/mpeg;base64,...` string (never octet-stream).
 */
export function encodeMp3AsAudioMpegDataUrl(bytes) {
	const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
	return `data:audio/mpeg;base64,${buffer.toString("base64")}`;
}

export function createMp3AudioMpegDataUrlPlugin() {
	return {
		name: "mp3-audio-mpeg-dataurl",
		setup(build) {
			build.onResolve({ filter: /\.mp3$/i }, (args) => ({
				path: path.isAbsolute(args.path)
					? args.path
					: path.join(args.resolveDir, args.path),
				namespace: "mp3-audio-mpeg-dataurl",
			}));

			build.onLoad({ filter: /.*/, namespace: "mp3-audio-mpeg-dataurl" }, async (args) => {
				const bytes = await readFile(args.path);
				const dataUrl = encodeMp3AsAudioMpegDataUrl(bytes);
				return {
					contents: `export default ${JSON.stringify(dataUrl)};`,
					loader: "js",
					watchFiles: [args.path],
				};
			});
		},
	};
}
