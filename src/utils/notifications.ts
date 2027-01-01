import { Notice } from "obsidian";

/** Lightweight Notice wrapper for ported license / sponsor helpers. */
export function showNotification(
	message: string,
	_typeOrDuration: "info" | "success" | "error" | "warning" | number = 4000,
): void {
	const durationMs =
		typeof _typeOrDuration === "number" ? _typeOrDuration : 4000;
	new Notice(message, durationMs);
}
