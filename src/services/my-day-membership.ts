import type { ParsedTask } from "../types";

/**
 * My Day membership = manual pins ∪ incomplete due-today tasks,
 * minus same-day dismissals (so「移出我的一天」works for auto items).
 */
export function resolveMyDayTasks(
	tasks: readonly ParsedTask[],
	today: string,
	pinnedIds: readonly string[],
	dismissedIds: readonly string[] = [],
): ParsedTask[] {
	const byId = new Map<string, ParsedTask>();
	for (const task of tasks) {
		byId.set(task.id, task);
	}
	const dismissed = new Set(
		dismissedIds.map((id) => String(id || "").trim()).filter(Boolean),
	);
	const seen = new Set<string>();
	const result: ParsedTask[] = [];

	const dueToday = tasks
		.filter(
			(task) =>
				!task.completed &&
				task.due === today &&
				!dismissed.has(task.id),
		)
		.sort((a, b) => {
			const time = (a.dueTime ?? "").localeCompare(b.dueTime ?? "");
			if (time !== 0) return time;
			return a.title.localeCompare(b.title, "zh");
		});
	for (const task of dueToday) {
		seen.add(task.id);
		result.push(task);
	}

	for (const rawId of pinnedIds) {
		const id = String(rawId || "").trim();
		if (!id || seen.has(id) || dismissed.has(id)) continue;
		const task = byId.get(id);
		if (!task || task.completed) continue;
		seen.add(id);
		result.push(task);
	}

	return result;
}
