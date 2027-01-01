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
import type {
	EffectiveLicenseState,
	LicenseInfo,
	LicensedProduct,
} from "./types/license";
import { resolveLocale, t as translate, type MessageKey } from "./i18n";
import { bindRuntimeTranslate } from "./i18n/runtime-t";
import { bindLicenseI18n } from "./utils/license-i18n";
import { toLocalDateKey } from "./utils/dates";
import { TaskIndex } from "./services/task-index";
import { MyDayStore } from "./services/my-day-store";
import { applyTaskIdRemaps } from "./services/apply-task-id-remaps";
import { TodoSidebarView, TODO_SIDEBAR_VIEW_TYPE } from "./views/TodoSidebarView";
import { TodoSettingTab } from "./settings/TodoSettingTab";
import { vaultStorage } from "./utils/vault-local-storage";
import { licenseManager } from "./utils/licenseManager";
import {
	getLegacyPrimaryLicense,
	LICENSED_PRODUCTS,
	normalizeLicenseStore,
	resolveEffectiveLicenseState,
} from "./utils/license-state";
import { getInheritedLicensesFromWeaveSeries } from "./utils/plugin-access";
import { registerLicenseSyncBridge } from "./utils/license-sync-bridge";
import { PremiumFeatureGuard } from "./services/premium/PremiumFeatureGuard";
import {
	emitTodoPremiumUiStateChanged,
} from "./services/premium/todo-premium";
import { registerTodoPremiumFeaturePreviewHost } from "./services/premium/todo-premium-preview-ui";
import { maybeShowSponsorNicknamePrompt } from "./modals/SponsorNicknamePromptModal";
import { reconcilePluginLicenses } from "./utils/plugin-license";
import {
	bindTaskCompleteSoundEnabled,
	disposeTaskCompleteSound,
	warmTaskCompleteSound,
} from "./ui/task-complete-sound";

export default class TodoPlugin extends Plugin {
	data: TodoPluginData = createDefaultData(toLocalDateKey());
	/** Same object as `data.settings` — required by ported license helpers. */
	settings: TodoPluginData["settings"] = this.data.settings;
	taskIndex = new TaskIndex(this.app);
	myDay = new MyDayStore(this.data);
	/** Paths with in-flight local UI writes — vault modify should remap but not re-emit. */
	private localWritePaths = new Map<string, number>();

	async onload(): Promise<void> {
		await this.loadPluginData();
		bindTaskCompleteSoundEnabled(
			() => this.data.settings.enableTaskCompleteSound === true,
		);
		warmTaskCompleteSound();
		bindRuntimeTranslate((key, vars) => this.t(key, vars));
		bindLicenseI18n((key, vars) => {
			try {
				return this.t(key as MessageKey, vars);
			} catch {
				return key;
			}
		});
		this.taskIndex.setExcludeFolders(this.data.settings.excludeFolders);

		vaultStorage.setPersister({
			getKv: () => ({ ...(this.data.localKv ?? {}) }),
			replaceKv: async (entries) => {
				this.data.localKv = { ...entries };
				await this.savePluginData();
			},
		});
		await vaultStorage.initialize(this.app);
		licenseManager.initializeCloud(this.app);

		this.syncLicenseSettings();
		PremiumFeatureGuard.getInstance().setPremiumFeaturesPreview(
			this.data.settings.showPremiumFeaturePreview !== false,
		);
		await PremiumFeatureGuard.getInstance().initializeForProduct({
			product: this.getLicensedProductId(),
			localLicenses: this.getLocalLicenses(),
			inheritedLicenses: this.getInheritedLicenses(),
		});
		await reconcilePluginLicenses(this);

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

		this.register(
			registerLicenseSyncBridge(this, this, { debounceMs: 120 }),
		);
		this.register(
			registerTodoPremiumFeaturePreviewHost(this.app, () => {
				const setting = (
					this.app as unknown as {
						setting?: {
							open?: () => void;
							openTabById?: (id: string) => void;
						};
					}
				).setting;
				setting?.open?.();
				setting?.openTabById?.(this.manifest.id);
			}),
		);

		this.app.workspace.onLayoutReady(() => {
			void this.bootstrapIndex();
			void maybeShowSponsorNicknamePrompt(this);
		});
	}

