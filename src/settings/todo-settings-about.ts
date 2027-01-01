import { Menu, setIcon } from "obsidian";
import type TodoPlugin from "../main";
import {
	WEAVE_AUTHOR_BILIBILI_URL,
	WEAVE_AUTHOR_GITHUB_URL,
	WEAVE_AUTHOR_XIAOHONGSHU_URL,
	WEAVE_QQ_PUBLIC_GROUP_URL,
	WEAVE_QQ_SERIES_MEMBER_GROUP_URL,
	WEAVE_TODO_FEEDBACK_MAILTO,
	WEAVE_WEBSITE_URL,
} from "../config/weave-links";
import {
	BRAND_ICON_BILIBILI,
	BRAND_ICON_GITHUB,
	BRAND_ICON_XIAOHONGSHU,
	appendBrandIcon,
} from "../ui/brand-icons";
import { openExternalHref, openObsidianWebUrl } from "../utils/open-web-url";
import { createSettingsPanel } from "./todo-settings-chrome";
import {
	FREE_FEATURE_DISPLAY_ORDER,
	TODO_PREMIUM_FEATURE_ORDER,
	type TodoFreeFeatureId,
} from "../services/premium/todo-premium-features";
import { resolveFeatureMetadata } from "../services/premium/PremiumFeatureGuard";
import type { MessageKey } from "../i18n/messages";

type Translate = (
	key: Parameters<TodoPlugin["t"]>[0],
	vars?: Record<string, string | number>,
) => string;

type BadgeTone = "purple" | "cyan" | "orange";

function openHttp(plugin: TodoPlugin, url: string): void {
	void openObsidianWebUrl(plugin.app, url);
}

/** Avoid Obsidian global `button` height chrome for multi-line rows. */
function bindRowActivate(el: HTMLElement, onActivate: (event: MouseEvent | KeyboardEvent) => void): void {
	el.addEventListener("click", (event) => onActivate(event));
	el.addEventListener("keydown", (event) => {
		if (event.key !== "Enter" && event.key !== " ") return;
		event.preventDefault();
		onActivate(event);
	});
}

function appendInfoRows(
	host: HTMLElement,
	rows: Array<{ label: string; value: string }>,
): void {
	const list = host.createDiv({ cls: "todo-about-info-rows" });
	for (const row of rows) {
		const item = list.createDiv({ cls: "todo-about-info-row" });
		item.createSpan({ cls: "todo-about-info-label", text: row.label });
		item.createSpan({ cls: "todo-about-info-value", text: row.value });
	}
}

function appendStripButton(
	host: HTMLElement,
	options: {
		label: string;
		lucide?: string;
		brandPath?: string;
		onClick: (event: MouseEvent | KeyboardEvent) => void;
	},
): void {
	const button = host.createDiv({
		cls: "todo-about-strip-btn",
		attr: { role: "button", tabindex: "0" },
	});
	if (options.brandPath) {
		appendBrandIcon(button, options.brandPath, "todo-brand-icon");
	} else if (options.lucide) {
		const icon = button.createSpan({ cls: "todo-about-strip-icon" });
		setIcon(icon, options.lucide);
	}
	button.createSpan({ cls: "todo-about-strip-label", text: options.label });
	bindRowActivate(button, options.onClick);
}

function appendPlatformRow(
	host: HTMLElement,
	options: {
		title: string;
		description: string;
		brandPath: string;
		onClick: () => void;
	},
): void {
	const row = host.createDiv({
		cls: "todo-about-platform-row",
		attr: { role: "button", tabindex: "0" },
	});
	const iconWrap = row.createSpan({ cls: "todo-about-platform-icon" });
	appendBrandIcon(iconWrap, options.brandPath);
	const text = row.createDiv({ cls: "todo-about-platform-text" });
	text.createDiv({ cls: "todo-about-platform-title", text: options.title });
	text.createDiv({
		cls: "todo-about-platform-desc",
		text: options.description,
	});
	bindRowActivate(row, () => options.onClick());
}

