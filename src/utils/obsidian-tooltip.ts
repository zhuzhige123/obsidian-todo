import { setTooltip, type TooltipOptions } from "obsidian";

/** Official Obsidian hover tip only — strips native `title` yellow bars. */
export function applyObsidianTooltip(
	el: HTMLElement,
	text: string | null | undefined,
	options?: TooltipOptions,
): void {
	setTooltip(el, String(text ?? ""), options);
	el.removeAttribute("title");
}
