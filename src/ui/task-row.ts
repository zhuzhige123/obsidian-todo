import { TFile, setIcon, type App } from "obsidian";
import { getTaskVisualKind } from "../services/task-kind";
import {
	TASK_BRANCH_PAD_PX,
	TASK_MAX_DEPTH,
	TASK_ROW_PAD_LEFT_PX,
} from "../constants";
import type { ParsedTask, PriorityDisplayMode, TaskPriority } from "../types";
import { markerForPriority } from "../services/task-parser";
import { formatShortDate, isOverdue, toLocalDateKey } from "../utils/dates";
import { shortNoteLabel, tagChipLabel } from "../utils/note-path";
import {
	renderDueControl,
	type DateTimePickerLabels,
} from "./date-time-picker";
import {
	showTaskContextMenu,
	type TaskContextMenuLabels,
} from "./task-context-menu";
import { applyObsidianTooltip } from "../utils/obsidian-tooltip";
import { el } from "./dom";
import { renderTagChip } from "./tag-chip";

/**
 * Keep nest `+` disabled / tooltip in sync with live collapse (forest twist
 * or auto-collapse-on-complete) without rebinding the row.
 */
export function syncNestAddButtonState(
	taskRow: HTMLElement,
	collapsed: boolean,
): void {
	const add = taskRow.querySelector(":scope > .todo-task__add");
	if (!(add instanceof HTMLButtonElement)) return;
	const atMaxDepth = add.dataset.todoMaxDepth === "1";
	const blocked = collapsed || atMaxDepth;
	add.classList.toggle("is-disabled", blocked);
	add.toggleAttribute("disabled", blocked);
	add.setAttribute("aria-disabled", String(blocked));
	const tip = blocked
		? atMaxDepth
			? add.dataset.todoAddLabelMaxDepth
			: add.dataset.todoAddLabelCollapsed
		: add.dataset.todoAddLabelReady;
	if (tip) {
		add.setAttribute("aria-label", tip);
		applyObsidianTooltip(add, tip);
	}
}

export interface TaskRowHandlers {
	onToggleComplete: (task: ParsedTask, completed: boolean) => void;
	onAddToMyDay?: (task: ParsedTask) => void;
	onRemoveFromMyDay?: (task: ParsedTask) => void;
	onAddSubtask?: (task: ParsedTask) => void;
	onNestCollapse?: (task: ParsedTask, collapsed: boolean) => void;
	/** Mark row as the keyboard / shortcut selection target. */
	onSelect?: (task: ParsedTask) => void;
	/** Open the source note (used when the detail drawer is disabled). */
	onOpen?: (task: ParsedTask) => void;
	/** Update 📅 due (+ optional time) and 🔁 recurrence on an existing task. */
	onSetDue?: (
		task: ParsedTask,
		due: string | null,
		dueTime: string | null,
		recurrenceRule: string | null,
	) => void;
	/** Replace Tasks priority emoji on an existing task. */
	onSetPriority?: (task: ParsedTask, priority: TaskPriority) => void;
	/** Delete task (+ nested children) from the note. */
	onDelete?: (task: ParsedTask) => void;
	/** Whether the task is currently in My Day (for context menu). */
	isInMyDay?: (task: ParsedTask) => boolean;
	/** Context-menu copy for priority / delete / due. */
	contextMenuLabels?: TaskContextMenuLabels;
	/** Obsidian app for Menu positioning (context menu). */
	contextMenuApp?: App;
	/** Row priority mark style; omit / null priority → no mark. */
	priorityDisplayMode?: PriorityDisplayMode;
	/** Resolve vault image path for hover preview (list attachments). */
	resolveImageUrl?: (link: string, sourcePath: string) => string | null;
	/**
	 * Live index lookup by id. Required so row actions stay correct after
	 * fingerprint remaps that update `data-id` without re-rendering the row.
	 */
	getTaskById?: (id: string) => ParsedTask | undefined;
	/** Premium: hover attachment preview. */
	allowAttachmentPreview?: boolean;
	/** Premium: bug/issue warning mark. */
	allowIssueMarks?: boolean;
	/** Premium: due time (HH:mm). Date-only stays free. */
	allowDueTime?: boolean;
	/** Called when a locked premium affordance is used. */
	onPremiumRequired?: (featureId: string) => void;
}

