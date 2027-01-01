import type { ParsedTask } from "../types";
import { collectDescendantIds } from "./task-tree";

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

/**
 * Display set for My Day forest:
 * membership anchors ∪ incomplete descendants of those anchors (same-file tree),
 * still honoring same-day dismissals. Does not write children into pin ids.
 *
 * Forest roots = visible tasks whose parent is not also visible
 * (child-only members promote to top-level; parent members keep nested children).
 */
export function expandMyDayVisibleTasks(
	members: readonly ParsedTask[],
	allTasks: readonly ParsedTask[],
	dismissedIds: readonly string[] = [],
): ParsedTask[] {
	if (!members.length) return [];

	const byId = new Map<string, ParsedTask>();
	for (const task of allTasks) {
		byId.set(task.id, task);
	}
	const dismissed = new Set(
		dismissedIds.map((id) => String(id || "").trim()).filter(Boolean),
	);
	const visible = new Map<string, ParsedTask>();

	for (const member of members) {
		if (member.completed || dismissed.has(member.id)) continue;
		visible.set(member.id, member);
		for (const id of collectDescendantIds(member, byId)) {
			if (dismissed.has(id) || visible.has(id)) continue;
			const child = byId.get(id);
			if (!child || child.completed) continue;
			visible.set(id, child);
		}
	}

	/* Stable-ish order: document path, then line (forest regroups by parent). */
	return [...visible.values()].sort((a, b) => {
		const path = a.path.localeCompare(b.path, "zh");
		if (path !== 0) return path;
		return a.line - b.line;
	});
}