function appendPluginTable(
	host: HTMLElement,
	t: Translate,
	plugin: TodoPlugin,
	rows: Array<{
		title: string;
		description: string;
		badge?: string;
		badgeTone?: BadgeTone;
	}>,
): void {
	const table = host.createDiv({
		cls: "todo-about-plugin-table",
		attr: { "aria-label": t("aboutOtherPluginsTitle") },
	});
	const head = table.createDiv({
		cls: "todo-about-plugin-table-head",
		attr: { "aria-hidden": "true" },
	});
	head.createDiv({
		cls: "todo-about-plugin-table-cell is-head",
		text: t("aboutColumnPlugin"),
	});
	head.createDiv({
		cls: "todo-about-plugin-table-cell is-head",
		text: t("aboutColumnDescription"),
	});
	head.createDiv({
		cls: "todo-about-plugin-table-cell is-head is-tag",
		text: t("aboutColumnTag"),
	});

	for (const item of rows) {
		const row = table.createDiv({
			cls: "todo-about-plugin-table-row",
			attr: { role: "button", tabindex: "0" },
		});
		row.createDiv({
			cls: "todo-about-plugin-table-cell is-name",
			text: item.title,
		});
		row.createDiv({
			cls: "todo-about-plugin-table-cell is-desc",
			text: item.description,
		});
		const tagCell = row.createDiv({
			cls: "todo-about-plugin-table-cell is-tag",
		});
		if (item.badge && item.badgeTone) {
			tagCell.createSpan({
				cls: `todo-about-plugin-badge is-${item.badgeTone}`,
				text: item.badge,
			});
		} else {
			tagCell.createSpan({
				cls: "todo-about-plugin-tag-empty",
				text: "—",
				attr: { "aria-hidden": "true" },
			});
		}
		bindRowActivate(row, () => openHttp(plugin, WEAVE_WEBSITE_URL));
	}
}

function showCommunityMenu(
	plugin: TodoPlugin,
	t: Translate,
	event: MouseEvent | KeyboardEvent,
): void {
	const menu = new Menu();
	menu.addItem((item) => {
		item.setTitle(t("aboutCommunityMenuWebsite")).onClick(() => {
			openHttp(plugin, WEAVE_WEBSITE_URL);
		});
	});
	menu.addItem((item) => {
		item.setTitle(t("aboutCommunityMenuQqPublic")).onClick(() => {
			openHttp(plugin, WEAVE_QQ_PUBLIC_GROUP_URL);
		});
	});
	menu.addItem((item) => {
		item.setTitle(t("aboutCommunityMenuQqMember")).onClick(() => {
			openHttp(plugin, WEAVE_QQ_SERIES_MEMBER_GROUP_URL);
		});
	});
	if (event instanceof MouseEvent) {
		menu.showAtMouseEvent(event);
		return;
	}
	const target = event.currentTarget;
	if (target instanceof HTMLElement) {
		const rect = target.getBoundingClientRect();
		menu.showAtPosition({ x: rect.left, y: rect.bottom + 4 });
	}
}

const FREE_FEATURE_I18N: Record<
	TodoFreeFeatureId,
	{ name: MessageKey; description: MessageKey }
> = {
	"my-day": {
		name: "todo.free.features.myDay.name",
		description: "todo.free.features.myDay.description",
	},
	"suggest-basic": {
		name: "todo.free.features.suggestBasic.name",
		description: "todo.free.features.suggestBasic.description",
	},
	"day-basic": {
		name: "todo.free.features.dayBasic.name",
		description: "todo.free.features.dayBasic.description",
	},
	"task-list": {
		name: "todo.free.features.taskList.name",
		description: "todo.free.features.taskList.description",
	},
	"create-task": {
		name: "todo.free.features.createTask.name",
		description: "todo.free.features.createTask.description",
	},
	"due-date": {
		name: "todo.free.features.dueDate.name",
		description: "todo.free.features.dueDate.description",
	},
	nesting: {
		name: "todo.free.features.nesting.name",
		description: "todo.free.features.nesting.description",
	},
	"plain-search": {
		name: "todo.free.features.plainSearch.name",
		description: "todo.free.features.plainSearch.description",
	},
};

function appendFeatureList(
	host: HTMLElement,
	items: Array<{ name: string; description: string }>,
): void {
	const list = host.createEl("ul", { cls: "todo-about-tier-list" });
	for (const item of items) {
		const li = list.createEl("li");
		li.createEl("strong", { text: item.name });
		if (item.description) {
			li.appendText(` — ${item.description}`);
		}
	}
}