/** Prefer the index task for the row's current `data-id` (post-remap safe). */
function resolveLiveTask(
	row: HTMLElement,
	fallback: ParsedTask,
	getTaskById?: (id: string) => ParsedTask | undefined,
): ParsedTask {
	if (!getTaskById) return fallback;
	const id = row.getAttribute("data-id");
	if (!id) return fallback;
	return getTaskById(id) ?? fallback;
}

export type TaskRowMode = "suggest" | "myday" | "day" | "list";

export interface TaskRowLabels {
	complete: string;
	incomplete: string;
	openTask: (title: string) => string;
	addToMyDay: string;
	removeFromMyDay: string;
	addSubtask: string;
	addSubtaskDisabledCollapsed: string;
	addSubtaskMaxDepth: string;
	collapseChildren: string;
	expandChildren: string;
	recurring: string;
	/** Humanize Tasks recurrence rule for the row meta tooltip. */
	formatRecurrence: (rule: string | null) => string;
	createdToday: string;
	hasAttachment: string;
	bugIssue: string;
	duePicker: DateTimePickerLabels;
	/** Tooltip / aria for the row priority mark. */
	priorityLabel: (priority: Exclude<TaskPriority, null>) => string;
}

export interface TaskRowNestOptions {
	displayDepth: number;
	visibleChildCount: number;
	checkState: "unchecked" | "checked" | "indeterminate";
	collapsed: boolean;
	/** Draw a short horizontal branch into the parent channel (depth > 0). */
	showGuideLines: boolean;
	/** Row `+` present but not clickable (collapsed parent / max depth). */
	addDisabled?: boolean;
	addDisabledReason?: "collapsed" | "max-depth" | null;
	onToggleCollapse: (task: ParsedTask, collapsed: boolean) => void;
}

export interface TaskRowOptions {
	/** When true, never render source path on the row (grouped list/day). */
	hideSource?: boolean;
	/** Keyboard / click selection highlight. */
	selected?: boolean;
	nest?: TaskRowNestOptions;
}

function safeSetIcon(node: HTMLElement, name: string): void {
	try {
		setIcon(node, name);
	} catch {
		node.textContent = "";
	}
}

const DEFAULT_DUE_PICKER: DateTimePickerLabels = {
	setDue: "设置日期",
	clearDueAria: "清除日期和时间",
	closePanel: "关闭",
	prevMonth: "上一月",
	nextMonth: "下一月",
	recurrenceRepeat: "重复",
	recurrenceNone: "不重复",
	recurrenceDaily: "每天",
	recurrenceWeekday: "每个工作日",
	recurrencePresetWeekly: "每周",
	recurrencePresetMonthly: "每月",
	recurrenceYearly: "每年",
	recurrenceWhenDone: "完成后起算",
	formatRecurrence: (rule) => rule?.trim() || "重复",
};

const DEFAULT_LABELS: TaskRowLabels = {
	complete: "完成",
	incomplete: "标为未完成",
	openTask: (title) => `查看「${title}」详情`,
	addToMyDay: "添加到我的一天",
	removeFromMyDay: "移出我的一天",
	addSubtask: "新增子任务",
	addSubtaskDisabledCollapsed: "请先展开父任务",
	addSubtaskMaxDepth: "已达最大嵌套层级",
	collapseChildren: "折叠子任务",
	expandChildren: "展开子任务",
	recurring: "重复",
	formatRecurrence: (rule) => rule?.trim() || "重复",
	createdToday: "创建于当天",
	hasAttachment: "附图",
	bugIssue: "待解决问题",
	duePicker: DEFAULT_DUE_PICKER,
	priorityLabel: (priority) => {
		switch (priority) {
			case "highest":
				return "最高优先级";
			case "high":
				return "高优先级";
			case "medium":
				return "中优先级";
			case "low":
				return "低优先级";
			case "lowest":
				return "最低优先级";
		}
	},
};

