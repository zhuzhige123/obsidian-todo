import type { Plugin } from "obsidian";
import type { EffectiveLicenseState } from "../types/license";
import { getWeaveMainPlugin } from "./weave-reader-access";

/**
 * Workspace event emitted by Weave Review after license activation,
 * removal, or validation refresh. Todo subscribes for live inheritance sync.
 */
export const WEAVE_LICENSE_CHANGED_WORKSPACE_EVENT = "Weave:license-changed";

/** Window event alias for the same license change signal. */
export const WEAVE_LICENSE_CHANGED_WINDOW_EVENT = WEAVE_LICENSE_CHANGED_WORKSPACE_EVENT;

type LicenseChangeEmitterApp = {
	workspace?: {
		trigger?: (name: string, ...args: unknown[]) => void;
	};
};

/** Notify dependent plugins that license state changed. */
export function emitWeaveLicenseChanged(app: LicenseChangeEmitterApp): void {
	app.workspace?.trigger?.(WEAVE_LICENSE_CHANGED_WORKSPACE_EVENT);
	if (typeof window !== "undefined") {
		window.dispatchEvent(new CustomEvent(WEAVE_LICENSE_CHANGED_WINDOW_EVENT));
	}
}

const LICENSE_SYNC_DEBOUNCE_MS = 120;

export interface LicenseSyncCapablePlugin {
	app?: Plugin["app"];
	settings?: {
		allowInheritedLicenses?: boolean;
	};
	getEffectiveLicenseState(): EffectiveLicenseState;
	refreshPremiumState(): Promise<void>;
}

export interface LicenseSyncBridgeOptions {
	debounceMs?: number;
}

function buildLicenseSyncFingerprint(plugin: LicenseSyncCapablePlugin): string {
	const state = plugin.getEffectiveLicenseState();
	const codes = (licenses: typeof state.localLicenses) =>
		licenses
			.map((license) => String(license.activationCode || "").trim())
			.filter(Boolean)
			.sort()
			.join("|");

	return JSON.stringify({
		allowInherited: plugin.settings?.allowInheritedLicenses !== false,
		local: codes(state.localLicenses),
		inherited: codes(state.inheritedLicenses),
		premium: state.isPremiumActive,
		weaveInstalled: Boolean(plugin.app && getWeaveMainPlugin(plugin.app)),
	});
}

/**
 * Keep Todo premium state in sync with sibling Weave inheritance
 * without requiring a manual settings save or Obsidian restart.
 */
export function registerLicenseSyncBridge(
	plugin: Plugin,
	target: LicenseSyncCapablePlugin,
	options?: LicenseSyncBridgeOptions,
): () => void {
	const debounceMs = options?.debounceMs ?? LICENSE_SYNC_DEBOUNCE_MS;
	let lastFingerprint = buildLicenseSyncFingerprint(target);
	let pendingTimer: number | null = null;
	let syncInFlight: Promise<void> | null = null;

	const runSync = async (force = false): Promise<void> => {
		const nextFingerprint = buildLicenseSyncFingerprint(target);
		if (!force && nextFingerprint === lastFingerprint) {
			return;
		}

		if (syncInFlight) {
			await syncInFlight;
			const fingerprintAfterWait = buildLicenseSyncFingerprint(target);
			if (!force && fingerprintAfterWait === lastFingerprint) {
				return;
			}
		}

		lastFingerprint = nextFingerprint;
		syncInFlight = target.refreshPremiumState().finally(() => {
			syncInFlight = null;
			lastFingerprint = buildLicenseSyncFingerprint(target);
		});
		await syncInFlight;
	};

	const scheduleSync = (force = false) => {
		if (typeof window === "undefined") {
			void runSync(force);
			return;
		}

		if (pendingTimer !== null) {
			window.clearTimeout(pendingTimer);
		}

		pendingTimer = window.setTimeout(() => {
			pendingTimer = null;
			void runSync(force);
		}, debounceMs);
	};

	const handleLicenseChanged = () => {
		scheduleSync(true);
	};

	const handlePassiveSync = () => {
		scheduleSync(false);
	};

	const workspaceOn = plugin.app.workspace.on.bind(plugin.app.workspace) as (
		name: string,
		callback: (...args: unknown[]) => void,
	) => ReturnType<Plugin["app"]["workspace"]["on"]>;

	plugin.registerEvent(
		workspaceOn(WEAVE_LICENSE_CHANGED_WORKSPACE_EVENT, handleLicenseChanged),
	);
	plugin.registerDomEvent(
		window,
		WEAVE_LICENSE_CHANGED_WINDOW_EVENT as keyof WindowEventMap,
		handleLicenseChanged,
	);
	plugin.registerDomEvent(window, "focus", handlePassiveSync);
	plugin.registerDomEvent(activeDocument, "visibilitychange", () => {
		if (!activeDocument.hidden) {
			handlePassiveSync();
		}
	});
	plugin.registerEvent(plugin.app.workspace.on("layout-change", handlePassiveSync));

	if (typeof plugin.app.workspace.onLayoutReady === "function") {
		plugin.app.workspace.onLayoutReady(() => {
			scheduleSync(true);
		});
	}

	return () => {
		if (pendingTimer !== null) {
			window.clearTimeout(pendingTimer);
			pendingTimer = null;
		}
	};
}
