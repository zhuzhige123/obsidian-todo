import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { ParsedTask, TaskPriority } from "../types";
import { priorityRank, sortTasksForList } from "./task-queries";

function task(
	partial: Partial<ParsedTask> & { title: string; priority?: TaskPriority },
): ParsedTask {
	return {
		id: partial.id ?? partial.title,
		path: partial.path ?? "a.md",
		line: partial.line ?? 0,
		raw: partial.raw ?? `- [ ] ${partial.title}`,
		indent: 0,
		depth: 0,
		parentId: null,
		childIds: [],
		completed: partial.completed ?? false,
		title: partial.title,
		due: partial.due ?? null,
		dueTime: null,
		scheduled: null,
		created: null,
		doneDate: null,
		priority: partial.priority ?? null,
		recurring: false,
		hasDescription: false,
		images: [],
		tags: [],
	};
}

describe("priorityRank / sortTasksForList", () => {
	it("ranks Tasks priorities with none between medium and low", () => {
		assert.ok(priorityRank("highest") < priorityRank("high"));
		assert.ok(priorityRank("high") < priorityRank("medium"));
		assert.ok(priorityRank("medium") < priorityRank(null));
		assert.ok(priorityRank(null) < priorityRank("low"));
		assert.ok(priorityRank("low") < priorityRank("lowest"));
	});

	it("sorts by priority when enabled, then due", () => {
		const sorted = sortTasksForList(
			[
				task({ title: "low", priority: "low", due: "2026-01-01" }),
				task({ title: "none", priority: null, due: "2026-01-03" }),
				task({ title: "high", priority: "high", due: "2026-01-02" }),
				task({ title: "highest", priority: "highest", due: "2026-01-04" }),
			],
			{ byPriority: true },
		);
		assert.deepEqual(
			sorted.map((t) => t.title),
			["highest", "high", "none", "low"],
		);
	});

	it("keeps due-first order when priority sort is off", () => {
		const sorted = sortTasksForList([
			task({ title: "b", priority: "low", due: "2026-01-02" }),
			task({ title: "a", priority: "highest", due: "2026-01-03" }),
			task({ title: "c", priority: "medium", due: "2026-01-01" }),
		]);
		assert.deepEqual(
			sorted.map((t) => t.title),
			["c", "b", "a"],
		);
	});
});