let activeImagePreview: HTMLElement | null = null;

function dismissImagePreview(): void {
	activeImagePreview?.remove();
	activeImagePreview = null;
}

function showImagePreview(anchor: HTMLElement, url: string): void {
	dismissImagePreview();
	const tip = el("div", {
		cls: "todo-image-preview",
		attr: { role: "tooltip" },
	});
	const img = el("img", {
		parent: tip,
		attr: { src: url, alt: "" },
	});
	img.addEventListener("error", () => dismissImagePreview());
	document.body.appendChild(tip);
	activeImagePreview = tip;

	const place = (): void => {
		const rect = anchor.getBoundingClientRect();
		const tipRect = tip.getBoundingClientRect();
		const pad = 8;
		let left = rect.left;
		let top = rect.bottom + 6;
		if (left + tipRect.width > window.innerWidth - pad) {
			left = Math.max(pad, window.innerWidth - tipRect.width - pad);
		}
		if (top + tipRect.height > window.innerHeight - pad) {
			top = Math.max(pad, rect.top - tipRect.height - 6);
		}
		tip.style.left = `${Math.round(left)}px`;
		tip.style.top = `${Math.round(top)}px`;
	};

	if (img.complete) place();
	else img.addEventListener("load", place, { once: true });
	place();
}

/** Build a vault resource URL resolver bound to the Obsidian app. */
export function createImageUrlResolver(app: App): (link: string, sourcePath: string) => string | null {
	return (link, sourcePath) => {
		const file = app.metadataCache.getFirstLinkpathDest(link, sourcePath);
		if (!(file instanceof TFile)) return null;
		return app.vault.getResourcePath(file);
	};
}

