import { ItemView, Menu, TFile, WorkspaceLeaf, setIcon } from "obsidian";
import type TodoPlugin from "../main";
import type { CalendarDensity, ParsedTask, SidebarTab, TaskPriority } from "../types";
import type { MessageKey } from "../i18n";
import {
	formatDayHeading,
	parseLocalDateKey,
	toLocalDateKey,
	weekdayLabelsMonStart,
	weekdayLabelsSunStart,
} from "../utils/dates";
import {
	getMarkersForDay,
	getSuggestionBuckets,
	getTasksForCalendarDay,
	groupTasksByPath,
} from "../services/task-queries";
import {
	expandMyDayVisibleTasks,
	resolveMyDayTasks,
} from "../services/my-day-membership";
import { filterTasksBySearch } from "../services/task-search";
import { groupOverdueTasks } from "../services/overdue-buckets";
import { computeTaskStats } from "../services/task-stats";
import { openTaskAtLine } from "../navigation/open-task";
import {
	canCompleteWithRecurrenceSpawns,
	deleteTask,
	indentTask,
	insertRootTask,
	insertSiblingTask,
	insertSubtask,
	outdentTask,
	setTaskCompleted,
	setTaskDue,
	setTaskPriority,
	setTaskTitle,
} from "../services/task-actions";
import { formatRecurrenceLabel } from "../services/task-recurrence";
import { confirmDeleteTask } from "../modals/ConfirmDeleteTaskModal";
import { renderCalendar } from "../ui/calendar";
import { createImageUrlResolver, renderTaskRow, type TaskRowLabels } from "../ui/task-row";
import { renderTaskDetailDrawer } from "../ui/task-detail-drawer";
import { documentGroupTitle, renderTaskGroup } from "../ui/task-group";
import {
	beginChildDraft,
	beginRootDraft,
	beginSiblingDraft,
	openChildDraftInPlace,
	removeDraftRowsInPlace,
	renderTaskForest,
	type TaskForestDraftHandlers,
} from "../ui/task-forest";
import { renderStatsView } from "../ui/stats-view";
import { renderTaskListView } from "../ui/task-list-view";
import { renderMyDayEmpty } from "../ui/myday-empty";
import { renderWeaveMyDaySection } from "../ui/weave-my-day-section";
import { renderWeaveReaderMyDaySection } from "../ui/weave-reader-my-day-section";
import {
	fetchWeaveMyDayStudyDecks,
	openWeaveDeckStudy,
	showWeaveDeckContextMenu,
	WEAVE_DATA_CHANGED_EVENT,
	WEAVE_MY_DAY_PINNED_CHANGED_EVENT,
	type WeaveMyDayDeckNode,
} from "../integrations/weave-my-day";
import {
	fetchWeaveReaderMyDayPinnedBooks,
	openWeaveReaderMyDayBook,
	WEAVE_READER_MY_DAY_PINNED_CHANGED_EVENT,
	type WeaveReaderMyDayPinnedBook,
} from "../integrations/weave-reader-my-day";
import { bindTaskListKeys } from "../ui/task-list-keys";
import {
	findTaskRowById,
	findTaskRowByRemapIds,
	patchCheckStatesForPath,
	playTaskCheckMotion,
	removeTaskRowLocally,
} from "../ui/task-check-motion";
import { playTaskCompleteSound } from "../ui/task-complete-sound";
import {
	activateTaskSession,
	clearTaskDraft,
	createTaskSession,
	disposeTaskSession,
	getTaskDraft,
	getSelectedTaskId,
	setSelectedTaskId,
	type TaskDraft,
	type TaskSessionStore,
} from "../ui/task-session";
import {
	addDateTimePanelCloseListener,
	closeActiveDateTimePanel,
	isDateTimePanelOpen,
} from "../ui/date-time-picker";
import { createTodoSearchPanel, type TodoSearchPanel } from "../ui/search-panel";
import { createTodoSideDrawer, type TodoSideDrawer } from "../ui/side-drawer";
import {
	createAccentTitle,
	paintAccentTitle,
	setAccentTitleText,
} from "../ui/title-chrome";
import { clearChildren, el } from "../ui/dom";
import { parseSearchQuery } from "../services/task-search";
import {
	hasTodoPremium,
	PREMIUM_FEATURES,
	requireTodoPremium,
} from "../services/premium/todo-premium-access";
import {
	addMenuSubmenuGroup,
	attachMenuApp,
	preferDomMenu,
} from "../utils/obsidian-menu";
import { applyObsidianTooltip } from "../utils/obsidian-tooltip";
import { isInCenter, isInSidebar, moveViewToLocation } from "../utils/view-location";

export const TODO_SIDEBAR_VIEW_TYPE = "todo-sidebar";

const OVERDUE_TITLE_KEYS: Record<string, MessageKey> = {
	"earlier-this-week": "overdueEarlierThisWeek",
	"last-week": "overdueLastWeek",
	"past-month": "overduePastMonth",
	earlier: "overdueEarlier",
	"older-than-year": "overdueOlderThanYear",
};

