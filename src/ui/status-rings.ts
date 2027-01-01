import type { StatusShare } from "../services/task-stats";
import { applyObsidianTooltip } from "../utils/obsidian-tooltip";
import { el, svgEl } from "./dom";
import { createAccentTitle } from "./title-chrome";

function renderRing(parent: HTMLElement, item: StatusShare): void {
	const cell = el("div", {
		cls: ["todo-stats-ring", `todo-stats-ring--${item.id}`],
		parent,
	});
	applyObsidianTooltip(cell, `${item.label} ${item.count}`);
	const svg = svgEl("svg", {
		cls: "todo-stats-ring__svg",
		attr: {
			viewBox: "0 0 36 36",
			"aria-hidden": "true",
		},
	});

	svgEl("circle", {
		cls: "todo-stats-ring__track",
		parent: svg,
		attr: {
			cx: "18",
			cy: "18",
			r: "15.5",
			fill: "none",
			"stroke-width": "3.2",
			pathLength: "100",
		},
	});

	svgEl("circle", {
		cls: "todo-stats-ring__value",
		parent: svg,
		attr: {
			cx: "18",
			cy: "18",
			r: "15.5",
			fill: "none",
			"stroke-width": "3.2",
			pathLength: "100",
			"stroke-dasharray": `${item.percent} ${Math.max(0, 100 - item.percent)}`,
			"stroke-dashoffset": "25",
			"stroke-linecap": "round",
		},
	});
	const dial = el("div", { cls: "todo-stats-ring__dial", parent: cell });
	dial.appendChild(svg);
	el("div", {
		cls: "todo-stats-ring__pct",
		text: `${item.percent}%`,
		parent: dial,
	});
	el("div", { cls: "todo-stats-ring__label", text: item.label, parent: cell });
}

/** Shared「任务状态」section: accent title + three progress rings. */
export function renderStatusRings(
	parent: HTMLElement,
	status: readonly StatusShare[],
	title: string,
): HTMLElement {
	const section = el("section", { cls: "todo-stats-section", parent });
	const heading = el("div", { cls: "todo-stats-section__title", parent: section });
	createAccentTitle(heading, "todo-stats-section__label", title, "blue");
	const rings = el("div", { cls: "todo-stats-rings", parent: section });
	for (const item of status) renderRing(rings, item);
	return section;
}