export function renderTaskRow(
	parent: HTMLElement,
	task: ParsedTask,
	mode: TaskRowMode,
	handlers: TaskRowHandlers,
	labels: TaskRowLabels = DEFAULT_LABELS,
	options: TaskRowOptions = {},
): HTMLElement {
	const today = toLocalDateKey();
	const kind = getTaskVisualKind(task);
	const nest = options.nest;
	const hideSource = options.hideSource !== false;
	const depth = nest?.displayDepth ?? 0;
	const checkState =
		nest?.checkState ?? (task.completed ? "checked" : "unchecked");
	const hasChildren = (nest?.visibleChildCount ?? 0) > 0;
	const selected = options.selected === true;

	const row = el("div", {
		cls: [
			"todo-task",
			`todo-task--${mode}`,
			kind !== "normal" ? `todo-task--${kind}` : "",
			checkState === "checked" ? "is-done" : "",
			hasChildren ? "has-children" : "",
			selected ? "is-selected" : "",
			nest?.showGuideLines && depth > 0 ? "has-nest-branch" : "",
		],
		parent,
		attr: {
			"data-id": task.id,
			"data-depth": String(depth),
			tabindex: "0",
		},
	});
	const branched = !!nest?.showGuideLines && depth > 0;
	const rowPad = branched ? TASK_BRANCH_PAD_PX : TASK_ROW_PAD_LEFT_PX;
	row.style.paddingLeft = `${rowPad}px`;
	row.style.setProperty("--todo-row-pad", `${rowPad}px`);

	const check = el("button", {
		cls: [
			"todo-check",
			"clickable-icon",
			checkState === "checked" ? "is-on" : "",
			checkState === "indeterminate" ? "is-indeterminate" : "",
		],
		parent: row,
		attr: {
			type: "button",
			"aria-label": checkState === "checked" ? labels.incomplete : labels.complete,
			"aria-checked":
				checkState === "indeterminate"
					? "mixed"
					: String(checkState === "checked"),
			role: "checkbox",
		},
	});
	safeSetIcon(check, "check");
	check.addEventListener("click", (event) => {
		event.preventDefault();
		event.stopPropagation();
		/* Read live DOM — local check patches update classes without re-binding. */
		const currentlyOn = check.classList.contains("is-on");
		const live = resolveLiveTask(row, task, handlers.getTaskById);
		handlers.onToggleComplete(live, !currentlyOn);
	});

	if (hasChildren && nest) {
		const twist = el("button", {
			cls: ["todo-task__twist", "clickable-icon", nest.collapsed ? "is-collapsed" : ""],
			parent: row,
			attr: {
				type: "button",
				"aria-expanded": String(!nest.collapsed),
				"aria-label": nest.collapsed ? labels.expandChildren : labels.collapseChildren,
			},
		});
		safeSetIcon(twist, "chevron-down");
		twist.addEventListener("click", (event) => {
			event.preventDefault();
			event.stopPropagation();
			const live = resolveLiveTask(row, task, handlers.getTaskById);
			/* Read live DOM — forest toggles locally without rebinding the row. */
			const currentlyCollapsed = twist.classList.contains("is-collapsed");
			nest.onToggleCollapse(live, !currentlyCollapsed);
		});
	} else {
		el("span", {
			cls: "todo-task__twist-spacer",
			parent: row,
			attr: { "aria-hidden": "true" },
		});
	}

	/* div[role=button]: avoid Obsidian global button chrome on the title hit target. */
	const main = el("div", {
		cls: "todo-task__main",
		parent: row,
		attr: {
			role: "button",
			tabindex: "0",
			"aria-label": labels.openTask(task.title),
		},
	});

	const titleRow = el("span", { cls: "todo-task__title-row", parent: main });
	el("span", { cls: "todo-task__title", text: task.title, parent: titleRow });
	if (kind === "bug" && handlers.allowIssueMarks !== false) {
		const bug = el("span", {
			cls: "todo-task__bug",
			parent: titleRow,
			attr: { "aria-label": labels.bugIssue },
		});
		safeSetIcon(bug, "alert-triangle");
		applyObsidianTooltip(bug, labels.bugIssue);
	}

	const tagRow = el("span", { cls: "todo-task__tags", parent: row });
	for (const tag of task.tags) {
		renderTagChip(tagRow, {
			label: tagChipLabel(tag),
			tooltip: tag,
			colorKey: tag,
		});
	}

	const chips = el("span", { cls: "todo-task__chips", parent: row });
	/* Priority sits immediately left of the due calendar control. */
	if (task.priority) {
		appendPriorityMark(
			chips,
			task.priority,
			handlers.priorityDisplayMode ?? "flag",
			labels,
		);
	}

	const dueKey = task.due;
	const overdue = isOverdue(dueKey, today, checkState === "checked");
	renderDueControl({
		parent: chips,
		value: {
			due: dueKey,
			dueTime: handlers.allowDueTime === false ? null : task.dueTime,
			recurrenceRule: task.recurrenceRule,
		},
		labels: labels.duePicker,
		cls: [
			"todo-due-ctl--row",
			dueKey ? (overdue ? "is-overdue" : "is-soon") : "",
		],
		allowDueTime: handlers.allowDueTime !== false,
		onPremiumRequired: handlers.onPremiumRequired,
		onChange: (next) => {
			const live = resolveLiveTask(row, task, handlers.getTaskById);
			handlers.onSetDue?.(
				live,
				next.due,
				next.dueTime,
				next.recurrenceRule,
			);
		},
	});

	if (!dueKey && task.scheduled) {
		const scheduled = el("span", {
			cls: ["todo-chip", "todo-due", "is-soon"],
			parent: chips,
		});
		const ico = el("span", { cls: "todo-due__icon", parent: scheduled });
		safeSetIcon(ico, "clock");
		el("span", { text: formatShortDate(task.scheduled, today), parent: scheduled });
	} else if (!dueKey && task.created === today) {
		el("span", {
			cls: ["todo-chip", "todo-due", "is-plain"],
			text: labels.createdToday,
			parent: chips,
		});
	}

	if (task.recurring) {
		const ico = el("span", {
			cls: ["todo-chip", "todo-meta-ico"],
			parent: chips,
		});
		safeSetIcon(ico, "refresh-cw");
		const tip =
			labels.formatRecurrence(task.recurrenceRule) || labels.recurring;
		applyObsidianTooltip(ico, tip);
	}

	if (task.images.length > 0) {
		const imgBtn = el("button", {
			cls: ["todo-chip", "todo-task__attach", "clickable-icon"],
			parent: chips,
			attr: {
				type: "button",
				"aria-label": labels.hasAttachment,
			},
		});
		safeSetIcon(imgBtn, "image");
		applyObsidianTooltip(imgBtn, labels.hasAttachment);
		imgBtn.addEventListener("click", (event) => {
			event.preventDefault();
			event.stopPropagation();
		});
		imgBtn.addEventListener("mouseenter", () => {
			if (handlers.allowAttachmentPreview === false) {
				handlers.onPremiumRequired?.("attachment-preview");
				return;
			}
			const live = resolveLiveTask(row, task, handlers.getTaskById);
			const first = live.images[0];
			if (!first || !handlers.resolveImageUrl) return;
			const url = handlers.resolveImageUrl(first, live.path);
			if (url) showImagePreview(imgBtn, url);
		});
		imgBtn.addEventListener("mouseleave", () => dismissImagePreview());
	}

	if (!hideSource) {
		const source = el("span", {
			cls: ["todo-chip", "todo-task__source"],
			text: shortNoteLabel(task.path),
			parent: chips,
		});
		applyObsidianTooltip(source, task.path);
	}

	/* Title click selects (opens drawer when enabled); otherwise may open the note. */
	const activateMain = (event: Event): void => {
		event.preventDefault();
		const live = resolveLiveTask(row, task, handlers.getTaskById);
		handlers.onSelect?.(live);
		handlers.onOpen?.(live);
	};
	main.addEventListener("click", activateMain);
	main.addEventListener("keydown", (event) => {
		if (event.key !== "Enter" && event.key !== " ") return;
		event.preventDefault();
		activateMain(event);
	});

	row.addEventListener("click", (event) => {
		const target = event.target;
		if (!(target instanceof Element)) return;
		if (target.closest("button, a, input, textarea, .todo-task__main")) return;
		const live = resolveLiveTask(row, task, handlers.getTaskById);
		handlers.onSelect?.(live);
	});

	row.addEventListener("focus", () => {
		const live = resolveLiveTask(row, task, handlers.getTaskById);
		handlers.onSelect?.(live);
	});

	if (handlers.onSetPriority || handlers.onDelete || handlers.onSetDue) {
		row.addEventListener("contextmenu", (event) => {
			const live = resolveLiveTask(row, task, handlers.getTaskById);
			handlers.onSelect?.(live);
			const labels = handlers.contextMenuLabels;
			if (!labels || !handlers.contextMenuApp) return;
			showTaskContextMenu({
				app: handlers.contextMenuApp,
				event,
				task: live,
				labels,
				inMyDay: handlers.isInMyDay?.(live) === true,
				onSetPriority: (priority) => handlers.onSetPriority?.(live, priority),
				onRequestDue: () => {
					const trigger = row.querySelector(".todo-due-ctl__trigger");
					if (trigger instanceof HTMLElement) trigger.click();
				},
				onAddToMyDay: handlers.onAddToMyDay
					? () => handlers.onAddToMyDay?.(live)
					: undefined,
				onRemoveFromMyDay: handlers.onRemoveFromMyDay
					? () => handlers.onRemoveFromMyDay?.(live)
					: undefined,
				onDelete: () => handlers.onDelete?.(live),
			});
		});
	}

	const canAddSubtask =
		!!handlers.onAddSubtask && (mode === "list" || mode === "day");
	const canAddMyDay =
		mode === "suggest" && !!handlers.onAddToMyDay && checkState !== "checked";
	const canRemoveMyDay = mode === "myday" && !!handlers.onRemoveFromMyDay;

	if (canAddSubtask || canAddMyDay || canRemoveMyDay) row.classList.add("has-action");

	if (canAddSubtask) {
		const disabled = nest?.addDisabled === true;
		const atMaxDepth = nest?.addDisabledReason === "max-depth";
		const disabledTitle =
			nest?.addDisabledReason === "collapsed"
				? labels.addSubtaskDisabledCollapsed
				: atMaxDepth
					? labels.addSubtaskMaxDepth
					: labels.addSubtask;
		const add = el("button", {
			cls: ["todo-task__add", "clickable-icon", disabled ? "is-disabled" : ""],
			parent: row,
			attr: {
				type: "button",
				"aria-label": disabledTitle,
				"aria-disabled": disabled ? "true" : "false",
				"data-todo-max-depth": atMaxDepth || task.depth >= TASK_MAX_DEPTH ? "1" : "0",
				"data-todo-add-label-ready": labels.addSubtask,
				"data-todo-add-label-collapsed": labels.addSubtaskDisabledCollapsed,
				"data-todo-add-label-max-depth": labels.addSubtaskMaxDepth,
			},
		});
		if (disabled) add.setAttribute("disabled", "true");
		safeSetIcon(add, "plus");
		applyObsidianTooltip(add, disabledTitle);
		add.addEventListener("click", (event) => {
			event.preventDefault();
			event.stopPropagation();
			/* Live DOM — forest may clear disabled after expand without rebinding. */
			if (add.classList.contains("is-disabled") || add.hasAttribute("disabled")) {
				return;
			}
			const live = resolveLiveTask(row, task, handlers.getTaskById);
			handlers.onSelect?.(live);
			handlers.onAddSubtask?.(live);
		});
	} else if (canAddMyDay) {
		appendAddToMyDayButton(row, task, handlers, labels);
	} else if (canRemoveMyDay) {
		const remove = el("button", {
			cls: ["todo-task__remove", "clickable-icon"],
			parent: row,
			attr: {
				type: "button",
				"aria-label": labels.removeFromMyDay,
			},
		});
		safeSetIcon(remove, "x");
		applyObsidianTooltip(remove, labels.removeFromMyDay);
		remove.addEventListener("click", (event) => {
			event.preventDefault();
			event.stopPropagation();
			const live = resolveLiveTask(row, task, handlers.getTaskById);
			handlers.onRemoveFromMyDay?.(live);
		});
	}

	return row;
}