	onunload(): void {
		disposeTaskCompleteSound();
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

	getLicensedProductId(): LicensedProduct {
		return LICENSED_PRODUCTS.TODO;
	}

	getLocalLicenses(): LicenseInfo[] {
		if (!this.data.settings.licenseState || typeof this.data.settings.licenseState !== "object") {
			this.data.settings.licenseState = { localLicenses: [] };
		}
		if (!Array.isArray(this.data.settings.licenseState.localLicenses)) {
			this.data.settings.licenseState.localLicenses = [];
		}
		return this.data.settings.licenseState.localLicenses;
	}

	getInheritedLicenses(): LicenseInfo[] {
		if (this.data.settings.allowInheritedLicenses === false) {
			return [];
		}
		return getInheritedLicensesFromWeaveSeries(this.app);
	}

	getEffectiveLicenseState(): EffectiveLicenseState {
		return resolveEffectiveLicenseState({
			product: this.getLicensedProductId(),
			localLicenses: this.getLocalLicenses(),
			inheritedLicenses: this.getInheritedLicenses(),
		});
	}

	async persistLicenseSettings(): Promise<void> {
		this.syncLicenseSettings();
		await this.savePluginData();
		PremiumFeatureGuard.getInstance().applyResolvedLicenses({
			product: this.getLicensedProductId(),
			localLicenses: this.getLocalLicenses(),
			inheritedLicenses: this.getInheritedLicenses(),
		});
		emitTodoPremiumUiStateChanged();
	}

	async refreshPremiumState(forceCloud = false): Promise<void> {
		this.syncLicenseSettings();
		if (forceCloud) {
			await PremiumFeatureGuard.getInstance().updateLicenseState({
				product: this.getLicensedProductId(),
				localLicenses: this.getLocalLicenses(),
				inheritedLicenses: this.getInheritedLicenses(),
				forceCloudValidation: true,
			});
		} else {
			PremiumFeatureGuard.getInstance().applyResolvedLicenses({
				product: this.getLicensedProductId(),
				localLicenses: this.getLocalLicenses(),
				inheritedLicenses: this.getInheritedLicenses(),
			});
		}
		await this.savePluginData();
		emitTodoPremiumUiStateChanged();
	}

	/** Alias used by ported license helpers. */
	async saveSettings(): Promise<void> {
		await this.persistLicenseSettings();
	}

	private syncLicenseSettings(): boolean {
		const previousSnapshot = JSON.stringify({
			license: this.data.settings.license,
			licenseState: this.data.settings.licenseState,
		});
		const normalizedStore = normalizeLicenseStore(
			this.data.settings.license,
			this.data.settings.licenseState,
		);
		this.data.settings.licenseState = normalizedStore;
		this.data.settings.license = getLegacyPrimaryLicense(normalizedStore.localLicenses);
		const nextSnapshot = JSON.stringify({
			license: this.data.settings.license,
			licenseState: this.data.settings.licenseState,
		});
		return previousSnapshot !== nextSnapshot;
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

		const localKv =
			loaded?.localKv && typeof loaded.localKv === "object"
				? Object.fromEntries(
						Object.entries(loaded.localKv).filter(
							(entry): entry is [string, string] =>
								typeof entry[0] === "string" && typeof entry[1] === "string",
						),
					)
				: {};

		this.data = {
			...createDefaultData(today),
			...(loaded ?? {}),
			settings,
			myDayDate: loaded?.myDayDate ?? today,
			myDayIds: Array.isArray(loaded?.myDayIds) ? loaded.myDayIds : [],
			myDayDismissedIds: Array.isArray(loaded?.myDayDismissedIds)
				? loaded.myDayDismissedIds.filter(
						(id): id is string => typeof id === "string" && id.trim().length > 0,
					)
				: [],
			lastTab,
			localKv,
		};
		this.settings = this.data.settings;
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
