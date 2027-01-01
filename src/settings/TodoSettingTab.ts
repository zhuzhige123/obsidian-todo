import { Notice, PluginSettingTab, Setting, setIcon, type App } from "obsidian";
import type TodoPlugin from "../main";
import { LOCALE_IDS, LOCALE_LABELS, type LocalePreference } from "../i18n";
import {
	FolderSuggest,
	commitExcludedFolder,
	resolveVaultFolder,
} from "../ui/folder-suggest";
import { applyObsidianTooltip } from "../utils/obsidian-tooltip";
import { renderAboutSettings } from "./todo-settings-about";
import { renderLicenseSettings } from "./todo-settings-license";
import {
	createPlainTabBar,
	createSettingsPanel,
	createSettingsRoot,
	type TodoSettingsTabId,
} from "./todo-settings-chrome";
import {
	hasTodoPremium,
	PREMIUM_FEATURES,
	requireTodoPremium,
} from "../services/premium/todo-premium-access";
import { playTaskCompleteSound } from "../ui/task-complete-sound";

export class TodoSettingTab extends PluginSettingTab {
	plugin: TodoPlugin;
	private activeTab: TodoSettingsTabId = "basic";

	constructor(app: App, plugin: TodoPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	/**
	 * Declared for Obsidian 1.13+ settings search lint.
	 * Empty array keeps the imperative `display()` path for complex folder UI.
	 */
	getSettingDefinitions(): [] {
		return [];
	}

	display(): void {
		this.renderSettings();
	}

	private renderSettings(): void {
		const { containerEl } = this;
		containerEl.empty();
		const t = (key: Parameters<TodoPlugin["t"]>[0], vars?: Record<string, string | number>) =>
			this.plugin.t(key, vars);

		const root = createSettingsRoot(containerEl);
		createPlainTabBar(root, {
			tabs: [
				{ id: "basic", label: t("settingsTabBasic") },
				{ id: "license", label: t("settingsTabLicense") },
				{ id: "about", label: t("settingsTabAbout") },
			],
			activeId: this.activeTab,
			onChange: (id) => {
				this.activeTab = id;
				this.renderSettings();
			},
		});

		const content = root.createDiv({ cls: "todo-settings-tab-panel" });
		if (this.activeTab === "about") {
			renderAboutSettings(content, this.plugin);
			return;
		}
		if (this.activeTab === "license") {
			renderLicenseSettings(content, this.plugin);
			return;
		}
		this.renderBasicSettings(content);
	}

	private renderBasicSettings(root: HTMLElement): void {
		const t = (key: Parameters<TodoPlugin["t"]>[0], vars?: Record<string, string | number>) =>
			this.plugin.t(key, vars);
		const settings = this.plugin.data.settings;

		const interfacePanel = createSettingsPanel(root, {
			title: t("settingsInterface"),
			accent: "cyan",
		});
		new Setting(interfacePanel.host)
			.setName(t("settingsLanguage"))
			.setDesc(t("settingsLanguageDesc"))
			.addDropdown((dropdown) => {
				dropdown.addOption("auto", t("settingsLanguageAuto"));
				for (const id of LOCALE_IDS) {
					dropdown.addOption(id, LOCALE_LABELS[id]);
				}
				dropdown.setValue(settings.locale);
				dropdown.onChange(async (value) => {
					settings.locale = value as LocalePreference;
					await this.plugin.savePluginData();
					this.plugin.refreshOpenViews();
					this.renderSettings();
				});
			});
		new Setting(interfacePanel.host)
			.setName(t("settingsPriorityDisplay"))
			.setDesc(t("settingsPriorityDisplayDesc"))
			.addDropdown((dropdown) => {
				dropdown.addOption("flag", t("settingsPriorityDisplayFlag"));
				dropdown.addOption("tasks", t("settingsPriorityDisplayTasks"));
				dropdown.setValue(settings.priorityDisplayMode);
				dropdown.onChange(async (value) => {
					settings.priorityDisplayMode =
						value === "tasks" ? "tasks" : "flag";
					await this.plugin.savePluginData();
					this.plugin.refreshOpenViews();
				});
			});
		const taskDetailDrawerSetting = new Setting(interfacePanel.host)
			.setName(t("settingsEnableTaskDetailDrawer"))
			.setDesc(t("settingsEnableTaskDetailDrawerDesc"))
			.addToggle((toggle) => {
				toggle.setValue(settings.enableTaskDetailDrawer === true);
				toggle.onChange(async (value) => {
					settings.enableTaskDetailDrawer = value;
					await this.plugin.savePluginData();
					this.plugin.refreshOpenViews();
				});
			});
		taskDetailDrawerSetting.nameEl.createSpan({
			cls: "todo-settings-experimental-badge",
			text: t("settingsExperimentalBadge"),
		});

		const nestPanel = createSettingsPanel(root, {
			title: t("settingsNestHeading"),
			accent: "purple",
		});
		new Setting(nestPanel.host)
			.setName(t("settingsParentChildCheckLink"))
			.setDesc(t("settingsParentChildCheckLinkDesc"))
			.addToggle((toggle) => {
				toggle.setValue(settings.parentChildCheckLink);
				toggle.onChange(async (value) => {
					settings.parentChildCheckLink = value;
					await this.plugin.savePluginData();
					this.plugin.refreshOpenViews();
				});
			});
		new Setting(nestPanel.host)
			.setName(t("settingsShowNestGuideLines"))
			.setDesc(t("settingsShowNestGuideLinesDesc"))
			.addToggle((toggle) => {
				toggle.setValue(settings.showNestGuideLines);
				toggle.onChange(async (value) => {
					settings.showNestGuideLines = value;
					await this.plugin.savePluginData();
					this.plugin.refreshOpenViews();
				});
			});
		const motionUnlocked = hasTodoPremium(
			this.app,
			PREMIUM_FEATURES.TASK_MOTION,
		);
		new Setting(nestPanel.host)
			.setName(
				motionUnlocked
					? t("settingsEnableTaskMotion")
					: `${t("settingsEnableTaskMotion")} (${t("premiumLockedHint")})`,
			)
			.setDesc(t("settingsEnableTaskMotionDesc"))
			.addToggle((toggle) => {
				toggle.setValue(motionUnlocked && settings.enableTaskMotion);
				toggle.onChange(async (value) => {
					if (value && !requireTodoPremium(this.app, PREMIUM_FEATURES.TASK_MOTION)) {
						this.renderSettings();
						return;
					}
					settings.enableTaskMotion = value;
					await this.plugin.savePluginData();
					this.plugin.refreshOpenViews();
					this.renderSettings();
				});
			});
		new Setting(nestPanel.host)
			.setName(t("settingsAutoCollapseOnParentComplete"))
			.setDesc(t("settingsAutoCollapseOnParentCompleteDesc"))
			.addToggle((toggle) => {
				toggle.setValue(
					motionUnlocked && settings.autoCollapseOnParentComplete,
				);
				toggle.setDisabled(!motionUnlocked || !settings.enableTaskMotion);
				toggle.onChange(async (value) => {
					if (!requireTodoPremium(this.app, PREMIUM_FEATURES.TASK_MOTION)) {
						this.renderSettings();
						return;
					}
					settings.autoCollapseOnParentComplete = value;
					await this.plugin.savePluginData();
				});
			});
		new Setting(nestPanel.host)
			.setName(t("settingsEnableTaskCompleteSound"))
			.setDesc(t("settingsEnableTaskCompleteSoundDesc"))
			.addToggle((toggle) => {
				toggle.setValue(settings.enableTaskCompleteSound === true);
				toggle.onChange(async (value) => {
					settings.enableTaskCompleteSound = value;
					await this.plugin.savePluginData();
				});
			})
			.addExtraButton((btn) => {
				btn.setIcon("play")
					.setTooltip(t("settingsTaskCompleteSoundPreview"))
					.onClick(() => {
						/* Preview ignores the toggle so users can audition while muted. */
						playTaskCompleteSound({ force: true });
					});
			});
		new Setting(nestPanel.host)
			.setName(t("settingsConfirmDeleteTask"))
			.setDesc(t("settingsConfirmDeleteTaskDesc"))
			.addToggle((toggle) => {
				toggle.setValue(settings.confirmDeleteTask !== false);
				toggle.onChange(async (value) => {
					settings.confirmDeleteTask = value;
					await this.plugin.savePluginData();
				});
			});

		const excludePanel = createSettingsPanel(root, {
			title: t("settingsExclude"),
			accent: "cyan",
			description: t("settingsExcludeDesc"),
		});
		this.renderExcludedFolders(excludePanel.host);
	}

	private renderExcludedFolders(hostEl: HTMLElement): void {
		const t = (key: Parameters<TodoPlugin["t"]>[0], vars?: Record<string, string | number>) =>
			this.plugin.t(key, vars);
		const settings = this.plugin.data.settings;
		const host = hostEl.createDiv({ cls: "todo-excluded-folders" });

		const persist = async (folders: string[]) => {
			settings.excludeFolders = folders;
			await this.plugin.savePluginData();
			this.plugin.taskIndex.setExcludeFolders(folders);
			new Notice(t("settingsExcludeApply"), 2500);
			void this.plugin.taskIndex.rebuild();
			this.renderSettings();
		};

		if (!settings.excludeFolders.length) {
			host.createEl("p", {
				cls: "todo-excluded-folders__empty",
				text: t("settingsExcludeEmpty"),
			});
		} else {
			const list = host.createDiv({
				cls: "todo-excluded-folders__list",
				attr: { role: "list", "aria-label": t("settingsExclude") },
			});
			for (const folder of settings.excludeFolders) {
				const row = list.createDiv({
					cls: "todo-excluded-folders__row setting-item",
					attr: { role: "listitem" },
				});
				const pathEl = row.createSpan({
					cls: "todo-excluded-folders__path",
					text: folder,
				});
				applyObsidianTooltip(pathEl, folder);
				const remove = row.createEl("button", {
					cls: "clickable-icon todo-excluded-folders__remove",
					attr: {
						type: "button",
						"aria-label": `${t("settingsExcludeRemove")} ${folder}`,
					},
				});
				setIcon(remove, "trash");
				applyObsidianTooltip(remove, `${t("settingsExcludeRemove")} ${folder}`);
				remove.addEventListener("click", () => {
					void persist(settings.excludeFolders.filter((item) => item !== folder));
				});
			}
		}

		const addRow = host.createDiv({ cls: "todo-excluded-folders__add-row setting-item" });
		const input = addRow.createEl("input", {
			cls: "todo-excluded-folders__input",
			attr: {
				type: "text",
				placeholder: t("settingsExcludePlaceholder"),
				spellcheck: "false",
				"aria-label": t("settingsExcludePlaceholder"),
			},
		});
		const addBtn = addRow.createEl("button", {
			cls: "mod-cta todo-excluded-folders__add",
			text: t("settingsExcludeAdd"),
			attr: { type: "button" },
		});

		const suggest = new FolderSuggest(
			this.app,
			input,
			() => settings.excludeFolders,
			(folder) => {
				input.value = folder.path;
			},
		);

		const addFolder = async () => {
			const typed = suggest.getValue() || input.value;
			const folder = resolveVaultFolder(this.app, typed);
			if (!folder) {
				new Notice(
					typed.trim() ? t("settingsExcludeErrorMissing") : t("settingsExcludeErrorEmpty"),
				);
				return;
			}
			const result = commitExcludedFolder(settings.excludeFolders, folder.path);
			if (result.status === "duplicate") {
				new Notice(t("settingsExcludeErrorDuplicate"));
				return;
			}
			if (result.status === "covered") {
				new Notice(t("settingsExcludeErrorCovered", { folder: result.by }));
				return;
			}
			if (result.status !== "added") {
				new Notice(t("settingsExcludeErrorEmpty"));
				return;
			}
			suggest.close();
			input.value = "";
			await persist(result.folders);
		};

		input.addEventListener("keydown", (event) => {
			if (event.key !== "Enter" || event.isComposing) return;
			if (suggest.isChooserOpen()) return;
			event.preventDefault();
			void addFolder();
		});
		addBtn.addEventListener("mousedown", (event) => event.preventDefault());
		addBtn.addEventListener("click", () => {
			void addFolder();
		});
	}
}