function appendPriorityMark(
	parent: HTMLElement,
	priority: Exclude<TaskPriority, null>,
	mode: PriorityDisplayMode,
	labels: TaskRowLabels,
): void {
	const tip = labels.priorityLabel(priority);
	if (mode === "tasks") {
		const mark = el("span", {
			cls: [
				"todo-task__priority",
				"todo-task__priority--emoji",
				`todo-task__priority--${priority}`,
			],
			parent,
			text: markerForPriority(priority),
			attr: { "aria-label": tip },
		});
		applyObsidianTooltip(mark, tip);
		return;
	}
	const mark = el("span", {
		cls: [
			"todo-task__priority",
			"todo-task__priority--flag",
			`todo-task__priority--${priority}`,
		],
		parent,
		attr: { "aria-label": tip },
	});
	safeSetIcon(mark, "flag");
	applyObsidianTooltip(mark, tip);
}

function appendAddToMyDayButton(
	row: HTMLElement,
	task: ParsedTask,
	handlers: TaskRowHandlers,
	labels: TaskRowLabels,
): void {
	const add = el("button", {
		cls: ["todo-task__add", "clickable-icon"],
		parent: row,
		attr: {
			type: "button",
			"aria-label": labels.addToMyDay,
		},
	});
	safeSetIcon(add, "plus");
	applyObsidianTooltip(add, labels.addToMyDay);
	add.addEventListener("click", (event) => {
		event.preventDefault();
		event.stopPropagation();
		row.classList.add("is-removing");
		const live = resolveLiveTask(row, task, handlers.getTaskById);
		handlers.onAddToMyDay?.(live);
	});
}
