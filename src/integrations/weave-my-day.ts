/**
 * Weave ↔ Todo「我的一天」只读桥：读取钉住且今日有可学的牌组树，并打开学习。
 */
import type { App } from "obsidian";

export const WEAVE_PLUGIN_ID = "weave";
export const WEAVE_MY_DAY_PINNED_CHANGED_EVENT = "weave:my-day-pinned-decks-changed";

export type WeaveMyDayDeckNode = {
	id: string;
	name: string;
	treeDepth: number;
	parentId: string | null;
	newCount: number;
	learningCount: number;
	reviewCount: number;
	dueCount: number;
};

export const WEAVE_DATA_CHANGED_EVENT = "Weave:data-changed";

type WeaveOfficialAPI = {
	getMyDayStudyDecks?: () => Promise<WeaveMyDayDeckNode[]>;
	openDeckStudy?: (deckId: string) => Promise<{ success: boolean; error?: string }>;
	showMemoryDeckContextMenu?: (
		deckId: string,
		mouseEvent: MouseEvent,
	) => Promise<{ success: boolean; error?: string }>;
};

type WeavePluginHost = {
	getOfficialAPI?: () => WeaveOfficialAPI;
};

function getWeavePlugin(app: App): WeavePluginHost | null {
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
		host = getPlugin.call(pluginsContainer, WEAVE_PLUGIN_ID);
	}
	/* 移动端偶发 getPlugin 未就绪时，回退直读已启用插件表 */
	if ((!host || typeof host !== "object") && pluginsContainer?.plugins) {
		host = pluginsContainer.plugins[WEAVE_PLUGIN_ID];
	}
	if (!host || typeof host !== "object") return null;
	return host as WeavePluginHost;
}

function getWeaveOfficialAPI(app: App): WeaveOfficialAPI | null {
	const host = getWeavePlugin(app);
	if (!host || typeof host.getOfficialAPI !== "function") return null;
	try {
		return host.getOfficialAPI();
	} catch {
		return null;
	}
}

export function isWeaveAvailable(app: App): boolean {
	const api = getWeaveOfficialAPI(app);
	return Boolean(api && typeof api.getMyDayStudyDecks === "function");
}

export async function fetchWeaveMyDayStudyDecks(app: App): Promise<WeaveMyDayDeckNode[]> {
	const api = getWeaveOfficialAPI(app);
	if (!api || typeof api.getMyDayStudyDecks !== "function") {
		return [];
	}
	try {
		const nodes = await api.getMyDayStudyDecks();
		return Array.isArray(nodes) ? nodes : [];
	} catch {
		return [];
	}
}

export async function openWeaveDeckStudy(app: App, deckId: string): Promise<boolean> {
	const id = String(deckId || "").trim();
	if (!id) return false;
	const api = getWeaveOfficialAPI(app);
	if (!api || typeof api.openDeckStudy !== "function") {
		return false;
	}
	try {
		const result = await api.openDeckStudy(id);
		return result?.success !== false;
	} catch {
		return false;
	}
}

export async function showWeaveDeckContextMenu(
	app: App,
	deckId: string,
	mouseEvent: MouseEvent,
): Promise<boolean> {
	const id = String(deckId || "").trim();
	if (!id) return false;
	const api = getWeaveOfficialAPI(app);
	if (!api || typeof api.showMemoryDeckContextMenu !== "function") {
		return false;
	}
	try {
		const result = await api.showMemoryDeckContextMenu(id, mouseEvent);
		return result?.success !== false;
	} catch {
		return false;
	}
}
