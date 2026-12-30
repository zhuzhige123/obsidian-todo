import type { App, TAbstractFile } from "obsidian";
import { TFile } from "obsidian";
import type { ParsedTask } from "../types";
import { parseTasksInMarkdown } from "./task-parser";
import { buildIdRemap } from "./task-id-remap";
import { yieldToMainThread } from "../utils/yield-main";

const BATCH_SIZE = 24;

export type TaskIndexListener = () => void;

export class TaskIndex {
	private readonly app: App;
	private readonly tasksById = new Map<string, ParsedTask>();
	private readonly tasksByPath = new Map<string, ParsedTask[]>();
	private readonly listeners = new Set<TaskIndexListener>();
	private excludeFolders: string[] = [];
	private scanToken = 0;

	constructor(app: App) {
		this.app = app;
	}

	setExcludeFolders(folders: string[]): void {
		this.excludeFolders = folders.map((f) => f.replace(/\\/g, "/").replace(/\/$/, ""));
	}

	onChange(listener: TaskIndexListener): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	private emit(): void {
		for (const listener of this.listeners) listener();
	}

	/** Call after applying id remaps so listeners prune against fresh bindings. */
	notifyChange(): void {
		this.emit();
	}

	getAll(): ParsedTask[] {
		return [...this.tasksById.values()];
	}

	getById(id: string): ParsedTask | undefined {
		return this.tasksById.get(id);
	}

	getByPath(path: string): ParsedTask[] {
		return [...(this.tasksByPath.get(path) ?? [])];
	}

	/** Live id → task map for nest rollup across filtered views. */
	getByIdMap(): Map<string, ParsedTask> {
		return new Map(this.tasksById);
	}

	private isExcluded(path: string): boolean {
		const normalized = path.replace(/\\/g, "/");
		return this.excludeFolders.some(
			(folder) => normalized === folder || normalized.startsWith(`${folder}/`),
		);
	}

	async rebuild(): Promise<void> {
		const token = ++this.scanToken;
		const nextById = new Map<string, ParsedTask>();
		const nextByPath = new Map<string, ParsedTask[]>();

		const files = this.app.vault.getMarkdownFiles().filter((f) => !this.isExcluded(f.path));
		for (let i = 0; i < files.length; i++) {
			if (token !== this.scanToken) return;
			const file = files[i];
			if (!file) continue;
			try {
				const content = await this.app.vault.cachedRead(file);
				const tasks = parseTasksInMarkdown(file.path, content);
				if (tasks.length) {
					nextByPath.set(file.path, tasks);
					for (const task of tasks) nextById.set(task.id, task);
				}
			} catch {
				// Skip unreadable files; keep scanning.
			}
			if ((i + 1) % BATCH_SIZE === 0) await yieldToMainThread();
		}

		if (token !== this.scanToken) return;
		this.tasksById.clear();
		this.tasksByPath.clear();
		for (const [id, task] of nextById) this.tasksById.set(id, task);
		for (const [path, list] of nextByPath) this.tasksByPath.set(path, list);
		this.emit();
	}

	/**
	 * Re-parse one file into the index.
	 * Pass `{ emit: false }` after a local UI write so the sidebar can patch
	 * rows in place without a full re-render (avoids scroll jump).
	 * Returns old→new id remaps for fingerprint drift.
	 */
	async refreshFile(file: TFile, options?: { emit?: boolean }): Promise<Map<string, string>> {
		if (file.extension !== "md") return new Map();
		const shouldEmit = options?.emit !== false;
		if (this.isExcluded(file.path)) {
			this.removePath(file.path, shouldEmit);
			return new Map();
		}
		const previous = this.tasksByPath.get(file.path) ?? [];
		try {
			const content = await this.app.vault.cachedRead(file);
			const tasks = parseTasksInMarkdown(file.path, content);
			const remaps = buildIdRemap(previous, tasks);
			this.removePath(file.path, false);
			if (tasks.length) {
				this.tasksByPath.set(file.path, tasks);
				for (const task of tasks) this.tasksById.set(task.id, task);
			}
			if (shouldEmit) this.emit();
			return remaps;
		} catch {
			return new Map();
		}
	}

	removePath(path: string, emitChange = true): void {
		const existing = this.tasksByPath.get(path);
		if (!existing) return;
		for (const task of existing) this.tasksById.delete(task.id);
		this.tasksByPath.delete(path);
		if (emitChange) this.emit();
	}

	/**
	 * Rename: rebuild from old-path snapshot → new-path parse.
	 * Does not emit — caller must apply remaps then `notifyChange()`.
	 */
	async handleRename(file: TAbstractFile, oldPath: string): Promise<Map<string, string>> {
		if (!(file instanceof TFile) || file.extension !== "md") {
			this.removePath(oldPath);
			return new Map();
		}
		const previous = this.tasksByPath.get(oldPath) ?? [];
		this.removePath(oldPath, false);
		if (this.isExcluded(file.path)) {
			return new Map();
		}
		try {
			const content = await this.app.vault.cachedRead(file);
			const tasks = parseTasksInMarkdown(file.path, content);
			const remaps = buildIdRemap(previous, tasks);
			if (tasks.length) {
				this.tasksByPath.set(file.path, tasks);
				for (const task of tasks) this.tasksById.set(task.id, task);
			}
			return remaps;
		} catch {
			return new Map();
		}
	}

}
