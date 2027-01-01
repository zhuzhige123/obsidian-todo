import type { App } from "obsidian";
import {
	TODO_PREMIUM_FEATURE_PREVIEW_REQUEST,
	TODO_PREMIUM_UI_STATE_CHANGED,
} from "./todo-premium";
import { openTodoActivationPrompt } from "../../ui/license-activation-prompt";

const HOST_CLASS = "todo-premium-activation-host";

export interface OpenTodoPremiumActivationPromptOptions {
	initialPanel?: "activate" | "compare";
	compareOnly?: boolean;
}

export function closeTodoPremiumActivationPrompt(): boolean {
	const docs: Document[] = [document];
	if (typeof activeDocument !== "undefined" && activeDocument && activeDocument !== document) {
		docs.push(activeDocument);
	}
	let closed = false;
	for (const doc of docs) {
		const existing = doc.body?.querySelector(`.${HOST_CLASS}`);
		if (existing instanceof HTMLElement) {
			existing.remove();
			doc.body?.classList.remove("weave-activation-prompt-open");
			closed = true;
		}
	}
	return closed;
}

export function openTodoPremiumActivationPrompt(
	app: App,
	featureId: string,
	openSettings: () => void,
	options?: OpenTodoPremiumActivationPromptOptions,
): void {
	closeTodoPremiumActivationPrompt();
	openTodoActivationPrompt({
		app,
		featureId,
		hostClass: HOST_CLASS,
		onOpenSettings: openSettings,
		onClose: () => {
			closeTodoPremiumActivationPrompt();
			/* Settings-tab compare closes settings first; restore that tab on dismiss. */
			if (options?.compareOnly) {
				openSettings();
			}
		},
		initialPanel: options?.initialPanel,
		compareOnly: options?.compareOnly,
	});
}

export function registerTodoPremiumFeaturePreviewHost(
	app: App,
	openSettings: () => void,
): () => void {
	const onPreview = (event: Event) => {
		const detail = (event as CustomEvent).detail as
			| { featureId?: string; app?: App }
			| undefined;
		const featureId = String(detail?.featureId || "").trim();
		if (!featureId) {
			return;
		}
		openTodoPremiumActivationPrompt(app, featureId, openSettings);
	};

	const onUiChanged = () => {
		// Hosts remount themselves when settings / sidebar refresh.
	};

	window.addEventListener(TODO_PREMIUM_FEATURE_PREVIEW_REQUEST, onPreview);
	window.addEventListener(TODO_PREMIUM_UI_STATE_CHANGED, onUiChanged);

	return () => {
		window.removeEventListener(TODO_PREMIUM_FEATURE_PREVIEW_REQUEST, onPreview);
		window.removeEventListener(TODO_PREMIUM_UI_STATE_CHANGED, onUiChanged);
		closeTodoPremiumActivationPrompt();
	};
}
