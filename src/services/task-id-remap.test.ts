import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { ParsedTask } from "../types";
import { buildIdRemap } from "./task-id-remap";

function task(partial: Partial<ParsedTask> & Pick<ParsedTask, "id" | "path" | "line" | "title">): ParsedTask {
	return {
		raw: partial.raw ?? `- [ ] ${partial.title}`,
		indent: partial.indent ?? 0,
		depth: partial.depth ?? 0,
		parentId: partial.parentId ?? null,
		childIds: partial.childIds ?? [],
		completed: partial.completed ?? false,
		due: partial.due ?? null,
		dueTime: null,
		scheduled: partial.scheduled ?? null,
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

describe("buildIdRemap", () => {
	it("pairs by line when due fingerprint changes", () => {
		const previous = [
			task({
				id: "a.md::0::Buy milk::2026-01-01::",
				path: "a.md",
				line: 0,
				title: "Buy milk",
				due: "2026-01-01",
			}),
		];
		const next = [
			task({
				id: "a.md::0::Buy milk::2026-01-02::",
				path: "a.md",
				line: 0,
				title: "Buy milk",
				due: "2026-01-02",
			}),
		];
		const remaps = buildIdRemap(previous, next);
		assert.equal(remaps.get(previous[0]!.id), next[0]!.id);
	});

	it("pairs by line across rename (path change)", () => {
		const previous = [
			task({
				id: "old.md::1::Task:::",
				path: "old.md",
				line: 1,
				title: "Task",
			}),
		];
		const next = [
			task({
				id: "new.md::1::Task:::",
				path: "new.md",
				line: 1,
				title: "Task",
			}),
		];
		const remaps = buildIdRemap(previous, next);
		assert.equal(remaps.get(previous[0]!.id), next[0]!.id);
	});

	it("preserves identity across insert line drift via content match", () => {
		const previous = [
			task({ id: "a.md::0::Alpha:::", path: "a.md", line: 0, title: "Alpha" }),
			task({ id: "a.md::1::Beta:::", path: "a.md", line: 1, title: "Beta" }),
		];
		const next = [
			task({ id: "a.md::0::NEW:::", path: "a.md", line: 0, title: "NEW" }),
			task({ id: "a.md::1::Alpha:::", path: "a.md", line: 1, title: "Alpha" }),
			task({ id: "a.md::2::Beta:::", path: "a.md", line: 2, title: "Beta" }),
		];
		const remaps = buildIdRemap(previous, next);
		assert.equal(remaps.get(previous[0]!.id), next[1]!.id);
		assert.equal(remaps.get(previous[1]!.id), next[2]!.id);
	});
});
