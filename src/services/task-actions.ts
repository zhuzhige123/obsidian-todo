import type { App } from "obsidian";
import { Notice, TFile } from "obsidian";
import { TASK_MAX_DEPTH } from "../constants";
import type { ParsedTask } from "../types";
import type { MessageKey } from "../i18n";
import { rt } from "../i18n/runtime-t";
import type { TaskPriority } from "../types";
import {
	applyDueAndRecurrenceToTaskLine,
	applyPriorityToTaskLine,
	applyTitleToTaskLine,
	buildNextOccurrenceLine,
	buildTaskMarkdownLine,
	childIndentPrefix,
	lineIndentPrefix,
	shiftLineIndent,
	toggleTaskLineCompleted,
} from "./task-parser";
import { collectDescendantIds } from "./task-tree";
import { toLocalDateKey } from "../utils/dates";

export type SetTaskCompletedResult = {
	ok: boolean;
	/** True when at least one next 🔁 occurrence was inserted. */
	spawnedNext: boolean;
	/** New occurrence lines keyed by the completed source task id (My Day pins). */
	spawnedInserts: Array<{ sourceId: string; line: number }>;
};

export type TaskWriteResult = { line: number; path: string };

type CompletionLinkOptions = {
	linkParentChild?: boolean;
	fileTasks?: ParsedTask[];
};

type CompletionWritePlan = {
	intended: Map<number, boolean>;
	spawnPlan: Array<{ source: ParsedTask; nextLine: string }>;
};

function notice(key: MessageKey): void {
	new Notice(rt(key));
}

function applyCompletedMarkers(line: string, completed: boolean): string {
	let next = toggleTaskLineCompleted(line, completed);
	if (completed && !/✅\s*\d{4}-\d{2}-\d{2}/.test(next)) {
		next = `${next.trimEnd()} ✅ ${toLocalDateKey()}`;
	}
	if (!completed) {
		next = next.replace(/\s*✅\s*\d{4}-\d{2}-\d{2}/, "");
	}
	return next;
}

/**
 * Plan checkbox rollup + 🔁 next-occurrence inserts.
 * Returns null when completing would break a recurrence chain (notice already shown).
 */
function buildCompletionWritePlan(
	task: ParsedTask,
	completed: boolean,
	options?: CompletionLinkOptions,
): CompletionWritePlan | null {
	const link = options?.linkParentChild === true;
	const fileTasks = options?.fileTasks ?? [];
	const byId = new Map(fileTasks.map((t) => [t.id, t]));
	const byLine = new Map(fileTasks.map((t) => [t.line, t]));

	const intended = new Map<number, boolean>();
	const mark = (t: ParsedTask, value: boolean): void => {
		intended.set(t.line, value);
	};

	mark(task, completed);
	if (link && fileTasks.length) {
		for (const id of collectDescendantIds(task, byId)) {
			const child = byId.get(id);
			if (child) mark(child, completed);
		}

		const isComplete = (t: ParsedTask): boolean =>
			intended.has(t.line) ? Boolean(intended.get(t.line)) : t.completed;

		let parentId = task.parentId;
		while (parentId) {
			const parent = byId.get(parentId);
			if (!parent) break;
			const kids = parent.childIds
				.map((id) => byId.get(id))
				.filter((c): c is ParsedTask => !!c);
			if (kids.length && kids.every(isComplete)) mark(parent, true);
			else mark(parent, false);
			parentId = parent.parentId;
		}
	}

	const spawnPlan: Array<{ source: ParsedTask; nextLine: string }> = [];
	if (completed) {
		for (const [line, value] of intended) {
			if (!value) continue;
			const source = byLine.get(line);
			if (!source || source.completed) continue;
			if (source.recurrenceRule == null || source.recurrenceRule === "") continue;
			const nextLine = buildNextOccurrenceLine(source);
			if (!nextLine) {
				notice("noticeRecurrenceAdvanceFailed");
				return null;
			}
			spawnPlan.push({ source, nextLine });
		}
	}

	return { intended, spawnPlan };
}

/**
 * Preflight before optimistic UI: completing must not abort mid-write on 🔁.
 * Shows the same notice as the write path when advance fails.
 */
export function canCompleteWithRecurrenceSpawns(
	task: ParsedTask,
	completed: boolean,
	options?: CompletionLinkOptions,
): boolean {
	if (!completed) return true;
	return buildCompletionWritePlan(task, completed, options) !== null;
}

