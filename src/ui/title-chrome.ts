import { clearChildren, el } from "./dom";

export type WeaveAccentColor =
	| "purple"
	| "pink"
	| "blue"
	| "cyan"
	| "green"
	| "orange"
	| "yellow"
	| "red";

const ACCENT_CLASS_BY_COLOR: Record<WeaveAccentColor, string> = {
	purple: "weave-accent-purple",
	pink: "weave-accent-pink",
	blue: "weave-accent-blue",
	cyan: "weave-accent-cyan",
	green: "weave-accent-green",
	orange: "weave-accent-orange",
	yellow: "weave-accent-yellow",
	red: "weave-accent-red",
};

const ALL_ACCENT_CLASSES = Object.values(ACCENT_CLASS_BY_COLOR);

/** Paint Weave accent-bar chrome into an existing title host. */
export function paintAccentTitle(
	titleEl: HTMLElement,
	text: string,
	accent: WeaveAccentColor,
): void {
	titleEl.classList.remove(
		"weave-with-accent-bar",
		"todo-title-chrome--icon",
		...ALL_ACCENT_CLASSES,
	);
	clearChildren(titleEl);
	titleEl.classList.add("weave-with-accent-bar", ACCENT_CLASS_BY_COLOR[accent]);
	el("span", {
		cls: "todo-title-chrome-text",
		text,
		parent: titleEl,
	});
}

/** Create a titled element with Weave accent capsule bar. */
export function createAccentTitle(
	parent: HTMLElement,
	cls: string | string[],
	text: string,
	accent: WeaveAccentColor,
): HTMLElement {
	const title = el("div", { cls, parent });
	paintAccentTitle(title, text, accent);
	return title;
}

/** Update only the visible title text, keeping accent chrome. */
export function setAccentTitleText(titleEl: HTMLElement, text: string): void {
	const textEl = titleEl.querySelector(":scope > .todo-title-chrome-text");
	if (textEl instanceof HTMLElement) {
		textEl.textContent = text;
		return;
	}
	titleEl.textContent = text;
}
