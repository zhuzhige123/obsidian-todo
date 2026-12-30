import type { MessageKey } from "./messages";

export type RuntimeTranslate = (
	key: MessageKey,
	vars?: Record<string, string | number>,
) => string;

let runtimeTranslate: RuntimeTranslate | null = null;

/** Bound from plugin onload so services can show locale-aware Notices. */
export function bindRuntimeTranslate(t: RuntimeTranslate): void {
	runtimeTranslate = t;
}

export function rt(
	key: MessageKey,
	vars?: Record<string, string | number>,
): string {
	if (runtimeTranslate) return runtimeTranslate(key, vars);
	return key;
}
