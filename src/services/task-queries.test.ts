import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { ParsedTask, TaskPriority } from "../types";
import {
	CALENDAR_DAY_MARKER_CAP,
	getMarkersForDay,
	getTasksForCalendarDay,
	priorityRank,
	sortTasksForList,
} from "./task-queries";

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
		scheduled: partial.scheduled ?? null,
		created: partial.created ?? null,
		doneDate: null,
		priority: partial.priority ?? null,
		recurring: false,
		recurrenceRule: null,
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

describe("calendar day load / markers", () => {
	const today = "2027-01-05";

	it("lists only open due or scheduled tasks for a day", () => {
		const dayTasks = getTasksForCalendarDay(
			[
				task({ title: "due", due: "2027-01-05" }),
				task({ title: "scheduled", scheduled: "2027-01-05" }),
				task({ title: "created-only", created: "2027-01-05" }),
				task({ title: "done", due: "2027-01-05", completed: true }),
				task({ title: "other-day", due: "2027-01-06" }),
			],
			"2027-01-05",
		);
		assert.deepEqual(
			dayTasks.map((t) => t.title),
			["due", "scheduled"],
		);
	});

	it("shows no markers when the day has no open load", () => {
		assert.deepEqual(
			getMarkersForDay(
				[
					task({ title: "created-only", created: "2027-01-05" }),
					task({ title: "done", due: "2027-01-05", completed: true }),
				],
				"2027-01-05",
				today,
			),
			[],
		);
	});

	it("uses one blue dot per open load when nothing is overdue", () => {
		assert.deepEqual(
			getMarkersForDay(
				[
					task({ title: "a", due: "2027-01-05" }),
					task({ title: "b", scheduled: "2027-01-05" }),
				],
				"2027-01-05",
				today,
			),
			["due", "due"],
		);
	});

	it("paints the whole day red when any open load is overdue, and counts tasks", () => {
		assert.deepEqual(
			getMarkersForDay(
				[
					task({ title: "late", due: "2027-01-01" }),
					task({ title: "plan", scheduled: "2027-01-01" }),
					task({ title: "also-late", due: "2027-01-01" }),
				],
				"2027-01-01",
				today,
			),
			["overdue", "overdue", "overdue"],
		);
		assert.deepEqual(
			getMarkersForDay(
				[task({ title: "scheduled-but-due-earlier", due: "2027-01-01", scheduled: "2027-01-05" })],
				"2027-01-05",
				today,
			),
			["overdue"],
		);
	});

	it("caps dots at CALENDAR_DAY_MARKER_CAP meaning that many or more", () => {
		const many = Array.from({ length: CALENDAR_DAY_MARKER_CAP + 2 }, (_, i) =>
			task({ title: `t${i}`, due: "2027-01-05" }),
		);
		assert.deepEqual(
			getMarkersForDay(many, "2027-01-05", today),
			Array.from({ length: CALENDAR_DAY_MARKER_CAP }, () => "due"),
		);
	});

	it("counts a task once when both due and scheduled fall on the same day", () => {
		assert.deepEqual(
			getMarkersForDay(
				[task({ title: "both", due: "2027-01-05", scheduled: "2027-01-05" })],
				"2027-01-05",
				today,
			),
			["due"],
		);
	});

	it("keeps completed tasks dark (no green / no leftover dots)", () => {
		assert.deepEqual(
			getMarkersForDay(
				[task({ title: "done", due: "2027-01-01", completed: true })],
				"2027-01-01",
				today,
			),
			[],
		);
	});
});
