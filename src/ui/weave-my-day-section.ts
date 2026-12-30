/**
 * My Day 钉住牌组树行（扁平无凸起；蓝/橙/绿计数；⋯ 菜单）。
 */
import { setIcon } from "obsidian";
import type { WeaveMyDayDeckNode } from "../integrations/weave-my-day";
import { applyObsidianTooltip } from "../utils/obsidian-tooltip";
import { el } from "./dom";

export type WeaveMyDaySectionLabels = {
	openStudy: string;
	deckMenu: string;
};

function formatStat(value: number): string {
	return value > 0 ? String(value) : "0";
}

export function renderWeaveMyDaySection(
	parent: HTMLElement,
	decks: readonly WeaveMyDayDeckNode[],
	labels: WeaveMyDaySectionLabels,
	handlers: {
		onOpenStudy: (deckId: string) => void | Promise<void>;
		onOpenMenu: (deckId: string, event: MouseEvent) => void | Promise<void>;
	},
): void {
	if (!decks.length) return;

	const section = el("section", { cls: "todo-section todo-weave-study", parent });

	for (const deck of decks) {
		const row = el("div", {
			cls: "todo-weave-deck-row",
			parent: section,
			attr: {
				"data-deck-id": deck.id,
			},
		});
		row.style.setProperty("--todo-weave-depth", String(Math.max(0, deck.treeDepth)));

		const main = el("button", {
			/* clickable-icon：抵御移动端 button:not(.clickable-icon) 全局凸起样式 */
			cls: "todo-weave-deck-row__main clickable-icon",
			parent: row,
			attr: {
				type: "button",
				"aria-label": `${labels.openStudy}: ${deck.name}`,
			},
		});

		const twist = el("span", { cls: "todo-weave-deck-row__twist", parent: main });
		if (deck.treeDepth > 0) {
			setIcon(twist, "corner-down-right");
		}

		el("span", {
			cls: "todo-weave-deck-row__title",
			text: deck.name,
			parent: main,
		});

		const stats = el("div", { cls: "todo-weave-deck-row__stats", parent: main });
		const newEl = el("span", {
			cls: "todo-weave-stat is-new",
			text: formatStat(deck.newCount),
			parent: stats,
		});
		if (deck.newCount <= 0) newEl.classList.add("is-zero");
		const learnEl = el("span", {
			cls: "todo-weave-stat is-learning",
			text: formatStat(deck.learningCount),
			parent: stats,
		});
		if (deck.learningCount <= 0) learnEl.classList.add("is-zero");
		const reviewEl = el("span", {
			cls: "todo-weave-stat is-review",
			text: formatStat(deck.reviewCount),
			parent: stats,
		});
		if (deck.reviewCount <= 0) reviewEl.classList.add("is-zero");

		main.addEventListener("click", () => {
			void handlers.onOpenStudy(deck.id);
		});

		const menuBtn = el("button", {
			cls: "todo-weave-deck-row__menu clickable-icon",
			parent: row,
			attr: {
				type: "button",
				"aria-label": labels.deckMenu,
			},
		});
		setIcon(menuBtn, "more-horizontal");
		applyObsidianTooltip(menuBtn, labels.deckMenu);
		menuBtn.addEventListener("click", (event) => {
			event.preventDefault();
			event.stopPropagation();
			void handlers.onOpenMenu(deck.id, event);
		});
	}
}
