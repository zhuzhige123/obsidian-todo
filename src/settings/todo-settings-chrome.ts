export type WeaveAccentColor =
	| "purple"
	| "pink"
	| "blue"
	| "cyan"
	| "green"
	| "orange"
	| "yellow"
	| "red";

export type TodoSettingsTabId = "basic" | "license" | "about";

export interface TodoSettingsTabItem {
	id: TodoSettingsTabId;
	label: string;
}

export interface TodoSettingsPanelOptions {
	title: string;
	accent: WeaveAccentColor;
	description?: string;
}

export interface TodoSettingsPanel {
	section: HTMLElement;
	panel: HTMLElement;
	host: HTMLElement;
}

/** Root shell for Plugin Settings (Reader-aligned single-page stack). */
export function createSettingsRoot(container: HTMLElement): HTMLElement {
	return container.createDiv({ cls: "todo-settings-root" });
}

/** Top plain text tabs (Reader `TabNavigation variant="plain"`). */
export function createPlainTabBar(
	parent: HTMLElement,
	options: {
		tabs: TodoSettingsTabItem[];
		activeId: TodoSettingsTabId;
		onChange: (id: TodoSettingsTabId) => void;
	},
): HTMLElement {
	const wrap = parent.createDiv({ cls: "todo-settings-tabs" });
	const nav = wrap.createDiv({
		cls: "todo-tab-navigation todo-tab-navigation--plain",
		attr: { role: "tablist" },
	});
	for (const tab of options.tabs) {
		const active = tab.id === options.activeId;
		const button = nav.createEl("button", {
			cls: active ? "todo-tab-button is-active" : "todo-tab-button",
			text: tab.label,
			attr: {
				type: "button",
				role: "tab",
				"aria-selected": active ? "true" : "false",
			},
		});
		button.addEventListener("click", () => {
			if (tab.id === options.activeId) return;
			options.onChange(tab.id);
		});
	}
	return wrap;
}

/**
 * One rounded section panel with accent-bar title + native Setting host.
 * Structure mirrors Reader `epub-settings-group--panel`.
 */
export function createSettingsPanel(
	parent: HTMLElement,
	options: TodoSettingsPanelOptions,
): TodoSettingsPanel {
	const section = parent.createEl("section", { cls: "todo-settings-section" });
	const panel = section.createDiv({
		cls: "todo-settings-group todo-settings-group--panel",
	});
	const header = panel.createDiv({ cls: "todo-settings-group-header" });
	header.createEl("h3", {
		cls: `todo-settings-group-title weave-with-accent-bar weave-accent-${options.accent}`,
		text: options.title,
	});
	if (options.description) {
		header.createEl("p", {
			cls: "todo-settings-group-description",
			text: options.description,
		});
	}
	const host = panel.createDiv({ cls: "todo-native-settings-host" });
	return { section, panel, host };
}
