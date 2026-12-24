import { Menu, setIcon } from "obsidian";
import type TodoPlugin from "../main";
import {
	WEAVE_AUTHOR_BILIBILI_URL,
	WEAVE_AUTHOR_GITHUB_URL,
	WEAVE_AUTHOR_XIAOHONGSHU_URL,
	WEAVE_DISCORD_CHANNEL_URL,
	WEAVE_OTHER_GROUPS_DOCS_URL,
	WEAVE_QQ_PUBLIC_GROUP_URL,
	WEAVE_QQ_SERIES_MEMBER_GROUP_URL,
	WEAVE_TODO_FEEDBACK_MAILTO,
	WEAVE_WEBSITE_PRICING_URL,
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

type Translate = (
	key: Parameters<TodoPlugin["t"]>[0],
	vars?: Record<string, string | number>,
) => string;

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

function appendPluginRow(
	host: HTMLElement,
	options: {
		title: string;
		description: string;
		onClick: () => void;
	},
): void {
	const row = host.createDiv({
		cls: "todo-about-plugin-row",
		attr: { role: "button", tabindex: "0" },
	});
	row.createDiv({ cls: "todo-about-plugin-title", text: options.title });
	row.createDiv({
		cls: "todo-about-plugin-desc",
		text: options.description,
	});
	bindRowActivate(row, () => options.onClick());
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
		item.setTitle(t("aboutCommunityMenuPricing")).onClick(() => {
			openHttp(plugin, WEAVE_WEBSITE_PRICING_URL);
		});
	});
	menu.addSeparator();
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
	menu.addItem((item) => {
		item.setTitle(t("aboutCommunityMenuDiscord")).onClick(() => {
			openHttp(plugin, WEAVE_DISCORD_CHANNEL_URL);
		});
	});
	menu.addItem((item) => {
		item.setTitle(t("aboutCommunityMenuOtherGroups")).onClick(() => {
			openHttp(plugin, WEAVE_OTHER_GROUPS_DOCS_URL);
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

/** About tab — scheme C: series strip + personal platforms + flat plugin list. */
export function renderAboutSettings(root: HTMLElement, plugin: TodoPlugin): void {
	const t: Translate = (key, vars) => plugin.t(key, vars);
	const manifest = plugin.manifest;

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
	const pluginList = pluginsPanel.host.createDiv({ cls: "todo-about-plugin-list" });
	const otherPlugins: Array<{
		titleKey: Parameters<TodoPlugin["t"]>[0];
		descKey: Parameters<TodoPlugin["t"]>[0];
	}> = [
		{ titleKey: "aboutPluginReader", descKey: "aboutPluginReaderDesc" },
		{ titleKey: "aboutPluginReview", descKey: "aboutPluginReviewDesc" },
		{ titleKey: "aboutPluginExam", descKey: "aboutPluginExamDesc" },
		{
			titleKey: "aboutPluginIncremental",
			descKey: "aboutPluginIncrementalDesc",
		},
	];
	for (const item of otherPlugins) {
		appendPluginRow(pluginList, {
			title: t(item.titleKey),
			description: t(item.descKey),
			onClick: () => openHttp(plugin, WEAVE_WEBSITE_URL),
		});
	}
}
