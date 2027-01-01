import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ParsedTask } from "../types";
import {
	expandMyDayVisibleTasks,
	resolveMyDayTasks,
} from "./my-day-membership";
import { buildTaskTree } from "./task-tree";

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
		recurrenceRule: null,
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

describe("expandMyDayVisibleTasks", () => {
	it("expands incomplete children under a pinned parent without pinning them", () => {
		const parent = task({
			id: "p",
			title: "Parent",
			line: 0,
			childIds: ["c1", "c2"],
		});
		const childOpen = task({
			id: "c1",
			title: "Child open",
			line: 1,
			indent: 2,
			depth: 1,
			parentId: "p",
		});
		const childDone = task({
			id: "c2",
			title: "Child done",
			line: 2,
			indent: 2,
			depth: 1,
			parentId: "p",
			completed: true,
		});
		const all = [parent, childOpen, childDone];
		const members = resolveMyDayTasks(all, "2027-01-01", ["p"], []);
		const visible = expandMyDayVisibleTasks(members, all, []);
		assert.deepEqual(
			visible.map((item) => item.id).sort(),
			["c1", "p"],
		);
		const roots = buildTaskTree(visible, { linkParentChild: true });
		assert.equal(roots.length, 1);
		assert.equal(roots[0]?.task.id, "p");
		assert.deepEqual(
			roots[0]?.children.map((node) => node.task.id),
			["c1"],
		);
	});

	it("keeps child-only members as roots without pulling the parent", () => {
		const parent = task({
			id: "p",
			title: "Parent",
			line: 0,
			childIds: ["c1"],
		});
		const child = task({
			id: "c1",
			title: "Child",
			line: 1,
			indent: 2,
			depth: 1,
			parentId: "p",
		});
		const all = [parent, child];
		const members = resolveMyDayTasks(all, "2027-01-01", ["c1"], []);
		const visible = expandMyDayVisibleTasks(members, all, []);
		assert.deepEqual(
			visible.map((item) => item.id),
			["c1"],
		);
		const roots = buildTaskTree(visible, { linkParentChild: true });
		assert.equal(roots.length, 1);
		assert.equal(roots[0]?.task.id, "c1");
		assert.equal(roots[0]?.displayDepth, 0);
	});

	it("dedupes when parent and child are both members", () => {
		const parent = task({
			id: "p",
			title: "Parent",
			line: 0,
			due: "2027-01-01",
			childIds: ["c1"],
		});
		const child = task({
			id: "c1",
			title: "Child",
			line: 1,
			indent: 2,
			depth: 1,
			parentId: "p",
			due: "2027-01-01",
		});
		const all = [parent, child];
		const members = resolveMyDayTasks(all, "2027-01-01", [], []);
		const visible = expandMyDayVisibleTasks(members, all, []);
		assert.deepEqual(
			visible.map((item) => item.id).sort(),
			["c1", "p"],
		);
		const roots = buildTaskTree(visible, { linkParentChild: true });
		assert.equal(roots.length, 1);
		assert.equal(roots[0]?.children.length, 1);
	});

	it("honors dismissals on expanded descendants", () => {
		const parent = task({
			id: "p",
			title: "Parent",
			line: 0,
			childIds: ["c1"],
		});
		const child = task({
			id: "c1",
			title: "Child",
			line: 1,
			indent: 2,
			depth: 1,
			parentId: "p",
		});
		const all = [parent, child];
		const members = resolveMyDayTasks(all, "2027-01-01", ["p"], []);
		const visible = expandMyDayVisibleTasks(members, all, ["c1"]);
		assert.deepEqual(
			visible.map((item) => item.id),
			["p"],
		);
	});
});
