/**
 * My Day 钉住书籍卡 —— 对齐 Weave Reader 书架「继续阅读」信息卡：
 * 封面 + 标题/作者/meta + 胶囊 chips + 进度环徽章 + 扁平 CTA。
 */
import { TFile, setIcon, type App } from "obsidian";
import type { WeaveReaderMyDayPinnedBook } from "../integrations/weave-reader-my-day";
import { el } from "./dom";
import { createAccentTitle } from "./title-chrome";

export type WeaveReaderMyDaySectionLabels = {
	sectionTitle: string;
	continueReading: string;
	translator?: string;
};

function resolveCoverSrc(app: App, coverDataUrl: string | null): string | null {
	const raw = String(coverDataUrl || "").trim();
	if (!raw) return null;
	if (
		raw.startsWith("data:")
		|| raw.startsWith("http://")
		|| raw.startsWith("https://")
		|| raw.startsWith("blob:")
		|| raw.startsWith("app://")
	) {
		return raw;
	}
	try {
		const file = app.vault.getAbstractFileByPath(raw);
		if (file instanceof TFile) {
			return app.vault.getResourcePath(file);
		}
	} catch {
		/* ignore */
	}
	return null;
}

function resolveProgressToneClass(percent: number): string {
	const value = Math.max(0, Math.min(100, Math.round(percent)));
	if (value >= 90) return "is-progress-complete";
	if (value >= 70) return "is-progress-near";
	if (value >= 45) return "is-progress-high";
	if (value >= 25) return "is-progress-mid";
	if (value >= 1) return "is-progress-low";
	return "is-progress-start";
}

function renderProgressRingBadge(parent: HTMLElement, percent: number): void {
	const value = Math.max(0, Math.min(100, Math.round(percent)));
	const badge = el("div", {
		cls: `todo-weave-book-card__progress-badge epub-progress-ring-badge ${resolveProgressToneClass(value)}`,
		parent,
		attr: {
			role: "img",
			"aria-label": `${value}%`,
		},
	});
	badge.style.setProperty("--epub-progress-ring-fill", `${value}%`);
	el("span", {
		cls: "epub-progress-ring-badge-value",
		text: `${value}%`,
		parent: badge,
	});
}

function formatTranslatorLabel(raw: string, template?: string): string {
	const name = raw.trim();
	if (!name) return "";
	if (template && template.includes("{name}")) {
		return template.replace("{name}", name);
	}
	return name;
}

export function renderWeaveReaderMyDaySection(
	parent: HTMLElement,
	app: App,
	books: readonly WeaveReaderMyDayPinnedBook[],
	labels: WeaveReaderMyDaySectionLabels,
	handlers: {
		onContinueReading: (bookId: string) => void | Promise<void>;
	},
): void {
	if (!books.length) return;

	const section = el("section", { cls: "todo-section todo-weave-books", parent });
	const sectionHead = el("div", { cls: "todo-section__head", parent: section });
	createAccentTitle(sectionHead, "todo-section__title", labels.sectionTitle, "purple");

	const list = el("div", { cls: "todo-weave-book-list", parent: section });

	for (const book of books) {
		const card = el("article", {
			cls: "todo-weave-book-card",
			parent: list,
			attr: {
				"data-book-id": book.bookId,
			},
		});

		const main = el("div", { cls: "todo-weave-book-card__main", parent: card });

		const coverWrap = el("div", { cls: "todo-weave-book-card__cover", parent: main });
		const coverSrc = resolveCoverSrc(app, book.coverDataUrl);
		if (coverSrc) {
			el("img", {
				cls: "todo-weave-book-card__cover-img",
				parent: coverWrap,
				attr: {
					src: coverSrc,
					alt: "",
					draggable: "false",
				},
			});
		} else {
			const placeholder = el("div", {
				cls: "todo-weave-book-card__cover-placeholder",
				parent: coverWrap,
			});
			const iconHost = el("span", { parent: placeholder });
			setIcon(iconHost, "book-text");
		}

		const body = el("div", { cls: "todo-weave-book-card__body", parent: main });
		el("h3", {
			cls: "todo-weave-book-card__title",
			text: book.title,
			parent: body,
		});
		if (book.author) {
			el("p", {
				cls: "todo-weave-book-card__author",
				text: book.author,
				parent: body,
			});
		}
		const translatorLabel = formatTranslatorLabel(
			book.translator || "",
			labels.translator,
		);
		if (translatorLabel) {
			el("p", {
				cls: "todo-weave-book-card__translator",
				text: translatorLabel,
				parent: body,
			});
		}
		if (book.publisher) {
			el("p", {
				cls: "todo-weave-book-card__publisher",
				text: book.publisher,
				parent: body,
			});
		}

		const lastReadLabel = book.lastReadLabel?.trim() || "";
		const excerptLabel = book.excerptLabel?.trim() || "";
		if (lastReadLabel || excerptLabel) {
			const meta = el("p", { cls: "todo-weave-book-card__meta", parent: body });
			if (lastReadLabel) {
				el("span", {
					cls: "todo-weave-book-card__meta-item",
					text: lastReadLabel,
					parent: meta,
				});
			}
			if (excerptLabel) {
				el("span", {
					cls: "todo-weave-book-card__meta-item",
					text: excerptLabel,
					parent: meta,
				});
			}
		}

		if (book.featuredQuote) {
			el("p", {
				cls: "todo-weave-book-card__quote",
				text: book.featuredQuote,
				parent: body,
			});
		}

		if (book.statsChips.length) {
			const chips = el("div", {
				cls: "todo-weave-book-card__chips card-stats-chips",
				parent: body,
				attr: { "aria-hidden": "true" },
			});
			for (const chip of book.statsChips) {
				const classes = ["card-stat-chip"];
				if (chip.tone === "format") classes.push("is-format");
				if (chip.tone === "rating") classes.push("is-rating");
				el("span", {
					cls: classes.join(" "),
					text: chip.label,
					parent: chips,
				});
			}
		}

		renderProgressRingBadge(main, book.progressPercent);

		const cta = el("button", {
			cls: "todo-weave-book-card__cta clickable-icon",
			parent: card,
			attr: {
				type: "button",
				"aria-label": `${labels.continueReading}: ${book.title}`,
			},
		});
		cta.textContent = labels.continueReading;
		cta.addEventListener("click", (event) => {
			event.preventDefault();
			event.stopPropagation();
			void handlers.onContinueReading(book.bookId);
		});

		card.addEventListener("click", (event) => {
			const target = event.target as HTMLElement | null;
			if (target?.closest("button")) return;
			void handlers.onContinueReading(book.bookId);
		});
	}
}