/** About tab — contact strip + platforms + series plugin table. */
export function renderAboutSettings(root: HTMLElement, plugin: TodoPlugin): void {
	const t: Translate = (key, vars) => plugin.t(key, vars);
	const manifest = plugin.manifest;
	const largeBadge = t("aboutPluginBadgeLarge");

	const aboutPanel = createSettingsPanel(root, {
		title: t("aboutPanelTitle"),
		accent: "cyan",
		description: t("aboutIntro"),
	});
	appendInfoRows(aboutPanel.host, [
		{ label: t("aboutPluginName"), value: manifest.name },
		{ label: t("aboutVersion"), value: `v${manifest.version}` },
		{ label: t("aboutDeveloper"), value: t("aboutDeveloperValue") },
		{ label: t("aboutSeries"), value: t("aboutSeriesValue") },
	]);

	const freePanel = createSettingsPanel(root, {
		title: t("aboutFreeFeaturesTitle"),
		accent: "green",
		description: t("aboutFreeFeaturesDesc"),
	});
	appendFeatureList(
		freePanel.host,
		FREE_FEATURE_DISPLAY_ORDER.map((id) => {
			const keys = FREE_FEATURE_I18N[id];
			return { name: t(keys.name), description: t(keys.description) };
		}),
	);

	const premiumPanel = createSettingsPanel(root, {
		title: t("aboutPremiumFeaturesTitle"),
		accent: "orange",
		description: t("aboutPremiumFeaturesDesc"),
	});
	appendFeatureList(
		premiumPanel.host,
		TODO_PREMIUM_FEATURE_ORDER.map((id) => {
			const meta = resolveFeatureMetadata(id);
			return { name: meta.name, description: meta.description };
		}),
	);

	const contactPanel = createSettingsPanel(root, {
		title: t("aboutContactTitle"),
		accent: "purple",
	});
	const strip = contactPanel.host.createDiv({ cls: "todo-about-strip" });
	appendStripButton(strip, {
		label: t("aboutStripWebsite"),
		lucide: "globe",
		onClick: () => openHttp(plugin, WEAVE_WEBSITE_URL),
	});
	appendStripButton(strip, {
		label: t("aboutStripCommunity"),
		lucide: "users",
		onClick: (event) => showCommunityMenu(plugin, t, event),
	});
	appendStripButton(strip, {
		label: t("aboutStripGithub"),
		brandPath: BRAND_ICON_GITHUB,
		onClick: () => openHttp(plugin, WEAVE_AUTHOR_GITHUB_URL),
	});
	appendStripButton(strip, {
		label: t("aboutStripEmail"),
		lucide: "mail",
		onClick: () => openExternalHref(WEAVE_TODO_FEEDBACK_MAILTO),
	});

	const platforms = contactPanel.host.createDiv({ cls: "todo-about-platforms" });
	appendPlatformRow(platforms, {
		title: t("aboutXiaohongshu"),
		description: t("aboutXiaohongshuDesc"),
		brandPath: BRAND_ICON_XIAOHONGSHU,
		onClick: () => openHttp(plugin, WEAVE_AUTHOR_XIAOHONGSHU_URL),
	});
	appendPlatformRow(platforms, {
		title: t("aboutBilibili"),
		description: t("aboutBilibiliDesc"),
		brandPath: BRAND_ICON_BILIBILI,
		onClick: () => openHttp(plugin, WEAVE_AUTHOR_BILIBILI_URL),
	});

	const pluginsPanel = createSettingsPanel(root, {
		title: t("aboutOtherPluginsTitle"),
		accent: "green",
	});
	appendPluginTable(pluginsPanel.host, t, plugin, [
		{
			title: t("aboutPluginReader"),
			description: t("aboutPluginReaderDesc"),
			badge: largeBadge,
			badgeTone: "orange",
		},
		{
			title: t("aboutPluginReview"),
			description: t("aboutPluginReviewDesc"),
			badge: largeBadge,
			badgeTone: "purple",
		},
		{
			title: t("aboutPluginExam"),
			description: t("aboutPluginExamDesc"),
		},
		{
			title: t("aboutPluginIncremental"),
			description: t("aboutPluginIncrementalDesc"),
			badge: largeBadge,
			badgeTone: "cyan",
		},
	]);
}