async function writeInsert(
	app: App,
	path: string,
	insertAfterLine: number,
	newLine: string,
): Promise<TaskWriteResult | null> {
	const abstract = app.vault.getAbstractFileByPath(path);
	if (!(abstract instanceof TFile)) {
		notice("noticeFileMissing");
		return null;
	}
	let writtenAt = insertAfterLine + 1;
	try {
		await app.vault.process(abstract, (content) => {
			const lines = content.split(/\r?\n/);
			const at = Math.min(Math.max(insertAfterLine + 1, 0), lines.length);
			writtenAt = at;
			lines.splice(at, 0, newLine);
			return lines.join("\n");
		});
		return { line: writtenAt, path };
	} catch (error) {
		console.error(error);
		return null;
	}
}

export async function setTaskCompleted(
	app: App,
	task: ParsedTask,
	completed: boolean,
	options?: CompletionLinkOptions,
): Promise<SetTaskCompletedResult> {
	const fail = (): SetTaskCompletedResult => ({
		ok: false,
		spawnedNext: false,
		spawnedInserts: [],
	});

	const abstract = app.vault.getAbstractFileByPath(task.path);
	if (!(abstract instanceof TFile)) {
		notice("noticeFileMissing");
		return fail();
	}

	/*
	 * Plan 🔁 spawns before writing. Include rollup-completed ancestors, not
	 * only the clicked row. Abort if any newly-completed recurring task cannot
	 * advance (sidebar bypasses the Tasks editor hook).
	 */
	const plan = buildCompletionWritePlan(task, completed, options);
	if (!plan) return fail();
	const { intended, spawnPlan } = plan;

	let spawnedNext = false;
	const spawnedInserts: Array<{ sourceId: string; line: number }> = [];

	try {
		await app.vault.process(abstract, (content) => {
			const lines = content.split(/\r?\n/);

			for (const [line, value] of intended) {
				if (line < 0 || line >= lines.length) continue;
				lines[line] = applyCompletedMarkers(lines[line] ?? "", value);
			}

			/* Highest line first so earlier inserts do not shift later targets. */
			spawnPlan.sort((a, b) => b.source.line - a.source.line);
			for (const item of spawnPlan) {
				const at = item.source.line;
				if (at < 0 || at > lines.length) continue;
				lines.splice(at, 0, item.nextLine);
				spawnedNext = true;
			}
			/*
			 * After descending inserts, spawn for original line L lands at
			 * L + (number of spawns with a lower source line).
			 */
			for (const item of spawnPlan) {
				let at = item.source.line;
				for (const other of spawnPlan) {
					if (other.source.line < item.source.line) at += 1;
				}
				spawnedInserts.push({ sourceId: item.source.id, line: at });
			}

			return lines.join("\n");
		});
		return { ok: true, spawnedNext, spawnedInserts };
	} catch (error) {
		console.error(error);
		notice("noticeCompleteFailed");
		return fail();
	}
}

/** Insert a child task under `parent` (after its last descendant). */
export async function insertSubtask(
	app: App,
	parent: ParsedTask,
	title: string,
	fileTasks: ParsedTask[],
	due: string | null = null,
	dueTime: string | null = null,
): Promise<TaskWriteResult | null> {
	const trimmed = title.trim();
	if (!trimmed) {
		notice("noticeSubtaskTitleEmpty");
		return null;
	}
	if (parent.depth >= TASK_MAX_DEPTH) {
		notice("noticeMaxNesting");
		return null;
	}

	const byId = new Map(fileTasks.map((t) => [t.id, t]));
	const descendants = collectDescendantIds(parent, byId)
		.map((id) => byId.get(id))
		.filter((t): t is ParsedTask => !!t);
	const insertAfterLine =
		descendants.length > 0
			? Math.max(...descendants.map((t) => t.line))
			: parent.line;

	const newLine = buildTaskMarkdownLine(
		childIndentPrefix(parent.raw),
		trimmed,
		due,
		dueTime,
	);
	const result = await writeInsert(app, parent.path, insertAfterLine, newLine);
	if (!result) notice("noticeInsertSubtaskFailed");
	return result;
}

