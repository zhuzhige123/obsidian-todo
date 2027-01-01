import type { ParsedTask, TaskPriority } from "../types";
import { isOverdue, addDays } from "../utils/dates";

/**
 * Tasks plugin order: highest → high → medium → none → low → lowest.
 * Unmarked (`null`) sits between medium and low.
 */
export function priorityRank(priority: TaskPriority): number {
	switch (priority) {
		case "highest":
			return 0;
		case "high":
			return 1;
		case "medium":
			return 2;
		case "low":
			return 4;
		case "lowest":
			return 5;
		default:
			return 3;
	}
}

export interface SortTasksOptions {
	/** Prefer Tasks-compatible priority before due / title. */
	byPriority?: boolean;
}

function compareTasksForList(a: ParsedTask, b: ParsedTask, byPriority: boolean): number {
	if (a.completed !== b.completed) return a.completed ? 1 : -1;
	if (byPriority) {
		const pr = priorityRank(a.priority) - priorityRank(b.priority);
		if (pr !== 0) return pr;
	}
	const due = (a.due ?? "\uffff").localeCompare(b.due ?? "\uffff");
	if (due !== 0) return due;
	return a.title.localeCompare(b.title, "zh");
}

export function getSuggestionBuckets(
	tasks: ParsedTask[],
	today: string,
	excludeIds: Set<string>,
	soonDays = 3,
): {
	overdue: ParsedTask[];
	dueToday: ParsedTask[];
	soon: ParsedTask[];
} {
	const open = tasks.filter((t) => !t.completed && !excludeIds.has(t.id));
	const overdue: ParsedTask[] = [];
	const dueToday: ParsedTask[] = [];
	const soon: ParsedTask[] = [];
	const soonEnd = addDays(today, soonDays);

	for (const task of open) {
		if (isOverdue(task.due, today, task.completed)) {
			overdue.push(task);
			continue;
		}
		if (task.due === today) {
			dueToday.push(task);
			continue;
		}
		if (task.due && task.due > today && task.due <= soonEnd) {
			soon.push(task);
		}
	}

	overdue.sort((a, b) => (a.due ?? "").localeCompare(b.due ?? ""));
	dueToday.sort((a, b) => a.title.localeCompare(b.title));
	soon.sort((a, b) => (a.due ?? "").localeCompare(b.due ?? ""));
	return { overdue, dueToday, soon };
}

/**
 * Calendar day load: incomplete tasks with due or scheduled on that day.
 * Creation date alone is not load — keep list membership and dots in sync.
 */
export function isOpenCalendarLoadOnDay(task: ParsedTask, day: string): boolean {
	if (task.completed) return false;
	return task.due === day || task.scheduled === day;
}

export function getTasksForCalendarDay(
	tasks: ParsedTask[],
	day: string,
): ParsedTask[] {
	return tasks.filter((t) => isOpenCalendarLoadOnDay(t, day));
}

/** Capsule color under a day: overdue (red) or open load (blue). */
export type DayMarker = "overdue" | "due";

/** Max capsule dots per day; a full row means this many or more open tasks. */
export const CALENDAR_DAY_MARKER_CAP = 4;

/**
 * Day health signal for the calendar:
 * - color = worst status among that day's open load (any overdue → all red, else blue)
 * - count = open due/scheduled tasks that day, capped at {@link CALENDAR_DAY_MARKER_CAP} (full = N+)
 * - completed / no open load → no dots; due+scheduled on the same task counts once
 */
export function getMarkersForDay(tasks: ParsedTask[], day: string, today: string): DayMarker[] {
	const dayTasks = getTasksForCalendarDay(tasks, day);
	const count = Math.min(dayTasks.length, CALENDAR_DAY_MARKER_CAP);
	if (count === 0) return [];
	const tone: DayMarker = dayTasks.some((task) => isOverdue(task.due, today, false))
		? "overdue"
		: "due";
	return Array.from({ length: count }, () => tone);
}

export function groupTasksByPath(tasks: ParsedTask[]): Map<string, ParsedTask[]> {
	const map = new Map<string, ParsedTask[]>();
	for (const task of tasks) {
		const list = map.get(task.path) ?? [];
		list.push(task);
		map.set(task.path, list);
	}
	return map;
}

/** Tasks may appear under each of their tags; untagged go to `untaggedKey`. */
export function groupTasksByTag(
	tasks: ParsedTask[],
	untaggedKey = "__untagged__",
): Map<string, ParsedTask[]> {
	const map = new Map<string, ParsedTask[]>();
	for (const task of tasks) {
		if (!task.tags.length) {
			const list = map.get(untaggedKey) ?? [];
			list.push(task);
			map.set(untaggedKey, list);
			continue;
		}
		for (const tag of task.tags) {
			const list = map.get(tag) ?? [];
			list.push(task);
			map.set(tag, list);
		}
	}
	return map;
}

export function sortTasksForList(
	tasks: ParsedTask[],
	options: SortTasksOptions = {},
): ParsedTask[] {
	const byPriority = options.byPriority === true;
	return [...tasks].sort((a, b) => compareTasksForList(a, b, byPriority));
}
