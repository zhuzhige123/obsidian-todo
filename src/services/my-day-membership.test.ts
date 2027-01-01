import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ParsedTask } from "../types";
import { resolveMyDayTasks } from "./my-day-membership";

function task(partial: Partial<ParsedTask> & Pick<ParsedTask, "id" | "title">): ParsedTask {
	return {
		path: "a.md",
		line: 1,
		raw: "- [ ] x",
		indent: 0,
		depth: 0,
		parentId: null,
		childIds: [],
		completed: false,
		due: null,
		dueTime: null,
		scheduled: null,
		created: null,
		doneDate: null,
		priority: null,
		recurring: false,
		hasDescription: false,
		images: [],
		tags: [],
		...partial,
	};
}

describe("resolveMyDayTasks", () => {
	it("auto-includes incomplete tasks due today", () => {
		const today = "2027-01-01";
		const tasks = [
			task({ id: "due", title: "Due today", due: today }),
			task({ id: "later", title: "Later", due: "2027-01-02" }),
			task({ id: "done", title: "Done", due: today, completed: true }),
		];
		const resolved = resolveMyDayTasks(tasks, today, [], []);
		assert.deepEqual(
			resolved.map((item) => item.id),
			["due"],
		);
	});

	it("keeps manual pins that are not due today", () => {
		const today = "2027-01-01";
		const tasks = [
			task({ id: "pin", title: "Pinned", due: null }),
			task({ id: "due", title: "Due", due: today }),
		];
		const resolved = resolveMyDayTasks(tasks, today, ["pin"], []);
		assert.deepEqual(
			resolved.map((item) => item.id),
			["due", "pin"],
		);
	});

	it("honors same-day dismissals for due-today tasks", () => {
		const today = "2027-01-01";
		const tasks = [task({ id: "due", title: "Due", due: today })];
		const resolved = resolveMyDayTasks(tasks, today, ["due"], ["due"]);
		assert.deepEqual(resolved, []);
	});
});