/** Insert a sibling task after `anchor` (and its descendants), same indent. */
export async function insertSiblingTask(
	app: App,
	anchor: ParsedTask,
	title: string,
	fileTasks: ParsedTask[],
	due: string | null = null,
	dueTime: string | null = null,
): Promise<TaskWriteResult | null> {
	const trimmed = title.trim();
	if (!trimmed) {
		notice("noticeTaskTitleEmpty");
		return null;
	}

	const byId = new Map(fileTasks.map((t) => [t.id, t]));
	const descendants = collectDescendantIds(anchor, byId)
		.map((id) => byId.get(id))
		.filter((t): t is ParsedTask => !!t);
	const insertAfterLine =
		descendants.length > 0
			? Math.max(...descendants.map((t) => t.line))
			: anchor.line;

	const newLine = buildTaskMarkdownLine(
		lineIndentPrefix(anchor.raw),
		trimmed,
		due,
		dueTime,
	);
	const result = await writeInsert(app, anchor.path, insertAfterLine, newLine);
	if (!result) notice("noticeInsertTaskFailed");
	return result;
}

/** Insert a root-level task at the end of the file’s existing tasks (or EOF). */
export async function insertRootTask(
	app: App,
	path: string,
	title: string,
	fileTasks: ParsedTask[],
	due: string | null = null,
	dueTime: string | null = null,
): Promise<TaskWriteResult | null> {
	const trimmed = title.trim();
	if (!trimmed) {
		notice("noticeTaskTitleEmpty");
		return null;
	}

	const sameFile = fileTasks.filter((t) => t.path === path);
	const insertAfterLine =
		sameFile.length > 0 ? Math.max(...sameFile.map((t) => t.line)) : -1;
	const newLine = buildTaskMarkdownLine("", trimmed, due, dueTime);
	const result = await writeInsert(app, path, insertAfterLine, newLine);
	if (!result) notice("noticeInsertTaskFailed");
	return result;
}

/** Replace the visible title on an existing task line (keeps Tasks fields / tags). */
export async function setTaskTitle(
	app: App,
	task: ParsedTask,
	title: string,
): Promise<boolean> {
	const trimmed = title.trim().replace(/\s+/g, " ");
	if (!trimmed) {
		notice("noticeTaskTitleEmpty");
		return false;
	}
	if (trimmed === task.title) return true;
	const abstract = app.vault.getAbstractFileByPath(task.path);
	if (!(abstract instanceof TFile)) {
		notice("noticeFileMissing");
		return false;
	}
	try {
		await app.vault.process(abstract, (content) => {
			const lines = content.split(/\r?\n/);
			if (task.line < 0 || task.line >= lines.length) return content;
			lines[task.line] = applyTitleToTaskLine(lines[task.line] ?? "", trimmed);
			return lines.join("\n");
		});
		return true;
	} catch (error) {
		console.error(error);
		notice("noticeTitleFailed");
		return false;
	}
}

/** Update 📅 due (+ optional time) and 🔁 recurrence on an existing task line. */
export async function setTaskDue(
	app: App,
	task: ParsedTask,
	due: string | null,
	dueTime: string | null = null,
	recurrenceRule: string | null = null,
): Promise<boolean> {
	const abstract = app.vault.getAbstractFileByPath(task.path);
	if (!(abstract instanceof TFile)) {
		notice("noticeFileMissing");
		return false;
	}
	try {
		await app.vault.process(abstract, (content) => {
			const lines = content.split(/\r?\n/);
			if (task.line < 0 || task.line >= lines.length) return content;
			lines[task.line] = applyDueAndRecurrenceToTaskLine(
				lines[task.line] ?? "",
				due,
				dueTime,
				recurrenceRule,
			);
			return lines.join("\n");
		});
		return true;
	} catch (error) {
		console.error(error);
		notice("noticeDueFailed");
		return false;
	}
}

/** Replace Tasks priority emoji on an existing task line (strip-then-write). */
export async function setTaskPriority(
	app: App,
	task: ParsedTask,
	priority: TaskPriority,
): Promise<boolean> {
	const abstract = app.vault.getAbstractFileByPath(task.path);
	if (!(abstract instanceof TFile)) {
		notice("noticeFileMissing");
		return false;
	}
	try {
		await app.vault.process(abstract, (content) => {
			const lines = content.split(/\r?\n/);
			if (task.line < 0 || task.line >= lines.length) return content;
			lines[task.line] = applyPriorityToTaskLine(lines[task.line] ?? "", priority);
			return lines.join("\n");
		});
		return true;
	} catch (error) {
		console.error(error);
		notice("noticePriorityFailed");
		return false;
	}
}

/**
 * Delete a task line and its nested descendants from the note.
 * Returns deleted task ids (self + descendants) on success.
 */
