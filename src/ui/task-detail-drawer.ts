import { setIcon } from "obsidian";
import type { ParsedTask, TaskPriority } from "../types";
import { formatDueCapsule } from "../utils/dates";
import {
	openDueDateTimePanel,
	type DateTimePickerLabels,
	type DueSelection,
} from "./date-time-picker";
import { clearChildren, el } from "./dom";
import { createAccentTitle, type WeaveAccentColor } from "./title-chrome";

export interface TaskDetailDrawerLabels {
	empty: string;
	sectionTitle: string;
	sectionSchedule: string;
	sectionPriority: string;
	sectionTags: string;
	sectionSource: string;
	sectionDanger: string;
	dueLabel: string;
	dueEmpty: string;
	timeLabel: string;
	timeAllDay: string;
	recurrenceLabel: string;
	sourceLine: (line: number) => string;
	sourceHint: string;
	deleteTask: string;
	priorityNone: string;
	priorityHighest: string;
	priorityHigh: string;
	priorityMedium: string;
	priorityLow: string;
	priorityLowest: string;
	noTags: string;
	duePicker: DateTimePickerLabels;
	formatRecurrence: (rule: string | null) => string;
}

export interface TaskDetailDrawerHandlers {
	allowDueTime: boolean;
	onPremiumRequired?: (featureId: string) => void;
	onSetTitle: (task: ParsedTask, title: string) => void;
	onSetDue: (
		task: ParsedTask,
		due: string | null,
		dueTime: string | null,
		recurrenceRule: string | null,
	) => void;
	onSetPriority: (task: ParsedTask, priority: TaskPriority) => void;
	onOpenNote: (task: ParsedTask) => void;
	onDelete: (task: ParsedTask) => void;
}

const PRIORITY_OPTIONS: Array<{
	id: TaskPriority | "none";
	key:
		| "priorityNone"
		| "priorityHighest"
		| "priorityHigh"
		| "priorityMedium"
		| "priorityLow"
		| "priorityLowest";
}> = [
	{ id: "highest", key: "priorityHighest" },
	{ id: "high", key: "priorityHigh" },
	{ id: "medium", key: "priorityMedium" },
	{ id: "low", key: "priorityLow" },
	{ id: "lowest", key: "priorityLowest" },
	{ id: "none", key: "priorityNone" },
];

function safeSetIcon(host: HTMLElement, name: string): void {
	try {
		setIcon(host, name);
	} catch {
		host.textContent = "";
	}
}

function appendSectionLabel(
	parent: HTMLElement,
	text: string,
	accent: WeaveAccentColor,
): void {
	createAccentTitle(parent, "todo-task-detail__section-label", text, accent);
}

function appendFieldRow(options: {
	parent: HTMLElement;
	icon: string;
	label: string;
	value: string | null;
	placeholder: string;
	danger?: boolean;
	onActivate: (anchor: HTMLElement) => void;
}): HTMLElement {
	const row = el("div", {
		cls: [
			"todo-task-detail__field",
			options.danger ? "todo-task-detail__field--danger" : "",
		].filter(Boolean),
		parent: options.parent,
		attr: { role: "button", tabindex: "0" },
	});
	const icon = el("span", { cls: "todo-task-detail__field-icon", parent: row });
	safeSetIcon(icon, options.icon);
	const main = el("span", { cls: "todo-task-detail__field-main", parent: row });
	el("span", {
		cls: "todo-task-detail__field-label",
		text: options.label,
		parent: main,
	});
	el("span", {
		cls: [
			"todo-task-detail__field-value",
			options.value ? "" : "is-placeholder",
		].filter(Boolean),
		text: options.value || options.placeholder,
		parent: main,
	});
	const activate = (): void => options.onActivate(row);
	row.addEventListener("click", activate);
	row.addEventListener("keydown", (event) => {
		if (event.key !== "Enter" && event.key !== " ") return;
		event.preventDefault();
		activate();
	});
	return row;
}

function openSchedulePanel(
	anchor: HTMLElement,
	task: ParsedTask,
	labels: TaskDetailDrawerLabels,
	handlers: TaskDetailDrawerHandlers,
): void {
	const initial: DueSelection = {
		due: task.due,
		dueTime: handlers.allowDueTime ? task.dueTime : null,
		recurrenceRule: task.recurrenceRule,
	};
	openDueDateTimePanel(
		anchor,
		initial,
		labels.duePicker,
		(next) => {
			handlers.onSetDue(task, next.due, next.dueTime, next.recurrenceRule);
		},
		{
			allowDueTime: handlers.allowDueTime,
			onPremiumRequired: handlers.onPremiumRequired,
		},
	);
}

