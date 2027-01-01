import {
	isLocalePreference,
	type ListGroupMode,
	type LocalePreference,
} from "./i18n";
import {
	DEFAULT_LICENSE_INFO,
	DEFAULT_LICENSE_STORE,
	type LicenseInfo,
	type LicenseStore,
} from "./types/license";
import { normalizeLicenseStore } from "./utils/license-state";

export type { ListGroupMode, LocalePreference };
export type { LicenseInfo, LicenseStore };

export type CalendarDensity = "full" | "two" | "one";

export type SidebarTab = "myday" | "suggest" | "day" | "list" | "stats";

export const SIDEBAR_TABS: readonly SidebarTab[] = ["myday", "suggest", "day", "list", "stats"];

export function isSidebarTab(value: unknown): value is SidebarTab {
	return typeof value === "string" && (SIDEBAR_TABS as readonly string[]).includes(value);
}

export type TaskPriority = "highest" | "high" | "medium" | "low" | "lowest" | null;

/** How priority appears on task rows (markdown markers unchanged). */
export type PriorityDisplayMode = "flag" | "tasks";

export const PRIORITY_DISPLAY_MODES: readonly PriorityDisplayMode[] = ["flag", "tasks"];

export function isPriorityDisplayMode(value: unknown): value is PriorityDisplayMode {
	return value === "flag" || value === "tasks";
}

export interface ParsedTask {
	/** Stable key within a vault snapshot: path + line + content fingerprint */
	id: string;
	path: string;
	line: number;
	/** Raw markdown line */
	raw: string;
	/** Leading whitespace width (spaces; tab = 2) used for tree building */
	indent: number;
	/** Nesting depth 0…5 */
	depth: number;
	/** Parent task id within the same file, if any */
	parentId: string | null;
	/** Direct child task ids in document order */
	childIds: string[];
	/** Checkbox status */
	completed: boolean;
	/** Visible title without emoji markers / image embeds */
	title: string;
	/** Due date YYYY-MM-DD */
	due: string | null;
	/** Optional due time HH:mm (Tasks-compatible trailing time on 📅) */
	dueTime: string | null;
	scheduled: string | null;
	created: string | null;
	doneDate: string | null;
	priority: TaskPriority;
	/** True when the line has a Tasks `🔁` field. */
	recurring: boolean;
	/** Text after `🔁` (trimmed); null when the field is absent. */
	recurrenceRule: string | null;
	hasDescription: boolean;
	/** Wiki/markdown image embed targets stripped from the title */
	images: string[];
	tags: string[];
}

export interface TodoPluginSettings {
	/** `auto` follows Obsidian language; otherwise a fixed locale */
	locale: LocalePreference;
	groupByDocument: boolean;
	calendarDensity: CalendarDensity;
	/** Show the statistics sidebar tab in the toolbar */
	showStatsTab: boolean;
	/** Show the all-tasks list sidebar tab */
	showListTab: boolean;
	/** Grouping mode for the Tasks list tab */
	listGroupMode: ListGroupMode;
	/** Hide completed tasks in the Tasks list tab */
	listHideCompleted: boolean;
	/**
	 * When true, My Day and the Tasks list sort by Tasks-compatible priority
	 * (highest → lowest; unmarked between medium and low) before due/title.
	 */
	listSortByPriority: boolean;
	/**
	 * When true, checking a parent cascades to children and children roll up
	 * to parent (incl. indeterminate). When false, checkboxes are independent.
	 */
	parentChildCheckLink: boolean;
	/** Draw faint dashed nest guides under indented tasks */
	showNestGuideLines: boolean;
	/** Checkbox / strike / collapse motion chain; off = instant state change */
	enableTaskMotion: boolean;
	/**
	 * When motion is on: checking a parent auto-collapses its children rail
	 * at t≈200ms. Default off. Manual twist remains independent.
	 */
	autoCollapseOnParentComplete: boolean;
	/** Short cue when marking a task complete; independent of motion */
	enableTaskCompleteSound: boolean;
	/** Confirm before deleting a task (and its nested children) from the note. */
	confirmDeleteTask: boolean;
	/** Show the task-detail side drawer (toolbar button + open on select). */
	enableTaskDetailDrawer: boolean;
	/**
	 * Row priority affordance: colored flag icon, or Tasks plugin emoji
	 * (🔺⏫🔼🔽⏬). Only shown when the task has a priority.
	 */
	priorityDisplayMode: PriorityDisplayMode;
	/** Folder paths to exclude from scanning (vault-relative) */
	excludeFolders: string[];
	/** Inherit active licenses from installed Weave siblings (default true). */
	allowInheritedLicenses: boolean;
	/** Show locked premium entries in UI (default true). */
	showPremiumFeaturePreview: boolean;
	/** Legacy single-license mirror for series helpers. */
	license: LicenseInfo;
	/** Canonical local license store. */
	licenseState: LicenseStore;
}