export class TodoSidebarView extends ItemView {
	plugin: TodoPlugin;
	private tab: SidebarTab = "suggest";
	private searchOpen = false;
	private searchQuery = "";
	private drawerOpen = false;
	private selectedDay = toLocalDateKey();
	private calendarMonth = parseLocalDateKey(toLocalDateKey());
	private unsubIndex: (() => void) | null = null;
	private rootEl: HTMLElement | null = null;
	private searchPanelEl: HTMLElement | null = null;
	private searchPanel: TodoSearchPanel | null = null;
	private searchBtnEl: HTMLButtonElement | null = null;
	private sideDrawer: TodoSideDrawer | null = null;
	private viewsHost: HTMLElement | null = null;
	private myDayHost: HTMLElement | null = null;
	private suggestHost: HTMLElement | null = null;
	private dayHost: HTMLElement | null = null;
	private listHost: HTMLElement | null = null;
	private statsHost: HTMLElement | null = null;
	private calendarHost: HTMLElement | null = null;
	private dayListHost: HTMLElement | null = null;
	private dayTitleEl: HTMLElement | null = null;
	private tabButtons = new Map<SidebarTab, HTMLButtonElement>();
	private unbindListKeys: (() => void) | null = null;
	/** Suppress index-driven refresh while a UI check-motion chain is running. */
	private motionLock = 0;
	/** Date/time panel edited a row; refresh once the panel closes. */
	private duePanelDirty = false;
	/** Debounce Weave data-changed → My Day refresh. */
	private weaveRefreshTimer: number | null = null;
	/**
	 * Debounce index → refresh. Peers (Tasks / Kanban): hover wash flickers when
	 * vault autosave / metadata churn full-rebuilds the list under the cursor.
	 */
	private indexRefreshTimer: number | null = null;
	/** Drop stale async My Day paints so overlapping fetches cannot clearChildren-race. */
	private myDayRefreshGeneration = 0;
	/** Last painted My Day content fingerprint — skip identical rebuilds (cover flicker). */
	private myDayPaintFingerprint: string | null = null;
	/** Suggest / list / day-list fingerprints — same skip contract as My Day. */
	private suggestPaintFingerprint: string | null = null;
	private listPaintFingerprint: string | null = null;
	private dayListPaintFingerprint: string | null = null;
	/** Per-leaf draft / selection / collapse — not shared across sidebars. */
	private readonly session: TaskSessionStore = createTaskSession();
	private unsubDatePanelClose: (() => void) | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: TodoPlugin) {
		super(leaf);
		this.plugin = plugin;
		this.tab = this.sanitizeTab(plugin.data.lastTab);
	}

	private activateSession(): void {
		activateTaskSession(this.session);
	}

	getViewType(): string {
		return TODO_SIDEBAR_VIEW_TYPE;
	}

	getDisplayText(): string {
		return this.plugin.t("pluginName");
	}

	getIcon(): string {
		return "check-square";
	}

	/** Rebuild chrome after locale / visibility settings change. */
	reloadFromSettings(): void {
		this.tab = this.sanitizeTab(this.tab);
		this.plugin.data.lastTab = this.tab;
		void this.plugin.savePluginData();
		const keepSearch = this.searchOpen;
		const keepQuery = this.searchQuery;
		const keepDrawer = this.drawerOpen;
		this.invalidateListPaintFingerprints();
		this.renderShell();
		this.searchOpen = keepSearch;
		this.searchQuery = keepQuery;
		if (keepSearch) {
			this.searchBtnEl?.classList.add("is-active");
			this.searchPanelEl?.classList.add("is-open");
			this.searchPanel?.setOpen(true);
			if (keepQuery) this.searchPanel?.input && (this.searchPanel.input.value = keepQuery);
		}
		if (keepDrawer && this.isTaskDetailDrawerEnabled()) this.openDrawer();
		else this.drawerOpen = false;
		this.refresh();
	}

	async onOpen(): Promise<void> {
		this.unsubIndex?.();
		this.unsubIndex = this.plugin.taskIndex.onChange(() => {
			this.scheduleIndexRefresh();
		});
		this.unsubDatePanelClose?.();
		this.unsubDatePanelClose = addDateTimePanelCloseListener(() => {
			if (!this.duePanelDirty) return;
			this.duePanelDirty = false;
			/* Regroup overdue/today buckets without jumping the viewport. */
			this.refreshPreservingScroll();
		});
		this.activateSession();
		this.renderShell();
		this.refresh();

		this.registerEvent(
			this.app.workspace.on("active-leaf-change", (leaf) => {
				if (leaf !== this.leaf) {
					this.searchPanel?.dismissSuggest();
					return;
				}
				this.activateSession();
				/* 从学习界面切回侧栏时刷新今日牌组计数 */
				this.scheduleMyDayWeaveRefresh();
			}),
		);

		const onWeavePinChange = (): void => {
			this.scheduleMyDayWeaveRefresh();
		};
		window.addEventListener(WEAVE_MY_DAY_PINNED_CHANGED_EVENT, onWeavePinChange);
		window.addEventListener(WEAVE_READER_MY_DAY_PINNED_CHANGED_EVENT, onWeavePinChange);
		this.register(() => {
			window.removeEventListener(WEAVE_MY_DAY_PINNED_CHANGED_EVENT, onWeavePinChange);
			window.removeEventListener(WEAVE_READER_MY_DAY_PINNED_CHANGED_EVENT, onWeavePinChange);
		});
		/* Weave 也会走 workspace.trigger；移动端 drawer 场景两条通道更稳 */
		this.registerEvent(
			this.app.workspace.on(WEAVE_MY_DAY_PINNED_CHANGED_EVENT as "layout-change", () => {
				this.scheduleMyDayWeaveRefresh();
			}),
		);
		this.registerEvent(
			this.app.workspace.on(WEAVE_READER_MY_DAY_PINNED_CHANGED_EVENT as "layout-change", () => {
				this.scheduleMyDayWeaveRefresh();
			}),
		);

		/* Study / card writes fire Weave:data-changed; keep My Day counts live. */
		this.registerEvent(
			this.app.workspace.on(WEAVE_DATA_CHANGED_EVENT as "layout-change", () => {
				this.scheduleMyDayWeaveRefresh();
			}),
		);
	}

	async onClose(): Promise<void> {
		closeActiveDateTimePanel();
		this.unsubDatePanelClose?.();
		this.unsubDatePanelClose = null;
		disposeTaskSession(this.session);
		this.duePanelDirty = false;
		if (this.weaveRefreshTimer != null) {
			window.clearTimeout(this.weaveRefreshTimer);
			this.weaveRefreshTimer = null;
		}
		if (this.indexRefreshTimer != null) {
			window.clearTimeout(this.indexRefreshTimer);
			this.indexRefreshTimer = null;
		}
		this.unsubIndex?.();
		this.unsubIndex = null;
		this.unbindListKeys?.();
		this.unbindListKeys = null;
		this.searchPanel?.destroy();
		this.searchPanel = null;
		this.sideDrawer?.destroy();
		this.sideDrawer = null;
		this.drawerOpen = false;
	}

	private scheduleIndexRefresh(): void {
		if (this.indexRefreshTimer != null) {
			window.clearTimeout(this.indexRefreshTimer);
		}
		this.indexRefreshTimer = window.setTimeout(() => {
			this.indexRefreshTimer = null;
			this.refresh();
		}, 160);
	}

	private scheduleMyDayWeaveRefresh(): void {
		/* Off My Day: skip — switching back to the tab already full-refreshes. */
		if (this.tab !== "myday") return;
		if (this.weaveRefreshTimer != null) {
			window.clearTimeout(this.weaveRefreshTimer);
		}
		this.weaveRefreshTimer = window.setTimeout(() => {
			this.weaveRefreshTimer = null;
			if (this.tab === "myday") this.refreshMyDay();
		}, 280);
	}

	/** Stable paint key for a task row (skip identical list rebuilds). */
	private taskPaintKey(task: ParsedTask): string {
		return [
			task.id,
			task.completed ? 1 : 0,
			task.priority ?? "",
			task.title,
			task.due ?? "",
			task.dueTime ?? "",
			task.scheduled ?? "",
			task.tags.join(","),
			task.depth,
			task.path,
			task.recurring ? 1 : 0,
			task.recurrenceRule ?? "",
			task.images.length,
		].join(":");
	}

	private draftPaintKey(): string {
		const draft = getTaskDraft();
		return draft ? JSON.stringify(draft) : "";
	}

	private invalidateListPaintFingerprints(): void {
		this.myDayPaintFingerprint = null;
		this.suggestPaintFingerprint = null;
		this.listPaintFingerprint = null;
		this.dayListPaintFingerprint = null;
	}

	private t(key: MessageKey, vars?: Record<string, string | number>): string {
		return this.plugin.t(key, vars);
	}

	private sanitizeTab(tab: SidebarTab): SidebarTab {
		if (tab === "stats" && !this.isStatsTabEnabled()) return "suggest";
		if (
			tab === "stats" &&
			!hasTodoPremium(this.app, PREMIUM_FEATURES.STATS_VIEW)
		) {
			return "suggest";
		}
		if (tab === "list" && !this.isListTabEnabled()) return "suggest";
		return tab;
	}

	private formatRecurrence(rule: string | null): string {
		return formatRecurrenceLabel(rule, (key, vars) => this.t(key, vars));
	}

	private duePickerLabels() {
		return {
			setDue: this.t("draftSetDue"),
			clearDueAria: this.t("draftClearDueAria"),
			closePanel: this.t("draftClosePanel"),
			prevMonth: this.t("prevMonth"),
			nextMonth: this.t("nextMonth"),
			weekdayLabels: weekdayLabelsSunStart(),
			recurrenceRepeat: this.t("recurrenceRepeat"),
			recurrenceNone: this.t("recurrenceNone"),
			recurrenceDaily: this.t("recurrenceDaily"),
			recurrenceWeekday: this.t("recurrenceWeekday"),
			recurrencePresetWeekly: this.t("recurrencePresetWeekly"),
			recurrencePresetMonthly: this.t("recurrencePresetMonthly"),
			recurrenceYearly: this.t("recurrenceYearly"),
			recurrenceWhenDone: this.t("recurrenceWhenDone"),
			formatRecurrence: (rule: string | null) => this.formatRecurrence(rule),
		};
	}

	private rowLabels(): TaskRowLabels {
		return {
			complete: this.t("complete"),
			incomplete: this.t("incomplete"),
			openTask: (title) =>
				this.isTaskDetailDrawerEnabled()
					? this.t("sideDrawerSelectTask", { title })
					: this.t("openTask", { title }),
			addToMyDay: this.t("addToMyDay"),
			removeFromMyDay: this.t("removeFromMyDay"),
			addSubtask: this.t("addSubtask"),
			addSubtaskDisabledCollapsed: this.t("addSubtaskDisabledCollapsed"),
			addSubtaskMaxDepth: this.t("addSubtaskMaxDepth"),
			collapseChildren: this.t("collapseChildren"),
			expandChildren: this.t("expandChildren"),
			recurring: this.t("recurring"),
			formatRecurrence: (rule) => this.formatRecurrence(rule),
			createdToday: this.t("createdToday"),
			hasAttachment: this.t("hasAttachment"),
			bugIssue: this.t("bugIssue"),
			duePicker: this.duePickerLabels(),
			priorityLabel: (priority) => {
				switch (priority) {
					case "highest":
						return this.t("menuTaskPriorityHighest");
					case "high":
						return this.t("menuTaskPriorityHigh");
					case "medium":
						return this.t("menuTaskPriorityMedium");
					case "low":
						return this.t("menuTaskPriorityLow");
					case "lowest":
						return this.t("menuTaskPriorityLowest");
				}
			},
		};
	}

	private draftRowLabels() {
		return {
			placeholder: this.t("addSubtaskPlaceholder"),
			confirmCreate: this.t("draftConfirmCreate"),
			...this.duePickerLabels(),
		};
	}

	private draftHandlers(): TaskForestDraftHandlers {
		return {
			labels: this.draftRowLabels(),
			onSubmit: (draft, title, due, dueTime) => {
				void this.commitDraft(draft, title, due, dueTime);
			},
			onCancel: () => {
				clearTaskDraft();
				if (this.rootEl) {
					removeDraftRowsInPlace(this.rootEl);
					return;
				}
				this.refreshPreservingScroll();
			},
		};
	}

	private async commitDraft(
		draft: TaskDraft,
		title: string,
		due: string | null,
		dueTime: string | null,
	): Promise<void> {
		this.activateSession();
		const fileTasks = this.plugin.taskIndex.getByPath(draft.path);
		let created: { line: number; path: string } | null = null;

		this.plugin.markLocalWrite(draft.path);
		if (draft.kind === "child") {
			const parent = this.plugin.taskIndex.getById(draft.parentId);
			if (!parent) {
				this.plugin.unmarkLocalWrite(draft.path);
				return;
			}
			created = await insertSubtask(
				this.app,
				parent,
				title,
				fileTasks,
				due,
				dueTime,
			);
		} else if (draft.kind === "sibling") {
			const anchor = this.plugin.taskIndex.getById(draft.afterId);
			if (!anchor) {
				this.plugin.unmarkLocalWrite(draft.path);
				return;
			}
			created = await insertSiblingTask(
				this.app,
				anchor,
				title,
				fileTasks,
				due,
				dueTime,
			);
		} else {
			created = await insertRootTask(
				this.app,
				draft.path,
				title,
				fileTasks,
				due,
				dueTime,
			);
		}

		/* Exit edit mode immediately — then sync disk → index → list. */
		clearTaskDraft();
		if (this.rootEl) removeDraftRowsInPlace(this.rootEl);

		if (!created) {
			this.plugin.unmarkLocalWrite(draft.path);
			this.refreshPreservingScroll();
			return;
		}
		const file = this.app.vault.getAbstractFileByPath(created.path);
		if (file instanceof TFile) {
			const remaps = await this.plugin.taskIndex.refreshFile(file, { emit: false });
			this.plugin.commitTaskIdRemaps(remaps);
		}
		this.refreshPreservingScroll();
	}

	/** Open child draft without rebuilding the whole list. */
	private openChildDraft(task: ParsedTask): void {
		const host = this.rootEl;
		const showGuides = this.plugin.data.settings.showNestGuideLines !== false;
		if (host && openChildDraftInPlace(host, task, this.draftHandlers(), showGuides)) {
			return;
		}
		if (!beginChildDraft(task)) return;
		this.refreshPreservingScroll();
	}

	private bindKeysToHost(host: HTMLElement | null): void {
		this.unbindListKeys?.();
		this.unbindListKeys = null;
		if (!host) return;
		this.activateSession();
		this.unbindListKeys = bindTaskListKeys(host, {
			getTaskById: (id) => this.plugin.taskIndex.getById(id),
			onIndent: (task) => {
				void (async () => {
					this.activateSession();
					this.plugin.markLocalWrite(task.path);
					const ok = await indentTask(
						this.app,
						task,
						this.plugin.taskIndex.getByPath(task.path),
					);
					this.activateSession();
					if (!ok) {
						this.plugin.unmarkLocalWrite(task.path);
						return;
					}
					const file = this.app.vault.getAbstractFileByPath(task.path);
					if (file instanceof TFile) {
						const remaps = await this.plugin.taskIndex.refreshFile(file, {
							emit: false,
						});
						this.plugin.commitTaskIdRemaps(remaps);
					}
					this.refresh();
				})();
			},
			onOutdent: (task) => {
				void (async () => {
					this.activateSession();
					this.plugin.markLocalWrite(task.path);
					const ok = await outdentTask(
						this.app,
						task,
						this.plugin.taskIndex.getByPath(task.path),
					);
					this.activateSession();
					if (!ok) {
						this.plugin.unmarkLocalWrite(task.path);
						return;
					}
					const file = this.app.vault.getAbstractFileByPath(task.path);
					if (file instanceof TFile) {
						const remaps = await this.plugin.taskIndex.refreshFile(file, {
							emit: false,
						});
						this.plugin.commitTaskIdRemaps(remaps);
					}
					this.refresh();
				})();
			},
			onAddSibling: (task) => {
				this.activateSession();
				beginSiblingDraft(task);
				this.refreshPreservingScroll();
			},
			onAddChild: (task) => {
				this.openChildDraft(task);
			},
			onCancelDraft: () => {
				if (!getTaskDraft()) return;
				clearTaskDraft();
				if (this.rootEl) {
					removeDraftRowsInPlace(this.rootEl);
					return;
				}
				this.refreshPreservingScroll();
			},
			onToggleComplete: (task) => {
				const next = !task.completed;
				this.toggleTaskComplete(task, next);
			},
		});
	}

	private renderShell(): void {
		this.searchPanel?.destroy();
		this.searchPanel = null;
		this.sideDrawer?.destroy();
		this.sideDrawer = null;
		this.invalidateListPaintFingerprints();

		const container = this.containerEl.children[1] as HTMLElement;
		clearChildren(container);
		container.classList.add("todo-sidebar-view");

		const root = el("div", { cls: "todo-sidebar", parent: container });
		this.rootEl = root;
		this.syncMotionAttr();

		const toolbar = el("div", {
			cls: ["todo-toolbar", "nav-header"],
			parent: root,
			attr: { role: "toolbar", "aria-label": this.t("toolbarLabel") },
		});
		const buttons = el("div", { cls: "nav-buttons-container", parent: toolbar });

		this.tabButtons.clear();
		this.tabButtons.set("myday", this.makeTabButton(buttons, "myday", "sun", this.t("tabMyDay")));
		this.tabButtons.set(
			"suggest",
			this.makeTabButton(buttons, "suggest", "lightbulb", this.t("tabSuggest")),
		);
		this.tabButtons.set("day", this.makeTabButton(buttons, "day", "calendar", this.t("tabDay")));
		this.tabButtons.set("list", this.makeTabButton(buttons, "list", "list", this.t("tabList")));
		this.tabButtons.set("stats", this.makeTabButton(buttons, "stats", "pie-chart", this.t("tabStats")));

		this.searchBtnEl = el("button", {
			cls: ["clickable-icon", "nav-action-button"],
			parent: buttons,
			attr: { type: "button", "aria-label": this.t("search") },
		});
		setIcon(this.searchBtnEl, "search");
		applyObsidianTooltip(this.searchBtnEl, this.t("search"));
		this.searchBtnEl.addEventListener("click", () => {
			if (this.searchOpen) this.closeSearch();
			else this.openSearch();
		});

		const toolsBtn = el("button", {
			cls: ["clickable-icon", "nav-action-button"],
			parent: buttons,
			attr: { type: "button", "aria-label": this.t("more") },
		});
		setIcon(toolsBtn, "settings");
		applyObsidianTooltip(toolsBtn, this.t("more"));
		toolsBtn.addEventListener("click", (event) => this.showToolsMenu(event, toolsBtn));

		/* Body host keeps the toolbar clickable while the overlay covers views. */
		const bodyHost = el("div", { cls: "todo-sidebar-body", parent: root });

		this.searchPanelEl = el("div", { cls: "todo-search-panel", parent: bodyHost });
		this.searchPanel = createTodoSearchPanel({
			app: this.app,
			placeholder: this.t("searchPlaceholder"),
			clearLabel: this.t("searchClear"),
			clearAriaLabel: this.t("searchClearAria"),
			allowFieldedSearch: hasTodoPremium(
				this.app,
				PREMIUM_FEATURES.FIELDED_SEARCH,
			),
			onFieldedSearchRequired: () => {
				requireTodoPremium(this.app, PREMIUM_FEATURES.FIELDED_SEARCH);
			},
			getTags: () => {
				const tags = new Set<string>();
				for (const task of this.plugin.taskIndex.getAll()) {
					for (const tag of task.tags) tags.add(tag);
				}
				return [...tags].sort((a, b) => a.localeCompare(b, "zh"));
			},
			onQueryChange: (query) => {
				this.searchQuery = query;
				this.refresh();
			},
		});
		this.searchPanelEl.appendChild(this.searchPanel.root);

		this.viewsHost = el("div", { cls: "todo-views", parent: bodyHost });
		this.myDayHost = el("div", {
			cls: "todo-view",
			parent: this.viewsHost,
			attr: { "data-name": "myday" },
		});
		this.suggestHost = el("div", {
			cls: "todo-view",
			parent: this.viewsHost,
			attr: { "data-name": "suggest" },
		});
		this.dayHost = el("div", {
			cls: "todo-view",
			parent: this.viewsHost,
			attr: { "data-name": "day" },
		});
		this.listHost = el("div", {
			cls: "todo-view",
			parent: this.viewsHost,
			attr: { "data-name": "list" },
		});
		this.statsHost = el("div", {
			cls: "todo-view",
			parent: this.viewsHost,
			attr: { "data-name": "stats" },
		});

		if (this.isTaskDetailDrawerEnabled()) {
			this.sideDrawer = createTodoSideDrawer({
				title: this.t("sideDrawerTitle"),
				closeLabel: this.t("sideDrawerClose"),
				getRestoreFocusEl: () => this.getDrawerRestoreFocusEl(),
				onOpenChange: (open) => {
					this.drawerOpen = open;
					if (open) this.paintTaskDetailDrawer();
				},
			});
			bodyHost.appendChild(this.sideDrawer.root);
		} else {
			this.drawerOpen = false;
		}

		this.buildDayWorkspaceShell();
		this.syncTabButtons();
	}

	private isTaskDetailDrawerEnabled(): boolean {
		return this.plugin.data.settings.enableTaskDetailDrawer === true;
	}

	private makeTabButton(
		parent: HTMLElement,
		tab: SidebarTab,
		icon: string,
		label: string,
	): HTMLButtonElement {
		const btn = el("button", {
			cls: ["clickable-icon", "nav-action-button"],
			parent,
			attr: {
				type: "button",
				"aria-label": label,
				"aria-pressed": "false",
				"data-tab": tab,
			},
		});
		try {
			setIcon(btn, icon);
		} catch {
			btn.textContent = label.slice(0, 1);
		}
		applyObsidianTooltip(btn, label);
		btn.addEventListener("click", () => this.setTab(tab));
		return btn;
	}

	private buildDayWorkspaceShell(): void {
		if (!this.dayHost) return;
		clearChildren(this.dayHost);

		const calToolbar = el("div", { cls: "todo-cal-toolbar", parent: this.dayHost });
		const monthLabel = el("div", { cls: "todo-cal-month", parent: calToolbar });
		el("span", {
			cls: "todo-cal-month__m",
			text: `${this.calendarMonth.getMonth() + 1}`,
			parent: monthLabel,
			attr: { "data-role": "month" },
		});
		el("span", {
			cls: "todo-cal-month__y",
			text: String(this.calendarMonth.getFullYear()),
			parent: monthLabel,
			attr: { "data-role": "year" },
		});

		const actions = el("div", { cls: "todo-cal-actions", parent: calToolbar });
		const prev = el("button", {
			cls: ["todo-cal-nav", "clickable-icon"],
			parent: actions,
			attr: { type: "button", "aria-label": this.t("prevMonth") },
		});
		setIcon(prev, "chevron-left");
		applyObsidianTooltip(prev, this.t("prevMonth"));
		prev.addEventListener("click", () => {
			this.calendarMonth = new Date(
				this.calendarMonth.getFullYear(),
				this.calendarMonth.getMonth() - 1,
				1,
			);
			this.refreshDayView();
		});

		const todayBtn = el("button", {
			cls: ["todo-today-btn", "clickable-icon"],
			parent: actions,
			attr: { type: "button", "aria-label": this.t("today") },
			text: this.t("today"),
		});
		applyObsidianTooltip(todayBtn, this.t("today"));
		todayBtn.addEventListener("click", () => {
			const today = toLocalDateKey();
			this.selectedDay = today;
			this.calendarMonth = parseLocalDateKey(today);
			this.refreshDayView();
		});

		const next = el("button", {
			cls: ["todo-cal-nav", "clickable-icon"],
			parent: actions,
			attr: { type: "button", "aria-label": this.t("nextMonth") },
		});
		setIcon(next, "chevron-right");
		applyObsidianTooltip(next, this.t("nextMonth"));
		next.addEventListener("click", () => {
			this.calendarMonth = new Date(
				this.calendarMonth.getFullYear(),
				this.calendarMonth.getMonth() + 1,
				1,
			);
			this.refreshDayView();
		});

		this.calendarHost = el("div", { cls: "todo-cal", parent: this.dayHost });
		this.dayTitleEl = el("div", {
			cls: "todo-day-label",
			parent: this.dayHost,
		});
		paintAccentTitle(this.dayTitleEl, "", "cyan");
		this.dayListHost = el("div", { cls: "todo-scroll", parent: this.dayHost });
	}

	private setTab(tab: SidebarTab): void {
		if (
			tab === "stats" &&
			!requireTodoPremium(this.app, PREMIUM_FEATURES.STATS_VIEW)
		) {
			return;
		}
		const next = this.sanitizeTab(tab);
		this.tab = next;
		this.plugin.data.lastTab = next;
		void this.plugin.savePluginData();
		this.searchPanel?.dismissSuggest();
		this.syncTabButtons();
		this.refresh();
	}

	/** Search only filters while the panel is open; closed panel = normal view. */
	private getActiveSearchQuery(): string {
		if (!this.searchOpen) return "";
		const raw = this.searchQuery;
		if (hasTodoPremium(this.app, PREMIUM_FEATURES.FIELDED_SEARCH)) {
			return raw;
		}
		const parsed = parseSearchQuery(raw);
		const hadFields = Boolean(
			parsed.due ||
				parsed.scheduled ||
				parsed.hasDue ||
				parsed.tag ||
				parsed.folder ||
				parsed.path ||
				parsed.priority,
		);
		if (hadFields) {
			requireTodoPremium(this.app, PREMIUM_FEATURES.FIELDED_SEARCH);
			return parsed.text;
		}
		return raw;
	}

	private openSearch(): void {
		if (this.drawerOpen) this.closeDrawer();
		this.searchOpen = true;
		this.searchBtnEl?.classList.add("is-active");
		this.searchPanelEl?.classList.add("is-open");
		this.searchPanel?.setOpen(true);
		this.searchPanel?.focus();
	}

	/** Close panel and drop any leftover query so tabs are never stuck in filter mode. */
	private closeSearch(): void {
		this.searchOpen = false;
		this.searchQuery = "";
		this.searchBtnEl?.classList.remove("is-active");
		this.searchPanelEl?.classList.remove("is-open");
		this.searchPanel?.setOpen(false);
		this.searchPanel?.clear();
		this.refresh();
	}

	private openDrawer(): void {
		if (!this.isTaskDetailDrawerEnabled()) return;
		if (this.searchOpen) this.closeSearch();
		this.sideDrawer?.setOpen(true);
		this.paintTaskDetailDrawer();
	}

	private closeDrawer(): void {
		this.sideDrawer?.setOpen(false);
	}

	/** Prefer the selected task row; fall back to drawer / search when closing. */
	private getDrawerRestoreFocusEl(): HTMLElement | null {
		const id = getSelectedTaskId();
		if (id && this.rootEl) {
			const main = this.rootEl.querySelector(
				`.todo-task[data-id="${CSS.escape(id)}"] .todo-task__main`,
			);
			if (main instanceof HTMLElement) return main;
		}
		return this.searchBtnEl;
	}

	private openDrawerForTask(task: ParsedTask): void {
		this.activateSession();
		setSelectedTaskId(task.id);
		this.syncSelectedTaskHighlight(task.id);
		if (this.isTaskDetailDrawerEnabled()) this.openDrawer();
	}

	private syncSelectedTaskHighlight(taskId: string | null): void {
		this.rootEl?.querySelectorAll(".todo-task[data-id]").forEach((row) => {
			row.classList.toggle("is-selected", row.getAttribute("data-id") === taskId);
		});
	}

	private resolveSelectedTask(): ParsedTask | null {
		this.activateSession();
		const id = getSelectedTaskId();
		if (!id) return null;
		return this.plugin.taskIndex.getById(id) ?? null;
	}

	private paintTaskDetailDrawer(): void {
		const body = this.sideDrawer?.body;
		if (!body) return;
		const task = this.resolveSelectedTask();
		renderTaskDetailDrawer(body, task, this.taskDetailLabels(), {
			allowDueTime: hasTodoPremium(this.app, PREMIUM_FEATURES.DUE_TIME),
			onPremiumRequired: (featureId) => {
				requireTodoPremium(this.app, featureId);
			},
			onSetTitle: (target, title) => {
				void this.applyTaskTitle(target, title);
			},
			onSetDue: (target, due, dueTime, recurrenceRule) => {
				this.rowHandlers().onSetDue?.(target, due, dueTime, recurrenceRule);
			},
			onSetPriority: (target, priority) => {
				void this.applyTaskPriority(target, priority);
			},
			onOpenNote: (target) => {
				void openTaskAtLine(this.app, target);
			},
			onDelete: (target) => {
				void this.deleteTaskFromNote(target);
			},
		});
	}

	private taskDetailLabels() {
		return {
			empty: this.t("sideDrawerEmpty"),
			sectionTitle: this.t("sideDrawerSectionTitle"),
			sectionSchedule: this.t("sideDrawerSectionSchedule"),
			sectionPriority: this.t("sideDrawerSectionPriority"),
			sectionTags: this.t("sideDrawerSectionTags"),
			sectionSource: this.t("sideDrawerSectionSource"),
			sectionDanger: this.t("sideDrawerSectionDanger"),
			dueLabel: this.t("sideDrawerDue"),
			dueEmpty: this.t("sideDrawerDueEmpty"),
			timeLabel: this.t("sideDrawerTime"),
			timeAllDay: this.t("sideDrawerTimeAllDay"),
			recurrenceLabel: this.t("sideDrawerRecurrence"),
			sourceLine: (line: number) => this.t("sideDrawerSourceLine", { line }),
			sourceHint: this.t("sideDrawerSourceHint"),
			deleteTask: this.t("menuTaskDelete"),
			priorityNone: this.t("menuTaskPriorityNone"),
			priorityHighest: this.t("menuTaskPriorityHighest"),
			priorityHigh: this.t("menuTaskPriorityHigh"),
			priorityMedium: this.t("menuTaskPriorityMedium"),
			priorityLow: this.t("menuTaskPriorityLow"),
			priorityLowest: this.t("menuTaskPriorityLowest"),
			noTags: this.t("sideDrawerNoTags"),
			duePicker: this.duePickerLabels(),
			formatRecurrence: (rule: string | null) => this.formatRecurrence(rule),
		};
	}

	private isStatsTabEnabled(): boolean {
		return this.plugin.data.settings.showStatsTab !== false;
	}

	private isListTabEnabled(): boolean {
		return this.plugin.data.settings.showListTab !== false;
	}

	private syncOptionalTab(tab: "stats" | "list", visible: boolean): void {
		const btn = this.tabButtons.get(tab);
		if (!btn) return;
		btn.hidden = !visible;
		btn.classList.toggle("is-tab-hidden", !visible);
		btn.toggleAttribute("aria-hidden", !visible);
		if (visible) btn.removeAttribute("tabindex");
		else btn.tabIndex = -1;
		if (!visible) {
			btn.classList.remove("is-active");
			btn.setAttribute("aria-pressed", "false");
		}
	}

	private syncTabButtons(): void {
		const statsVisible = this.isStatsTabEnabled();
		const listVisible = this.isListTabEnabled();
		this.syncOptionalTab("stats", statsVisible);
		this.syncOptionalTab("list", listVisible);

		for (const [tab, btn] of this.tabButtons) {
			if (tab === "stats" && !statsVisible) continue;
			if (tab === "list" && !listVisible) continue;
			const on = tab === this.tab;
			btn.classList.toggle("is-active", on);
			btn.setAttribute("aria-pressed", String(on));
		}
		this.myDayHost?.classList.toggle("is-active", this.tab === "myday");
		this.suggestHost?.classList.toggle("is-active", this.tab === "suggest");
		this.dayHost?.classList.toggle("is-active", this.tab === "day");
		this.listHost?.classList.toggle("is-active", this.tab === "list" && listVisible);
		this.statsHost?.classList.toggle("is-active", this.tab === "stats" && statsVisible);
	}

	private showToolsMenu(event: MouseEvent, anchor: HTMLElement): void {
		const menu = new Menu();
		preferDomMenu(menu);
		attachMenuApp(menu, this.app);

		addMenuSubmenuGroup(menu, { title: this.t("menuDayWorkspace"), icon: "calendar" }, (sub) => {
			const density = this.plugin.data.settings.calendarDensity;
			const densities: Array<{ id: CalendarDensity; titleKey: MessageKey }> = [
				{ id: "full", titleKey: "calendarFull" },
				{ id: "two", titleKey: "calendarTwo" },
				{ id: "one", titleKey: "calendarOne" },
			];
			for (const item of densities) {
				sub.addItem((menuItem) => {
					const locked =
						item.id !== "full" &&
						!hasTodoPremium(this.app, PREMIUM_FEATURES.CALENDAR_ADVANCED);
					menuItem
						.setTitle(
							locked
								? `${this.t(item.titleKey)} (${this.t("premiumLockedHint")})`
								: this.t(item.titleKey),
						)
						.setChecked(density === item.id)
						.onClick(() => {
							if (
								item.id !== "full" &&
								!requireTodoPremium(
									this.app,
									PREMIUM_FEATURES.CALENDAR_ADVANCED,
								)
							) {
								return;
							}
							this.plugin.data.settings.calendarDensity = item.id;
							void this.plugin.savePluginData();
							this.refreshDayView();
						});
				});
			}
			sub.addSeparator();
			sub.addItem((menuItem) => {
				menuItem
					.setTitle(this.t("groupByDocument"))
					.setChecked(this.plugin.data.settings.groupByDocument)
					.onClick(() => {
						this.plugin.data.settings.groupByDocument =
							!this.plugin.data.settings.groupByDocument;
						void this.plugin.savePluginData();
						this.refresh();
					});
			});
		});

		addMenuSubmenuGroup(menu, { title: this.t("menuTaskList"), icon: "list" }, (sub) => {
			const listGroup = this.plugin.data.settings.listGroupMode;
			const listGroupItems: Array<{ id: typeof listGroup; titleKey: MessageKey }> = [
				{ id: "flat", titleKey: "menuListGroupFlat" },
				{ id: "document", titleKey: "menuListGroupDocument" },
				{ id: "tag", titleKey: "menuListGroupTag" },
			];
			for (const item of listGroupItems) {
				sub.addItem((menuItem) => {
					const locked =
						item.id === "tag" &&
						!hasTodoPremium(this.app, PREMIUM_FEATURES.GROUP_BY_TAG);
					menuItem
						.setTitle(
							locked
								? `${this.t(item.titleKey)} (${this.t("premiumLockedHint")})`
								: this.t(item.titleKey),
						)
						.setChecked(listGroup === item.id)
						.onClick(() => {
							if (
								item.id === "tag" &&
								!requireTodoPremium(this.app, PREMIUM_FEATURES.GROUP_BY_TAG)
							) {
								return;
							}
							this.plugin.data.settings.listGroupMode = item.id;
							void this.plugin.savePluginData();
							this.refresh();
						});
				});
			}
			sub.addSeparator();
			sub.addItem((menuItem) => {
				menuItem
					.setTitle(this.t("menuListSortByPriority"))
					.setChecked(this.plugin.data.settings.listSortByPriority)
					.onClick(() => {
						this.plugin.data.settings.listSortByPriority =
							!this.plugin.data.settings.listSortByPriority;
						void this.plugin.savePluginData();
						this.refresh();
					});
			});
			sub.addItem((menuItem) => {
				menuItem
					.setTitle(this.t("settingsHideCompleted"))
					.setChecked(this.plugin.data.settings.listHideCompleted)
					.onClick(() => {
						this.plugin.data.settings.listHideCompleted =
							!this.plugin.data.settings.listHideCompleted;
						void this.plugin.savePluginData();
						this.refresh();
					});
			});
		});

		addMenuSubmenuGroup(menu, { title: this.t("menuTabs"), icon: "layout-list" }, (sub) => {
			sub.addItem((menuItem) => {
				menuItem
					.setTitle(this.t("showListTab"))
					.setChecked(this.isListTabEnabled())
					.onClick(() => {
						const next = !this.isListTabEnabled();
						this.plugin.data.settings.showListTab = next;
						void this.plugin.savePluginData();
						if (!next && this.tab === "list") this.setTab("suggest");
						else {
							this.syncTabButtons();
							this.refresh();
						}
					});
			});
			sub.addItem((menuItem) => {
				menuItem
					.setTitle(this.t("showStatsTab"))
					.setChecked(this.isStatsTabEnabled())
					.onClick(() => {
						const next = !this.isStatsTabEnabled();
						this.plugin.data.settings.showStatsTab = next;
						void this.plugin.savePluginData();
						if (!next && this.tab === "stats") this.setTab("suggest");
						else {
							this.syncTabButtons();
							this.refresh();
						}
					});
			});
		});

		addMenuSubmenuGroup(menu, { title: this.t("menuViewLocation"), icon: "panel-right" }, (sub) => {
			sub.addItem((menuItem) => {
				menuItem
					.setTitle(this.t("moveToContentArea"))
					.setIcon("layout")
					.setChecked(isInCenter(this.leaf))
					.onClick(() => {
						void moveViewToLocation(this, "center");
					});
			});
			sub.addItem((menuItem) => {
				menuItem
					.setTitle(this.t("moveToSidebar"))
					.setIcon("panel-right")
					.setChecked(isInSidebar(this.leaf))
					.onClick(() => {
						/* 已在左/右侧栏则保持；默认落到右侧（含移动端侧栏抽屉） */
						if (isInSidebar(this.leaf)) return;
						void moveViewToLocation(this, "right");
					});
			});
		});

		menu.showAtMouseEvent(event);
		anchor.classList.add("is-active");
		window.setTimeout(() => anchor.classList.remove("is-active"), 200);
	}

	refresh(): void {
		if (this.motionLock > 0) return;
		this.activateSession();
		const existingIds = new Set(this.plugin.taskIndex.getAll().map((t) => t.id));
		if (this.plugin.myDay.pruneMissing(existingIds)) {
			void this.plugin.savePluginData();
		}
		const safe = this.sanitizeTab(this.tab);
		if (safe !== this.tab) {
			this.setTab(safe);
			return;
		}
		this.syncTabButtons();
		this.syncMotionAttr();
		if (this.tab === "myday") this.refreshMyDay();
		else if (this.tab === "suggest") this.refreshSuggest();
		else if (this.tab === "list") this.refreshList();
		else if (this.tab === "stats") this.refreshStats();
		else this.refreshDayView();
		if (this.drawerOpen) {
			const active = document.activeElement;
			const editingTitle =
				active instanceof HTMLTextAreaElement &&
				active.classList.contains("todo-task-detail__title");
			if (!editingTitle) this.paintTaskDetailDrawer();
			this.syncSelectedTaskHighlight(getSelectedTaskId());
		}
	}

	/** Full rebuild that restores the scrollable pane position (due edits, etc.). */
	private refreshPreservingScroll(): void {
		const scroller = this.getScrollHost();
		const top = scroller?.scrollTop ?? 0;
		this.refresh();
		if (!scroller) return;
		window.requestAnimationFrame(() => {
			scroller.scrollTop = top;
			window.requestAnimationFrame(() => {
				scroller.scrollTop = top;
			});
		});
	}

	private getScrollHost(): HTMLElement | null {
		const content = this.containerEl.children[1];
		if (content?.instanceOf(HTMLElement)) return content;
		return this.rootEl;
	}

	private syncMotionAttr(): void {
		const allowed = hasTodoPremium(this.app, PREMIUM_FEATURES.TASK_MOTION);
		const on =
			allowed && this.plugin.data.settings.enableTaskMotion !== false;
		this.rootEl?.setAttribute("data-motion", on ? "on" : "off");
	}

	/**
	 * UI / keyboard toggle — motion + vault write + local DOM patch only.
	 * Never full-refreshes the list (that resets scroll to top).
	 */
	private toggleTaskComplete(task: ParsedTask, completed: boolean): void {
		if (this.motionLock > 0) return;
		this.activateSession();
		void (async () => {
			const settings = this.plugin.data.settings;
			const host = this.rootEl;
			const row = host ? findTaskRowById(host, task.id) : null;
			const linkOptions = {
				linkParentChild: settings.parentChildCheckLink,
				fileTasks: this.plugin.taskIndex.getByPath(task.path),
			};
			/* Fail closed before sound/motion when 🔁 cannot advance. */
			if (
				!canCompleteWithRecurrenceSpawns(task, completed, linkOptions)
			) {
				return;
			}
			this.motionLock += 1;
			try {
				if (completed) {
					/* Enable gate is owned by the sound player (settings bind in onload). */
					playTaskCompleteSound();
				}
				if (row) {
					const motionOk = hasTodoPremium(
						this.app,
						PREMIUM_FEATURES.TASK_MOTION,
					);
					await playTaskCheckMotion(row, task.id, completed, {
						enabled: motionOk && settings.enableTaskMotion !== false,
						autoCollapseOnComplete:
							motionOk && settings.autoCollapseOnParentComplete === true,
					});
				}
				this.plugin.markLocalWrite(task.path);
				const result = await setTaskCompleted(
					this.app,
					task,
					completed,
					linkOptions,
				);
				this.activateSession();
				if (!result.ok) {
					this.plugin.unmarkLocalWrite(task.path);
					/* Revert optimistic UI if vault write fails after preflight. */
					this.invalidateListPaintFingerprints();
					this.refresh();
					return;
				}

				const pinMigrations = completed
					? result.spawnedInserts.filter((item) =>
							this.plugin.myDay.has(item.sourceId),
						)
					: [];
				if (completed) {
					this.plugin.myDay.remove(task.id);
					for (const item of result.spawnedInserts) {
						this.plugin.myDay.remove(item.sourceId);
					}
				}

				const file = this.app.vault.getAbstractFileByPath(task.path);
				if (file instanceof TFile) {
					const remaps = await this.plugin.taskIndex.refreshFile(file, {
						emit: false,
					});
					this.plugin.commitTaskIdRemaps(remaps);
				}

				if (pinMigrations.length) {
					const fileTasks = this.plugin.taskIndex.getByPath(task.path);
					for (const item of pinMigrations) {
						const nextTask = fileTasks.find(
							(row) => !row.completed && row.line === item.line,
						);
						if (nextTask) this.plugin.myDay.add(nextTask.id);
					}
				}
				await this.plugin.savePluginData();
				this.activateSession();

				/* Next 🔁 row changes line layout — rebuild instead of check-only patch. */
				if (result.spawnedNext) {
					this.invalidateListPaintFingerprints();
					this.refresh();
					return;
				}

				if (host) {
					const byId = this.plugin.taskIndex.getByIdMap();
					patchCheckStatesForPath(
						host,
						task.path,
						byId,
						settings.parentChildCheckLink,
					);
					const shouldHideCompleted =
						completed &&
						(this.tab === "myday" ||
							this.tab === "suggest" ||
							(this.tab === "list" && settings.listHideCompleted));
					if (shouldHideCompleted) {
						const toRemove: HTMLElement[] = [];
						host.querySelectorAll(".todo-task[data-id]").forEach((el) => {
							if (!el.instanceOf(HTMLElement)) return;
							const id = el.getAttribute("data-id");
							const t = id ? byId.get(id) : undefined;
							if (t && t.path === task.path && t.completed) toRemove.push(el);
						});
						for (const el of toRemove) removeTaskRowLocally(el);
					}
				}
			} finally {
				this.motionLock = Math.max(0, this.motionLock - 1);
			}
		})();
	}

	private rowHandlers() {
		return {
			getTaskById: (id: string) => this.plugin.taskIndex.getById(id),
			allowAttachmentPreview: hasTodoPremium(
				this.app,
				PREMIUM_FEATURES.ATTACHMENT_PREVIEW,
			),
			allowIssueMarks: hasTodoPremium(this.app, PREMIUM_FEATURES.ISSUE_MARKS),
			allowDueTime: hasTodoPremium(this.app, PREMIUM_FEATURES.DUE_TIME),
			onPremiumRequired: (featureId: string) => {
				requireTodoPremium(this.app, featureId);
			},
			onToggleComplete: (task: ParsedTask, completed: boolean) => {
				this.toggleTaskComplete(task, completed);
			},
			onAddToMyDay: (task: ParsedTask) => {
				if (this.plugin.myDay.add(task.id)) {
					void this.plugin.savePluginData();
				}
				window.setTimeout(() => this.refresh(), 220);
			},
			onRemoveFromMyDay: (task: ParsedTask) => {
				/*
				 * Always dismiss: drops pins, hides due-today auto-merge, and hides
				 * children that only appear via a parent's My Day expansion.
				 */
				this.plugin.myDay.dismiss(task.id);
				void this.plugin.savePluginData();
				this.refresh();
			},
			onAddSubtask: (task: ParsedTask) => {
				this.openChildDraft(task);
			},
			onSetDue: (
				task: ParsedTask,
				due: string | null,
				dueTime: string | null,
				recurrenceRule: string | null,
			) => {
				void (async () => {
					let nextDueTime = dueTime;
					if (
						nextDueTime &&
						!hasTodoPremium(this.app, PREMIUM_FEATURES.DUE_TIME)
					) {
						if (!requireTodoPremium(this.app, PREMIUM_FEATURES.DUE_TIME)) {
							nextDueTime = null;
						}
					}
					this.activateSession();
					this.plugin.markLocalWrite(task.path);
					const ok = await setTaskDue(
						this.app,
						task,
						due,
						nextDueTime,
						recurrenceRule,
					);
					this.activateSession();
					if (!ok) {
						this.plugin.unmarkLocalWrite(task.path);
						return;
					}
					const file = this.app.vault.getAbstractFileByPath(task.path);
					let remaps = new Map<string, string>();
					if (file instanceof TFile) {
						/* Same pattern as check: silent index sync, no list rebuild. */
						remaps = await this.plugin.taskIndex.refreshFile(file, {
							emit: false,
						});
						this.activateSession();
						/* Remap My Day / session before pruneMissing on refresh. */
						this.plugin.commitTaskIdRemaps(remaps);
					}
					/* Due changes rewrite task id fingerprint — keep the row keyed. */
					const host = this.rootEl;
					const newId = remaps.get(task.id);
					const updated = newId
						? this.plugin.taskIndex.getById(newId)
						: this.plugin.taskIndex
								.getByPath(task.path)
								.find((t) => t.line === task.line);
					if (host && updated) {
						const row =
							findTaskRowById(host, task.id) ??
							findTaskRowById(host, updated.id) ??
							findTaskRowByRemapIds(host, remaps);
						row?.setAttribute("data-id", updated.id);
					}
					const liveId = updated?.id ?? remaps.get(task.id) ?? task.id;
					this.activateSession();
					setSelectedTaskId(liveId);
					/* Due edits should undo same-day My Day dismiss so today-due resurfaces. */
					if (this.plugin.myDay.clearDismiss(liveId)) {
						void this.plugin.savePluginData();
					}
					if (isDateTimePanelOpen()) {
						this.duePanelDirty = true;
						if (this.drawerOpen) this.paintTaskDetailDrawer();
						return;
					}
					this.refreshPreservingScroll();
				})();
			},
			onSelect: (task: ParsedTask) => {
				this.openDrawerForTask(task);
			},
			onOpen: this.isTaskDetailDrawerEnabled()
				? undefined
				: (task: ParsedTask) => {
						void openTaskAtLine(this.app, task);
					},
			onSetPriority: (task: ParsedTask, priority: TaskPriority) => {
				void this.applyTaskPriority(task, priority);
			},
			onDelete: (task: ParsedTask) => {
				void this.deleteTaskFromNote(task);
			},
			isInMyDay: (task: ParsedTask) => this.isTaskInMyDay(task),
			priorityDisplayMode: this.plugin.data.settings.priorityDisplayMode,
			contextMenuApp: this.app,
			contextMenuLabels: {
				priority: this.t("menuTaskPriority"),
				priorityNone: this.t("menuTaskPriorityNone"),
				priorityHighest: this.t("menuTaskPriorityHighest"),
				priorityHigh: this.t("menuTaskPriorityHigh"),
				priorityMedium: this.t("menuTaskPriorityMedium"),
				priorityLow: this.t("menuTaskPriorityLow"),
				priorityLowest: this.t("menuTaskPriorityLowest"),
				setDue: this.t("menuTaskSetDue"),
				addToMyDay: this.t("addToMyDay"),
				removeFromMyDay: this.t("removeFromMyDay"),
				deleteTask: this.t("menuTaskDelete"),
			},
			onNestCollapse: () => {
				/* Used by draft/group entry points to re-render; twist collapse is local. */
				this.refresh();
			},
			resolveImageUrl: createImageUrlResolver(this.app),
		};
	}

	private resolveMyDayMembers(): ParsedTask[] {
		const today = this.plugin.myDay.getDate();
		return resolveMyDayTasks(
			this.plugin.taskIndex.getAll(),
			today,
			this.plugin.myDay.getIds(),
			this.plugin.myDay.getDismissedIds(),
		);
	}

	/** Membership anchors plus incomplete descendants shown under pinned/due parents. */
	private resolveMyDayVisible(): ParsedTask[] {
		return expandMyDayVisibleTasks(
			this.resolveMyDayMembers(),
			this.plugin.taskIndex.getAll(),
			this.plugin.myDay.getDismissedIds(),
		);
	}

	private isTaskInMyDay(task: ParsedTask): boolean {
		return this.resolveMyDayVisible().some((item) => item.id === task.id);
	}

	private async applyTaskPriority(
		task: ParsedTask,
		priority: TaskPriority,
	): Promise<void> {
		this.activateSession();
		this.plugin.markLocalWrite(task.path);
		const ok = await setTaskPriority(this.app, task, priority);
		this.activateSession();
		if (!ok) {
			this.plugin.unmarkLocalWrite(task.path);
			return;
		}
		const file = this.app.vault.getAbstractFileByPath(task.path);
		let remaps = new Map<string, string>();
		if (file instanceof TFile) {
			remaps = await this.plugin.taskIndex.refreshFile(file, { emit: false });
			this.activateSession();
			this.plugin.commitTaskIdRemaps(remaps);
		}
		const host = this.rootEl;
		const newId = remaps.get(task.id);
		const updated = newId
			? this.plugin.taskIndex.getById(newId)
			: this.plugin.taskIndex.getByPath(task.path).find((t) => t.line === task.line);
		if (host && updated) {
			const row =
				findTaskRowById(host, task.id) ??
				findTaskRowById(host, updated.id) ??
				findTaskRowByRemapIds(host, remaps);
			row?.setAttribute("data-id", updated.id);
		}
		if (updated) {
			this.activateSession();
			setSelectedTaskId(updated.id);
		}
		this.refreshPreservingScroll();
	}

	private async applyTaskTitle(task: ParsedTask, title: string): Promise<void> {
		this.activateSession();
		this.plugin.markLocalWrite(task.path);
		const ok = await setTaskTitle(this.app, task, title);
		this.activateSession();
		if (!ok) {
			this.plugin.unmarkLocalWrite(task.path);
			return;
		}
		const file = this.app.vault.getAbstractFileByPath(task.path);
		let remaps = new Map<string, string>();
		if (file instanceof TFile) {
			remaps = await this.plugin.taskIndex.refreshFile(file, { emit: false });
			this.activateSession();
			this.plugin.commitTaskIdRemaps(remaps);
		}
		const host = this.rootEl;
		const newId = remaps.get(task.id);
		const updated = newId
			? this.plugin.taskIndex.getById(newId)
			: this.plugin.taskIndex.getByPath(task.path).find((t) => t.line === task.line);
		if (host && updated) {
			const row =
				findTaskRowById(host, task.id) ??
				findTaskRowById(host, updated.id) ??
				findTaskRowByRemapIds(host, remaps);
			row?.setAttribute("data-id", updated.id);
		}
		if (updated) {
			this.activateSession();
			setSelectedTaskId(updated.id);
		}
		this.refreshPreservingScroll();
	}

	private async deleteTaskFromNote(task: ParsedTask): Promise<void> {
		if (this.plugin.data.settings.confirmDeleteTask !== false) {
			const ok = await confirmDeleteTask(this.app, {
				title: this.t("confirmDeleteTaskTitle"),
				body: this.t("confirmDeleteTaskBody"),
				confirm: this.t("confirmDeleteTaskConfirm"),
				cancel: this.t("confirmDeleteTaskCancel"),
			});
			if (!ok) return;
		}
		this.activateSession();
		const fileTasks = this.plugin.taskIndex.getByPath(task.path);
		this.plugin.markLocalWrite(task.path);
		const deletedIds = await deleteTask(this.app, task, fileTasks);
		this.activateSession();
		if (!deletedIds) {
			this.plugin.unmarkLocalWrite(task.path);
			return;
		}
		let myDayChanged = false;
		for (const id of deletedIds) {
			if (this.plugin.myDay.remove(id)) myDayChanged = true;
			if (this.plugin.myDay.clearDismiss(id)) myDayChanged = true;
		}
		const file = this.app.vault.getAbstractFileByPath(task.path);
		if (file instanceof TFile) {
			await this.plugin.taskIndex.refreshFile(file, { emit: false });
			this.activateSession();
			if (
				this.plugin.myDay.pruneMissing(
					new Set(this.plugin.taskIndex.getAll().map((t) => t.id)),
				)
			) {
				myDayChanged = true;
			}
		}
		if (myDayChanged) void this.plugin.savePluginData();
		this.activateSession();
		if (deletedIds.includes(getSelectedTaskId() ?? "")) {
			setSelectedTaskId(null);
		}
		this.refreshPreservingScroll();
	}

	private updateSearchMatch(matched: number, total: number): void {
		this.searchPanel?.setMatchCount(matched, total, this.getActiveSearchQuery());
	}

	private refreshMyDay(): void {
		void this.refreshMyDayAsync();
	}

	private buildMyDayPaintFingerprint(input: {
		dateKey: string;
		query: string;
		tasks: readonly ParsedTask[];
		weaveDecks: readonly WeaveMyDayDeckNode[];
		weaveBooks: readonly WeaveReaderMyDayPinnedBook[];
		empty: boolean;
	}): string {
		const taskPart = input.tasks
			.map(
				(task) =>
					`${task.id}:${task.completed ? 1 : 0}:${task.priority ?? ""}:${task.title}:${task.due ?? ""}:${task.dueTime ?? ""}:${task.recurrenceRule ?? ""}`,
			)
			.join("|");
		const deckPart = input.weaveDecks
			.map((deck) => `${deck.id}:${deck.name}:${deck.dueCount ?? 0}:${deck.newCount ?? 0}`)
			.join("|");
		const bookPart = input.weaveBooks
			.map(
				(book) =>
					`${book.bookId}:${book.progressPercent}:${book.coverDataUrl ?? ""}:${book.lastReadLabel ?? ""}:${book.title}`,
			)
			.join("|");
		const settings = this.plugin.data.settings;
		return [
			input.empty ? "empty" : "content",
			input.dateKey,
			input.query,
			settings.listSortByPriority ? "prio1" : "prio0",
			`pd:${settings.priorityDisplayMode}`,
			settings.parentChildCheckLink ? "pcl1" : "pcl0",
			settings.showNestGuideLines ? "guide1" : "guide0",
			taskPart,
			deckPart,
			bookPart,
		].join("\n");
	}

	private async refreshMyDayAsync(): Promise<void> {
		if (!this.myDayHost) return;
		const host = this.myDayHost;
		const generation = ++this.myDayRefreshGeneration;
		const today = this.plugin.myDay.getDate();
		const dismissed = this.plugin.myDay.getDismissedIds();
		const members = resolveMyDayTasks(
			this.plugin.taskIndex.getAll(),
			today,
			this.plugin.myDay.getIds(),
			dismissed,
		);
		const base = expandMyDayVisibleTasks(
			members,
			this.plugin.taskIndex.getAll(),
			dismissed,
		);
		const query = this.getActiveSearchQuery();
		const searching = query.trim().length > 0;
		const tasks = filterTasksBySearch(base, query);

		const weaveIntegrationsOk = hasTodoPremium(
			this.app,
			PREMIUM_FEATURES.WEAVE_MY_DAY_INTEGRATIONS,
		);

		let weaveDecks: WeaveMyDayDeckNode[] = [];
		let weaveBooks: WeaveReaderMyDayPinnedBook[] = [];
		if (weaveIntegrationsOk) {
			try {
				weaveDecks = await fetchWeaveMyDayStudyDecks(this.app);
			} catch {
				weaveDecks = [];
			}
			if (generation !== this.myDayRefreshGeneration || this.myDayHost !== host) return;
			try {
				weaveBooks = await fetchWeaveReaderMyDayPinnedBooks(this.app);
			} catch {
				weaveBooks = [];
			}
			if (generation !== this.myDayRefreshGeneration || this.myDayHost !== host) return;
			if (searching) {
				const q = query.trim().toLowerCase();
				weaveDecks = weaveDecks.filter((deck) =>
					deck.name.toLowerCase().includes(q),
				);
				weaveBooks = weaveBooks.filter((book) => {
					const title = book.title.toLowerCase();
					const author = book.author.toLowerCase();
					return title.includes(q) || author.includes(q);
				});
			}
		}

		if (generation !== this.myDayRefreshGeneration || this.myDayHost !== host) return;

		const weaveCount = weaveDecks.length + weaveBooks.length;
		this.updateSearchMatch(tasks.length + weaveCount, base.length + weaveCount);

		const dateKey = today;
		const isEmpty = !base.length && !weaveDecks.length && !weaveBooks.length && !searching;
		const fingerprint = this.buildMyDayPaintFingerprint({
			dateKey,
			query,
			tasks,
			weaveDecks,
			weaveBooks,
			empty: isEmpty,
		});
		if (
			fingerprint === this.myDayPaintFingerprint
			&& host.childElementCount > 0
			&& host.classList.contains("is-empty") === isEmpty
		) {
			return;
		}

		/* No open tasks / study decks / books and not searching → real empty state. */
		if (isEmpty) {
			host.classList.add("is-empty");
			renderMyDayEmpty(
				host,
				formatDayHeading(dateKey),
				{
					headTitle: this.t("tabMyDay"),
					title: this.t("myDayEmptyTitle"),
					desc: this.t("myDayEmptyDesc"),
					action: this.t("myDayEmptyAction"),
				},
				{ onAddTasks: () => this.setTab("suggest") },
			);
			this.myDayPaintFingerprint = fingerprint;
			return;
		}

		host.classList.remove("is-empty");
		clearChildren(host);
		this.myDayPaintFingerprint = fingerprint;
		const head = el("div", { cls: "todo-myday-head", parent: host });
		createAccentTitle(head, "todo-myday-head__title", this.t("tabMyDay"), "orange");
		el("div", {
			cls: "todo-myday-head__sub",
			text: formatDayHeading(this.plugin.myDay.getDate()),
			parent: head,
		});

		const scroll = el("div", { cls: "todo-scroll", parent: host });
		const hasWeave = weaveDecks.length > 0;
		const hasBooks = weaveBooks.length > 0;
		const hasTasks = tasks.length > 0;

		if (!hasWeave && !hasTasks && !hasBooks) {
			/* Reachable only while searching — non-search empty already returned above. */
			el("div", { cls: "todo-empty", text: this.t("noMatch"), parent: scroll });
			return;
		}

		if (hasWeave) {
			renderWeaveMyDaySection(
				scroll,
				weaveDecks,
				{
					openStudy: this.t("myDayOpenStudy"),
					deckMenu: this.t("myDayDeckMenu"),
				},
				{
					onOpenStudy: (deckId) => {
						void openWeaveDeckStudy(this.app, deckId);
					},
					onOpenMenu: (deckId, event) => {
						void showWeaveDeckContextMenu(this.app, deckId, event);
					},
				},
			);
		}

		if (hasTasks) {
			const taskParent =
				hasWeave || hasBooks
					? (() => {
							const section = el("section", { cls: "todo-section", parent: scroll });
							const sectionHead = el("div", { cls: "todo-section__head", parent: section });
							createAccentTitle(
								sectionHead,
								"todo-section__title",
								this.t("myDayTasksSection"),
								"blue",
							);
							return section;
						})()
					: scroll;
			const handlers = this.rowHandlers();
			const labels = this.rowLabels();
			const settings = this.plugin.data.settings;
			renderTaskForest({
				parent: taskParent,
				tasks,
				indexById: new Map(tasks.map((task) => [task.id, task])),
				mode: "myday",
				handlers,
				labels,
				linkParentChild: settings.parentChildCheckLink,
				showNestGuideLines: settings.showNestGuideLines,
				sortByPriority: settings.listSortByPriority,
			});
			this.bindKeysToHost(taskParent);
		}

		if (hasBooks) {
			renderWeaveReaderMyDaySection(
				scroll,
				this.app,
				weaveBooks,
				{
					sectionTitle: this.t("myDayBooksSection"),
					continueReading: this.t("myDayContinueReading"),
					translator: this.t("myDayBookTranslator"),
				},
				{
					onContinueReading: (bookId) => {
						void openWeaveReaderMyDayBook(this.app, bookId);
					},
				},
			);
		}
	}

	private refreshSuggest(): void {
		if (!this.suggestHost) return;
		const today = toLocalDateKey();
		const myDayVisible = expandMyDayVisibleTasks(
			resolveMyDayTasks(
				this.plugin.taskIndex.getAll(),
				today,
				this.plugin.myDay.getIds(),
				this.plugin.myDay.getDismissedIds(),
			),
			this.plugin.taskIndex.getAll(),
			this.plugin.myDay.getDismissedIds(),
		);
		const exclude = new Set(myDayVisible.map((task) => task.id));
		const buckets = getSuggestionBuckets(this.plugin.taskIndex.getAll(), today, exclude);
		const pool = [...buckets.overdue, ...buckets.dueToday, ...buckets.soon];
		const query = this.getActiveSearchQuery();
		const overdue = filterTasksBySearch(buckets.overdue, query);
		const dueToday = filterTasksBySearch(buckets.dueToday, query);
		const soon = filterTasksBySearch(buckets.soon, query);
		this.updateSearchMatch(overdue.length + dueToday.length + soon.length, pool.length);

		const overduePremium = hasTodoPremium(this.app, PREMIUM_FEATURES.OVERDUE_BUCKETS);
		const overdueSections = overduePremium
			? groupOverdueTasks(overdue, today).map((section) => {
					const key = OVERDUE_TITLE_KEYS[section.id];
					return {
						title: key ? this.t(key) : section.title,
						tasks: section.tasks,
					};
				})
			: overdue.length
				? [{ title: this.t("statsOverdue"), tasks: overdue }]
				: [];
		const fingerprint = [
			"suggest",
			query,
			this.plugin.data.settings.priorityDisplayMode,
			this.draftPaintKey(),
			overduePremium ? "ob1" : "ob0",
			...overdueSections.map(
				(section) =>
					`S:${section.title}|${section.tasks.map((t) => this.taskPaintKey(t)).join(";")}`,
			),
			`T:${dueToday.map((t) => this.taskPaintKey(t)).join(";")}`,
			`N:${soon.map((t) => this.taskPaintKey(t)).join(";")}`,
		].join("\n");
		if (
			fingerprint === this.suggestPaintFingerprint
			&& this.suggestHost.childElementCount > 0
		) {
			return;
		}

		clearChildren(this.suggestHost);
		this.suggestPaintFingerprint = fingerprint;
		const scroll = el("div", { cls: "todo-scroll", parent: this.suggestHost });
		const handlers = this.rowHandlers();
		const labels = this.rowLabels();

		const renderSection = (
			title: string,
			list: ParsedTask[],
			accent: "red" | "orange" | "yellow",
		) => {
			if (!list.length) return;
			const section = el("section", { cls: "todo-section", parent: scroll });
			const head = el("div", { cls: "todo-section__head", parent: section });
			createAccentTitle(head, "todo-section__title", title, accent);
			for (const task of list) renderTaskRow(section, task, "suggest", handlers, labels);
		};

		for (const section of overdueSections) {
			renderSection(section.title, section.tasks, "red");
		}
		renderSection(this.t("dueToday"), dueToday, "orange");
		renderSection(this.t("dueSoon"), soon, "yellow");

		if (!overdue.length && !dueToday.length && !soon.length) {
			el("div", {
				cls: "todo-empty",
				text: query.trim() ? this.t("noMatch") : this.t("suggestEmpty"),
				parent: scroll,
			});
		}
	}

	private refreshList(): void {
		if (!this.listHost) return;
		const all = this.plugin.taskIndex.getAll();
		const query = this.getActiveSearchQuery();
		const tasks = filterTasksBySearch(all, query);
		this.updateSearchMatch(tasks.length, all.length);
		const settings = this.plugin.data.settings;
		const groupMode =
			settings.listGroupMode === "tag" &&
			!hasTodoPremium(this.app, PREMIUM_FEATURES.GROUP_BY_TAG)
				? "document"
				: settings.listGroupMode;
		const fingerprint = [
			"list",
			query,
			groupMode,
			settings.listHideCompleted ? 1 : 0,
			settings.listSortByPriority ? 1 : 0,
			settings.priorityDisplayMode,
			settings.parentChildCheckLink ? 1 : 0,
			settings.showNestGuideLines ? 1 : 0,
			this.draftPaintKey(),
			tasks.map((t) => this.taskPaintKey(t)).join(";"),
		].join("\n");
		if (
			fingerprint === this.listPaintFingerprint
			&& this.listHost.childElementCount > 0
		) {
			return;
		}
		this.listPaintFingerprint = fingerprint;
		renderTaskListView(this.listHost, {
			tasks,
			groupMode,
			hideCompleted: settings.listHideCompleted,
			sortByPriority: settings.listSortByPriority,
			handlers: this.rowHandlers(),
			indexById: this.plugin.taskIndex.getByIdMap(),
			linkParentChild: settings.parentChildCheckLink,
			showNestGuideLines: settings.showNestGuideLines,
			draftHandlers: this.draftHandlers(),
			labels: {
				title: this.t("listTitle"),
				empty: query.trim() ? this.t("noMatch") : this.t("listEmpty"),
				untagged: this.t("listUntagged"),
				count: (n) => this.t("listCount", { count: n }),
				addRootTask: this.t("addRootTask"),
				row: this.rowLabels(),
			},
		});
		this.bindKeysToHost(this.listHost.querySelector(".todo-scroll"));
	}

	private refreshStats(): void {
		if (!this.statsHost) return;
		const all = this.plugin.taskIndex.getAll();
		const query = this.getActiveSearchQuery();
		const tasks = filterTasksBySearch(all, query);
		this.updateSearchMatch(tasks.length, all.length);
		const stats = computeTaskStats(tasks);
		for (const item of stats.status) {
			if (item.id === "completed") item.label = this.t("statsCompleted");
			else if (item.id === "inProgress") item.label = this.t("statsInProgress");
			else item.label = this.t("statsOverdue");
		}
		renderStatsView(this.statsHost, stats, {
			empty: this.t("statsEmpty"),
			status: this.t("statsStatus"),
		});
	}

	private refreshDayView(): void {
		if (!this.dayHost || !this.calendarHost || !this.dayListHost || !this.dayTitleEl) {
			this.buildDayWorkspaceShell();
		}
		if (!this.calendarHost || !this.dayListHost || !this.dayTitleEl || !this.dayHost) return;

		const monthLabel = this.dayHost.querySelector('[data-role="month"]');
		const yearLabel = this.dayHost.querySelector('[data-role="year"]');
		if (monthLabel) monthLabel.textContent = `${this.calendarMonth.getMonth() + 1}`;
		if (yearLabel) yearLabel.textContent = String(this.calendarMonth.getFullYear());

		const today = toLocalDateKey();
		const all = this.plugin.taskIndex.getAll();
		const calendarAdvanced = hasTodoPremium(
			this.app,
			PREMIUM_FEATURES.CALENDAR_ADVANCED,
		);
		renderCalendar(this.calendarHost, {
			month: this.calendarMonth,
			selected: this.selectedDay,
			today,
			density: calendarAdvanced
				? this.plugin.data.settings.calendarDensity
				: "full",
			weekdayLabels: weekdayLabelsMonStart(),
			getMarkers: (day) =>
				calendarAdvanced ? getMarkersForDay(all, day, today) : [],
			onSelect: (day) => {
				this.selectedDay = day;
				this.refreshDayView();
			},
		});

		const query = this.getActiveSearchQuery();
		const searching = query.trim().length > 0;
		const openTasks = all.filter((t) => !t.completed);
		const dayTasks = getTasksForCalendarDay(all, this.selectedDay);
		const base = searching ? openTasks : dayTasks;
		const tasks = filterTasksBySearch(base, query);
		this.updateSearchMatch(tasks.length, base.length);

		setAccentTitleText(
			this.dayTitleEl,
			searching ? this.t("searchResults") : formatDayHeading(this.selectedDay),
		);

		const settings = this.plugin.data.settings;
		const listFingerprint = [
			"day-list",
			this.selectedDay,
			query,
			settings.groupByDocument ? 1 : 0,
			settings.priorityDisplayMode,
			settings.parentChildCheckLink ? 1 : 0,
			settings.showNestGuideLines ? 1 : 0,
			this.draftPaintKey(),
			tasks.map((t) => this.taskPaintKey(t)).join(";"),
		].join("\n");
		if (
			listFingerprint === this.dayListPaintFingerprint
			&& this.dayListHost.childElementCount > 0
		) {
			return;
		}
		this.dayListPaintFingerprint = listFingerprint;
		clearChildren(this.dayListHost);
		const handlers = this.rowHandlers();
		const labels = this.rowLabels();

		if (!tasks.length) {
			el("div", {
				cls: "todo-empty",
				text: searching ? this.t("noMatch") : this.t("dayEmpty"),
				parent: this.dayListHost,
			});
			return;
		}

		const draftHandlers = this.draftHandlers();
		const nestOpts = {
			indexById: this.plugin.taskIndex.getByIdMap(),
			linkParentChild: settings.parentChildCheckLink,
			showNestGuideLines: settings.showNestGuideLines,
			draftHandlers,
		};

		if (!settings.groupByDocument) {
			renderTaskForest({
				parent: this.dayListHost,
				tasks,
				mode: "day",
				handlers,
				labels,
				...nestOpts,
			});
			this.bindKeysToHost(this.dayListHost);
			return;
		}

		for (const [path, list] of groupTasksByPath(tasks)) {
			renderTaskGroup(this.dayListHost, {
				variant: "document",
				title: documentGroupTitle(path),
				tooltip: path,
				collapseKey: `day:${path}`,
				countLabel: this.t("listCount", { count: list.length }),
				tasks: list,
				handlers,
				rowLabels: labels,
				rowMode: "day",
				rootTaskPath: path,
				addRootLabel: this.t("addRootTask"),
				onRequestRootDraft: (rootPath, groupKey) => {
					beginRootDraft(rootPath, groupKey);
					this.invalidateListPaintFingerprints();
					this.refresh();
				},
				...nestOpts,
			});
		}
		this.bindKeysToHost(this.dayListHost);
	}
}
