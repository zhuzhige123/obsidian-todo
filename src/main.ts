import {
	Plugin,
	TFile,
	type TAbstractFile,
} from "obsidian";
import {
	createDefaultData,
	isSidebarTab,
	normalizeSettings,
	type TodoPluginData,
} from "./types";
import { resolveLocale, t as translate, type MessageKey } from "./i18n";
import { bindRuntimeTranslate } from "./i18n/runtime-t";
import { toLocalDateKey } from "./utils/dates";
import { TaskIndex } from "./services/task-index";
import { MyDayStore } from "./services/my-day-store";
import { applyTaskIdRemaps } from "./services/apply-task-id-remaps";
import { TodoSidebarView, TODO_SIDEBAR_VIEW_TYPE } from "./views/TodoSidebarView";
import { TodoSettingTab } from "./settings/TodoSettingTab";

export default class TodoPlugin extends Plugin {
	data: TodoPluginData = createDefaultData(toLocalDateKey());
	taskIndex = new TaskIndex(this.app);
	myDay = new MyDayStore(this.data);
	/** Paths with in-flight local UI writes — vault modify should remap but not re-emit. */
	private localWritePaths = new Map<string, number>();

	async onload(): Promise<void> {
		await this.loadPluginData();
		bindRuntimeTranslate((key, vars) => this.t(key, vars));
		this.taskIndex.setExcludeFolders(this.data.settings.excludeFolders);

		this.registerView(
			TODO_SIDEBAR_VIEW_TYPE,
			(leaf) => new TodoSidebarView(leaf, this),
		);

		this.addSettingTab(new TodoSettingTab(this.app, this));

		this.addRibbonIcon("check-square", this.t("openSidebar"), () => {
			void this.activateSidebar();
		});

		this.addCommand({
			id: "open-sidebar",
			name: this.t("commandOpenSidebar"),
			callback: () => {
				void this.activateSidebar();
			},
		});

		this.registerEvent(
			this.app.vault.on("modify", (file) => {
				if (file instanceof TFile) void this.syncFileIndex(file);
			}),
		);
		this.registerEvent(
			this.app.vault.on("create", (file) => {
				if (file instanceof TFile) void this.syncFileIndex(file);
			}),
		);
		this.registerEvent(
			this.app.vault.on("delete", (file) => {
				this.taskIndex.removePath(file.path);
			}),
		);
		this.registerEvent(
			this.app.vault.on("rename", (file: TAbstractFile, oldPath: string) => {
				void (async () => {
					const remaps = await this.taskIndex.handleRename(file, oldPath);
					this.commitTaskIdRemaps(remaps);
					this.taskIndex.notifyChange();
				})();
			}),
		);

		this.app.workspace.onLayoutReady(() => {
			void this.bootstrapIndex();
		});
	}

	onunload(): void {
		// Views are detached by Obsidian.
	}

	t(key: MessageKey, vars?: Record<string, string | number>): string {
		return translate(resolveLocale(this.data.settings.locale), key, vars);
	}

	refreshOpenViews(): void {
		for (const leaf of this.app.workspace.getLeavesOfType(TODO_SIDEBAR_VIEW_TYPE)) {
			const view = leaf.view;
			if (view instanceof TodoSidebarView) view.reloadFromSettings();
		}
	}

	private async bootstrapIndex(): Promise<void> {
		window.setTimeout(() => {
			void this.taskIndex.rebuild();
		}, 0);
	}

	async loadPluginData(): Promise<void> {
		const loaded = (await this.loadData()) as Partial<TodoPluginData> | null;
		const today = toLocalDateKey();
		const settings = normalizeSettings(loaded?.settings);
		let lastTab: TodoPluginData["lastTab"] = isSidebarTab(loaded?.lastTab)
			? loaded.lastTab
			: "suggest";
		if (lastTab === "stats" && settings.showStatsTab === false) lastTab = "suggest";
		if (lastTab === "list" && settings.showListTab === false) lastTab = "suggest";

		this.data = {
			...createDefaultData(today),
			...(loaded ?? {}),
			settings,
			myDayDate: loaded?.myDayDate ?? today,
			myDayIds: Array.isArray(loaded?.myDayIds) ? loaded.myDayIds : [],
			lastTab,
		};
		/* Persist immediately when the calendar day rolled (cleared My Day). */
		if (this.myDay.replaceData(this.data)) {
			await this.savePluginData();
		}
	}

	async savePluginData(): Promise<void> {
		await this.saveData(this.data);
	}

	/** Keep My Day / session bindings aligned when task fingerprints change. */
	commitTaskIdRemaps(remaps: Map<string, string>): void {
		if (applyTaskIdRemaps(remaps, this.myDay)) {
			void this.savePluginData();
		}
	}

	/** Mark a path so the next vault→index sync remaps without notifying views. */
	markLocalWrite(path: string): void {
		this.localWritePaths.set(path, (this.localWritePaths.get(path) ?? 0) + 1);
	}

	/** Drop one pending local-write mark (e.g. write failed before vault modify). */
	unmarkLocalWrite(path: string): void {
		const pending = this.localWritePaths.get(path) ?? 0;
		if (pending <= 1) this.localWritePaths.delete(path);
		else this.localWritePaths.set(path, pending - 1);
	}

	/** Re-parse file, remap ids; skip notify when this is our own write echo. */
	async syncFileIndex(file: TFile): Promise<Map<string, string>> {
		const remaps = await this.taskIndex.refreshFile(file, { emit: false });
		this.commitTaskIdRemaps(remaps);
		const pending = this.localWritePaths.get(file.path) ?? 0;
		if (pending > 0) {
			if (pending === 1) this.localWritePaths.delete(file.path);
			else this.localWritePaths.set(file.path, pending - 1);
			return remaps;
		}
		this.taskIndex.notifyChange();
		return remaps;
	}

	async activateSidebar(): Promise<void> {
		const { workspace } = this.app;
		const existing = workspace.getLeavesOfType(TODO_SIDEBAR_VIEW_TYPE);
		const first = existing[0];
		if (first) {
			await workspace.revealLeaf(first);
			return;
		}
		const leaf = workspace.getRightLeaf(false) ?? workspace.getLeaf(true);
		await leaf.setViewState({ type: TODO_SIDEBAR_VIEW_TYPE, active: true });
		await workspace.revealLeaf(leaf);
	}
}