export interface TodoPluginData {
	settings: TodoPluginSettings;
	/** Local calendar day (YYYY-MM-DD) this My Day list belongs to */
	myDayDate: string;
	/** Explicit My Day pins (due-today tasks are merged at display time). */
	myDayIds: string[];
	/**
	 * Due-today tasks hidden from My Day until the day rolls or due changes.
	 * Cleared by ensureToday / clearDismiss.
	 */
	myDayDismissedIds: string[];
	lastTab: SidebarTab;
	/** Vault-scoped KV used by license cloud cache / device helpers. */
	localKv: Record<string, string>;
}

export const DEFAULT_SETTINGS: TodoPluginSettings = {
	locale: "auto",
	groupByDocument: true,
	calendarDensity: "full",
	showStatsTab: true,
	showListTab: true,
	listGroupMode: "document",
	listHideCompleted: true,
	listSortByPriority: false,
	parentChildCheckLink: true,
	showNestGuideLines: true,
	enableTaskMotion: true,
	autoCollapseOnParentComplete: false,
	enableTaskCompleteSound: true,
	confirmDeleteTask: true,
	enableTaskDetailDrawer: false,
	priorityDisplayMode: "flag",
	excludeFolders: [],
	allowInheritedLicenses: true,
	showPremiumFeaturePreview: true,
	license: { ...DEFAULT_LICENSE_INFO },
	licenseState: { ...DEFAULT_LICENSE_STORE, localLicenses: [] },
};

export function createDefaultData(today: string): TodoPluginData {
	return {
		settings: {
			...DEFAULT_SETTINGS,
			license: { ...DEFAULT_LICENSE_INFO },
			licenseState: { ...DEFAULT_LICENSE_STORE, localLicenses: [] },
		},
		myDayDate: today,
		myDayIds: [],
		myDayDismissedIds: [],
		lastTab: "suggest",
		localKv: {},
	};
}

export function normalizeSettings(partial?: Partial<TodoPluginSettings>): TodoPluginSettings {
	const licenseState = normalizeLicenseStore(
		partial?.license,
		partial?.licenseState,
	);
	const merged: TodoPluginSettings = {
		...DEFAULT_SETTINGS,
		...(partial ?? {}),
		locale: isLocalePreference(partial?.locale) ? partial.locale : DEFAULT_SETTINGS.locale,
		excludeFolders: Array.isArray(partial?.excludeFolders)
			? partial.excludeFolders.filter((f): f is string => typeof f === "string")
			: [],
		listGroupMode:
			partial?.listGroupMode === "flat" ||
			partial?.listGroupMode === "document" ||
			partial?.listGroupMode === "tag"
				? partial.listGroupMode
				: DEFAULT_SETTINGS.listGroupMode,
		listSortByPriority:
			typeof partial?.listSortByPriority === "boolean"
				? partial.listSortByPriority
				: DEFAULT_SETTINGS.listSortByPriority,
		parentChildCheckLink:
			typeof partial?.parentChildCheckLink === "boolean"
				? partial.parentChildCheckLink
				: DEFAULT_SETTINGS.parentChildCheckLink,
		showNestGuideLines:
			typeof partial?.showNestGuideLines === "boolean"
				? partial.showNestGuideLines
				: DEFAULT_SETTINGS.showNestGuideLines,
		enableTaskMotion:
			typeof partial?.enableTaskMotion === "boolean"
				? partial.enableTaskMotion
				: DEFAULT_SETTINGS.enableTaskMotion,
		autoCollapseOnParentComplete:
			typeof partial?.autoCollapseOnParentComplete === "boolean"
				? partial.autoCollapseOnParentComplete
				: DEFAULT_SETTINGS.autoCollapseOnParentComplete,
		enableTaskCompleteSound:
			typeof partial?.enableTaskCompleteSound === "boolean"
				? partial.enableTaskCompleteSound
				: DEFAULT_SETTINGS.enableTaskCompleteSound,
		confirmDeleteTask:
			typeof partial?.confirmDeleteTask === "boolean"
				? partial.confirmDeleteTask
				: DEFAULT_SETTINGS.confirmDeleteTask,
		enableTaskDetailDrawer:
			typeof partial?.enableTaskDetailDrawer === "boolean"
				? partial.enableTaskDetailDrawer
				: DEFAULT_SETTINGS.enableTaskDetailDrawer,
		priorityDisplayMode: isPriorityDisplayMode(partial?.priorityDisplayMode)
			? partial.priorityDisplayMode
			: DEFAULT_SETTINGS.priorityDisplayMode,
		allowInheritedLicenses:
			typeof partial?.allowInheritedLicenses === "boolean"
				? partial.allowInheritedLicenses
				: DEFAULT_SETTINGS.allowInheritedLicenses,
		showPremiumFeaturePreview:
			typeof partial?.showPremiumFeaturePreview === "boolean"
				? partial.showPremiumFeaturePreview
				: DEFAULT_SETTINGS.showPremiumFeaturePreview,
		licenseState,
		license:
			licenseState.localLicenses[0] ??
			normalizeLicenseStore(partial?.license, null).localLicenses[0] ??
			{ ...DEFAULT_LICENSE_INFO },
	};
	return merged;
}