export async function deleteTask(
	app: App,
	task: ParsedTask,
	fileTasks: ParsedTask[],
): Promise<string[] | null> {
	const abstract = app.vault.getAbstractFileByPath(task.path);
	if (!(abstract instanceof TFile)) {
		notice("noticeFileMissing");
		return null;
	}
	const byId = new Map(fileTasks.map((t) => [t.id, t]));
	const deletedIds = [task.id, ...collectDescendantIds(task, byId)];
	const linesToDelete = new Set<number>();
	for (const id of deletedIds) {
		const node = byId.get(id);
		if (node && node.line >= 0) linesToDelete.add(node.line);
	}
	if (!linesToDelete.size) {
		notice("noticeDeleteFailed");
		return null;
	}
	try {
		await app.vault.process(abstract, (content) => {
			const lines = content.split(/\r?\n/);
			const ordered = [...linesToDelete].sort((a, b) => b - a);
			for (const line of ordered) {
				if (line >= 0 && line < lines.length) lines.splice(line, 1);
			}
			return lines.join("\n");
		});
		return deletedIds;
	} catch (error) {
		console.error(error);
		notice("noticeDeleteFailed");
		return null;
	}
}

function previousSibling(
	task: ParsedTask,
	fileTasks: ParsedTask[],
): ParsedTask | null {
	const byId = new Map(fileTasks.map((t) => [t.id, t]));
	if (task.parentId) {
		const parent = byId.get(task.parentId);
		if (!parent) return null;
		const idx = parent.childIds.indexOf(task.id);
		if (idx <= 0) return null;
		const prevId = parent.childIds[idx - 1];
		return prevId ? (byId.get(prevId) ?? null) : null;
	}
	const roots = fileTasks
		.filter((t) => !t.parentId)
		.slice()
		.sort((a, b) => a.line - b.line);
	const idx = roots.findIndex((t) => t.id === task.id);
	if (idx <= 0) return null;
	return roots[idx - 1] ?? null;
}

/** Tab: nest under the previous sibling. */
export async function indentTask(
	app: App,
	task: ParsedTask,
	fileTasks: ParsedTask[],
): Promise<boolean> {
	if (task.depth >= TASK_MAX_DEPTH) {
		notice("noticeMaxNesting");
		return false;
	}
	const prev = previousSibling(task, fileTasks);
	if (!prev) return false;

	const abstract = app.vault.getAbstractFileByPath(task.path);
	if (!(abstract instanceof TFile)) {
		notice("noticeFileMissing");
		return false;
	}

	const byId = new Map(fileTasks.map((t) => [t.id, t]));
	const block = [task, ...collectDescendantIds(task, byId).map((id) => byId.get(id)).filter((t): t is ParsedTask => !!t)];
	const delta = 2;

	try {
		await app.vault.process(abstract, (content) => {
			const lines = content.split(/\r?\n/);
			for (const t of block) {
				if (t.line < 0 || t.line >= lines.length) continue;
				lines[t.line] = shiftLineIndent(lines[t.line] ?? "", delta);
			}
			return lines.join("\n");
		});
		return true;
	} catch (error) {
		console.error(error);
		notice("noticeIndentFailed");
		return false;
	}
}

/** Shift+Tab: promote one level (become sibling of current parent). */
export async function outdentTask(
	app: App,
	task: ParsedTask,
	fileTasks: ParsedTask[],
): Promise<boolean> {
	if (!task.parentId || task.indent <= 0) return false;

	const abstract = app.vault.getAbstractFileByPath(task.path);
	if (!(abstract instanceof TFile)) {
		notice("noticeFileMissing");
		return false;
	}

	const byId = new Map(fileTasks.map((t) => [t.id, t]));
	const parent = byId.get(task.parentId);
	if (!parent) return false;

	const delta = parent.indent - task.indent;
	if (delta >= 0) return false;

	const block = [task, ...collectDescendantIds(task, byId).map((id) => byId.get(id)).filter((t): t is ParsedTask => !!t)];

	try {
		await app.vault.process(abstract, (content) => {
			const lines = content.split(/\r?\n/);
			for (const t of block) {
				if (t.line < 0 || t.line >= lines.length) continue;
				lines[t.line] = shiftLineIndent(lines[t.line] ?? "", delta);
			}
			return lines.join("\n");
		});
		return true;
	} catch (error) {
		console.error(error);
		notice("noticeOutdentFailed");
		return false;
	}
}
