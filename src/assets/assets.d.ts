declare module "*.mp3" {
	/** Build emits a playable `data:audio/mpeg;base64,...` string. */
	const dataUrl: string;
	export default dataUrl;
}