/** Paint task detail / empty state into the side-drawer body host. */
export function renderTaskDetailDrawer(
	host: HTMLElement,
	task: ParsedTask | null,
	labels: TaskDetailDrawerLabels,
	handlers: TaskDetailDrawerHandlers,
): void {
	clearChildren(host);

	if (!task) {
		el("p", {
			cls: "todo-side-drawer__placeholder",
			text: labels.empty,
			parent: host,
		});
		return;
	}

	const titleSection = el("div", { cls: "todo-task-detail__section", parent: host });
	appendSectionLabel(titleSection, labels.sectionTitle, "blue");
	const titleBox = el("textarea", {
		cls: "todo-task-detail__title",
		parent: titleSection,
		attr: {
			rows: "3",
			spellcheck: "false",
		},
	});
	titleBox.value = task.title;
	titleBox.addEventListener("keydown", (event) => {
		if (event.key === "Enter" && !event.shiftKey) {
			event.preventDefault();
			titleBox.blur();
		}
	});
	titleBox.addEventListener("blur", () => {
		const next = titleBox.value.trim().replace(/\s+/g, " ");
		if (!next || next === task.title) {
			titleBox.value = task.title;
			return;
		}
		handlers.onSetTitle(task, next);
	});

	const schedule = el("div", { cls: "todo-task-detail__section", parent: host });
	appendSectionLabel(schedule, labels.sectionSchedule, "green");
	const dueText = task.due ? formatDueCapsule(task.due, null) : null;
	const timeText = task.dueTime;
	const recurrenceText = task.recurring
		? labels.formatRecurrence(task.recurrenceRule) || labels.duePicker.recurrenceRepeat
		: labels.duePicker.recurrenceNone;

	appendFieldRow({
		parent: schedule,
		icon: "calendar",
		label: labels.dueLabel,
		value: dueText,
		placeholder: labels.dueEmpty,
		onActivate: (anchor) => openSchedulePanel(anchor, task, labels, handlers),
	});
	appendFieldRow({
		parent: schedule,
		icon: "clock",
		label: labels.timeLabel,
		value: timeText,
		placeholder: labels.timeAllDay,
		onActivate: (anchor) => {
			if (!handlers.allowDueTime) {
				handlers.onPremiumRequired?.("due-time");
				return;
			}
			openSchedulePanel(anchor, task, labels, handlers);
		},
	});
	appendFieldRow({
		parent: schedule,
		icon: "refresh-cw",
		label: labels.recurrenceLabel,
		value: recurrenceText,
		placeholder: labels.duePicker.recurrenceNone,
		onActivate: (anchor) => openSchedulePanel(anchor, task, labels, handlers),
	});

	const prioritySection = el("div", {
		cls: "todo-task-detail__section",
		parent: host,
	});
	appendSectionLabel(prioritySection, labels.sectionPriority, "orange");
	const pills = el("div", { cls: "todo-task-detail__priority", parent: prioritySection });
	const current = task.priority ?? "none";
	for (const option of PRIORITY_OPTIONS) {
		const on = current === option.id;
		const btn = el("button", {
			cls: [
				"todo-task-detail__prio",
				on ? "is-on" : "",
				`todo-task-detail__prio--${option.id}`,
			].filter(Boolean),
			text: labels[option.key],
			parent: pills,
			attr: {
				type: "button",
				"aria-pressed": String(on),
			},
		});
		btn.addEventListener("click", () => {
			const next: TaskPriority = option.id === "none" ? null : option.id;
			if ((task.priority ?? null) === next) return;
			handlers.onSetPriority(task, next);
		});
	}

	const tagsSection = el("div", { cls: "todo-task-detail__section", parent: host });
	appendSectionLabel(tagsSection, labels.sectionTags, "cyan");
	const tags = el("div", { cls: "todo-task-detail__tags", parent: tagsSection });
	if (task.tags.length === 0) {
		el("span", {
			cls: ["todo-task-detail__field-value", "is-placeholder"],
			text: labels.noTags,
			parent: tags,
		});
	} else {
		for (const tag of task.tags) {
			el("span", {
				cls: "todo-task-detail__tag",
				text: tag.startsWith("#") ? tag : `#${tag}`,
				parent: tags,
			});
		}
	}

	const sourceSection = el("div", { cls: "todo-task-detail__section", parent: host });
	appendSectionLabel(sourceSection, labels.sectionSource, "purple");
	appendFieldRow({
		parent: sourceSection,
		icon: "file-text",
		label: labels.sourceLine(task.line + 1),
		value: task.path,
		placeholder: task.path,
		onActivate: () => handlers.onOpenNote(task),
	});
	el("p", {
		cls: "todo-task-detail__hint",
		text: labels.sourceHint,
		parent: sourceSection,
	});

	const actions = el("div", { cls: "todo-task-detail__actions", parent: host });
	appendSectionLabel(actions, labels.sectionDanger, "red");
	appendFieldRow({
		parent: actions,
		icon: "trash-2",
		label: labels.sectionDanger,
		value: labels.deleteTask,
		placeholder: labels.deleteTask,
		danger: true,
		onActivate: () => handlers.onDelete(task),
	});
}
