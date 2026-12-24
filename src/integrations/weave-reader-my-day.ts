/**
 * Weave Reader ↔ Todo「我的一天」只读桥：读取钉住书籍并打开继续阅读。
 */
import type { App } from "obsidian";

export const WEAVE_READER_PLUGIN_ID = "weave-epub-reader";
export const WEAVE_READER_MY_DAY_PINNED_CHANGED_EVENT =
	"weave-reader:my-day-pinned-books-changed";

export type WeaveReaderMyDayStatChip = {
	label: string;
	tone?: "default" | "format" | "rating";
};

export type WeaveReaderMyDayPinnedBook = {
	bookId: string;
	title: string;
	author: string;
	translator: string | null;
	publisher: string | null;
	progressPercent: number;
	lastReadAt: number | null;
	lastReadLabel: string | null;
	excerptLabel: string | null;
	featuredQuote: string | null;
	coverDataUrl: string | null;
	statsChips: WeaveReaderMyDayStatChip[];
	formatLabel: string;
	chapterCount: number | null;
	wordCountLabel: string | null;
};

type WeaveReaderOfficialAPI = {
	getMyDayPinnedBooks?: () => Promise<WeaveReaderMyDayPinnedBook[]>;
	openMyDayPinnedBook?: (
		bookId: string,
	) => Promise<{ success: boolean; error?: string }>;
	getInfo?: () => {
		capabilities?: {
			myDayPinnedBooks?: boolean;
		};
	};
};

type WeaveReaderPluginHost = {
	getOfficialAPI?: () => WeaveReaderOfficialAPI;
};

function getReaderPlugin(app: App): WeaveReaderPluginHost | null {
	const pluginsContainer = (
		app as {
			plugins?: {
				getPlugin?: (id: string) => unknown;
				plugins?: Record<string, unknown>;
			};
		}
	).plugins;
	const getPlugin = pluginsContainer?.getPlugin;
	let host: unknown = null;
	if (typeof getPlugin === "function") {
		host = getPlugin.call(pluginsContainer, WEAVE_READER_PLUGIN_ID);
	}
	if ((!host || typeof host !== "object") && pluginsContainer?.plugins) {
		host = pluginsContainer.plugins[WEAVE_READER_PLUGIN_ID];
	}
	if (!host || typeof host !== "object") return null;
	return host;
}

function getReaderOfficialAPI(app: App): WeaveReaderOfficialAPI | null {
	const host = getReaderPlugin(app);
	if (!host || typeof host.getOfficialAPI !== "function") return null;
	try {
		return host.getOfficialAPI();
	} catch {
		return null;
	}
}

export function isWeaveReaderMyDayAvailable(app: App): boolean {
	const api = getReaderOfficialAPI(app);
	if (!api || typeof api.getMyDayPinnedBooks !== "function") {
		return false;
	}
	const caps = api.getInfo?.()?.capabilities;
	if (caps && caps.myDayPinnedBooks === false) {
		return false;
	}
	return true;
}

export async function fetchWeaveReaderMyDayPinnedBooks(
	app: App,
): Promise<WeaveReaderMyDayPinnedBook[]> {
	const api = getReaderOfficialAPI(app);
	if (!api || typeof api.getMyDayPinnedBooks !== "function") {
		return [];
	}
	try {
		const books = await api.getMyDayPinnedBooks();
		if (!Array.isArray(books)) return [];
		return books
			.map((book) => normalizePinnedBook(book))
			.filter((book): book is WeaveReaderMyDayPinnedBook => Boolean(book));
	} catch {
		return [];
	}
}

function asText(value: unknown): string {
	return typeof value === "string" ? value : "";
}

function normalizeStatChip(raw: unknown): WeaveReaderMyDayStatChip | null {
	if (!raw || typeof raw !== "object") return null;
	const record = raw as Record<string, unknown>;
	const label = asText(record.label).trim();
	if (!label) return null;
	const toneRaw = asText(record.tone).trim();
	const tone =
		toneRaw === "format" || toneRaw === "rating" || toneRaw === "default"
			? toneRaw
			: undefined;
	return tone ? { label, tone } : { label };
}

function normalizePinnedBook(raw: unknown): WeaveReaderMyDayPinnedBook | null {
	if (!raw || typeof raw !== "object") return null;
	const record = raw as Record<string, unknown>;
	const bookId = asText(record.bookId).trim();
	const title = asText(record.title).trim();
	if (!bookId || !title) return null;
	const progress =
		typeof record.progressPercent === "number" && Number.isFinite(record.progressPercent)
			? Math.max(0, Math.min(100, Math.round(record.progressPercent)))
			: 0;
	const lastReadAt =
		typeof record.lastReadAt === "number" && Number.isFinite(record.lastReadAt) && record.lastReadAt > 0
			? record.lastReadAt
			: null;
	const chapterCount =
		typeof record.chapterCount === "number" && Number.isFinite(record.chapterCount) && record.chapterCount > 0
			? Math.round(record.chapterCount)
			: null;

	const statsChips = Array.isArray(record.statsChips)
		? record.statsChips
				.map((chip) => normalizeStatChip(chip))
				.filter((chip): chip is WeaveReaderMyDayStatChip => Boolean(chip))
		: [];

	/* Older Reader builds: synthesize chips from flat fields. */
	if (!statsChips.length) {
		const wordCountLabel = asText(record.wordCountLabel).trim();
		if (wordCountLabel) statsChips.push({ label: wordCountLabel });
		if (chapterCount != null) statsChips.push({ label: `${chapterCount}` });
		const formatLabel = asText(record.formatLabel).trim();
		if (formatLabel) statsChips.push({ label: formatLabel, tone: "format" });
	}

	const author = asText(record.author).trim();
	const translator = asText(record.translator).trim();
	const publisher = asText(record.publisher).trim();
	const lastReadLabel = asText(record.lastReadLabel).trim();
	const excerptLabel = asText(record.excerptLabel).trim();
	const featuredQuote = asText(record.featuredQuote).trim();
	const coverDataUrl = asText(record.coverDataUrl).trim();
	const formatLabel = asText(record.formatLabel).trim();
	const wordCountLabel = asText(record.wordCountLabel).trim();

	return {
		bookId,
		title,
		author,
		translator: translator || null,
		publisher: publisher || null,
		progressPercent: progress,
		lastReadAt,
		lastReadLabel: lastReadLabel || null,
		excerptLabel: excerptLabel || null,
		featuredQuote: featuredQuote || null,
		coverDataUrl: coverDataUrl || null,
		statsChips,
		formatLabel,
		chapterCount,
		wordCountLabel: wordCountLabel || null,
	};
}

export async function openWeaveReaderMyDayBook(app: App, bookId: string): Promise<boolean> {
	const id = String(bookId || "").trim();
	if (!id) return false;
	const api = getReaderOfficialAPI(app);
	if (!api || typeof api.openMyDayPinnedBook !== "function") {
		return false;
	}
	try {
		const result = await api.openMyDayPinnedBook(id);
		return result?.success !== false;
	} catch {
		return false;
	}
}
