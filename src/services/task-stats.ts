import type { ParsedTask } from "../types";
import { isOverdue, toLocalDateKey } from "../utils/dates";

export interface StatusShare {
	id: "completed" | "inProgress" | "overdue";
	label: string;
	count: number;
	percent: number;
}

export interface TaskStatsSnapshot {
	today: string;
	status: StatusShare[];
	total: number;
}

function roundPercent(part: number, total: number): number {
	if (total <= 0 || part <= 0) return 0;
	return Math.round((part / total) * 100);
}

/**
 * Aggregate sidebar statistics from an in-memory task list.
 * Callers should pass already-filtered tasks (search scope).
 * Status `label` is left empty — the view layer fills locale strings.
 */
export function computeTaskStats(
	tasks: ParsedTask[],
	today: string = toLocalDateKey(),
): TaskStatsSnapshot {
	let completed = 0;
	let inProgress = 0;
	let overdue = 0;

	for (const task of tasks) {
		if (task.completed) {
			completed += 1;
		} else if (isOverdue(task.due, today, false)) {
			overdue += 1;
		} else {
			inProgress += 1;
		}
	}

	const total = tasks.length;
	const status: StatusShare[] = [
		{
			id: "completed",
			label: "",
			count: completed,
			percent: roundPercent(completed, total),
		},
		{
			id: "inProgress",
			label: "",
			count: inProgress,
			percent: roundPercent(inProgress, total),
		},
		{
			id: "overdue",
			label: "",
			count: overdue,
			percent: roundPercent(overdue, total),
		},
	];

	return {
		today,
		status,
		total,
	};
}
