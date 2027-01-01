import type { App } from "obsidian";
import type { LicenseInfo, LicenseStore } from "../types/license";
import {
	cloneLicenseAsInherited,
	dedupeLicenses,
	normalizeLicenseStore,
} from "./license-state";
import { WEAVE_MAIN_PLUGIN_ID } from "./weave-reader-access";

export type PluginLookupApp = App;

/** Sibling Weave plugins whose active licenses Todo may inherit. */
export const WEAVE_LICENSE_INHERIT_PLUGIN_IDS = [
	WEAVE_MAIN_PLUGIN_ID,
	"weave-epub-reader",
	"weave-incremental-reading",
	"weave-exam",
] as const;

type CompatiblePlugin = {
	manifest?: {
		id?: string;
	};
	settings?: {
		license?: Partial<LicenseInfo>;
		licenseState?: Partial<LicenseStore>;
	};
	getLocalLicenses?: () => LicenseInfo[];
	getEffectiveLicenseState?: () => { activeLicenses?: LicenseInfo[] };
};

function isCompatiblePlugin(value: unknown): value is CompatiblePlugin {
	return typeof value === "object" && value !== null;
}

function getPluginById(
	app: PluginLookupApp | undefined,
	pluginId: string,
): CompatiblePlugin | null {
	if (!app) {
		return null;
	}

	const plugins = (
		app as PluginLookupApp & {
			plugins?: { getPlugin?: (id: string) => unknown };
		}
	).plugins;
	const plugin = plugins?.getPlugin?.(pluginId);
	return isCompatiblePlugin(plugin) ? plugin : null;
}

export function getLegacyWeavePlugin(
	app: PluginLookupApp | undefined,
): CompatiblePlugin | null {
	return getPluginById(app, WEAVE_MAIN_PLUGIN_ID);
}

function getPluginLocalLicenses(plugin: CompatiblePlugin): LicenseInfo[] {
	if (typeof plugin.getLocalLicenses === "function") {
		return plugin.getLocalLicenses();
	}

	return normalizeLicenseStore(
		plugin.settings?.license,
		plugin.settings?.licenseState,
	).localLicenses;
}

function getPluginActiveLicenses(plugin: CompatiblePlugin): LicenseInfo[] {
	if (typeof plugin.getEffectiveLicenseState === "function") {
		return plugin.getEffectiveLicenseState().activeLicenses ?? [];
	}

	return getPluginLocalLicenses(plugin);
}

/** Inherit only from Weave Review (legacy Exam/IR path). */
export function getInheritedLicensesFromLegacyWeave(
	app: PluginLookupApp | undefined,
): LicenseInfo[] {
	const legacyPlugin = getLegacyWeavePlugin(app);
	if (!legacyPlugin) {
		return [];
	}

	const sourcePluginId =
		String(legacyPlugin.manifest?.id || WEAVE_MAIN_PLUGIN_ID).trim() ||
		WEAVE_MAIN_PLUGIN_ID;

	return dedupeLicenses(
		getPluginActiveLicenses(legacyPlugin).map((license) =>
			cloneLicenseAsInherited(license, sourcePluginId),
		),
	);
}

/**
 * Aggregate active licenses from Review / Reader / IR / Exam.
 * Todo unlocks with any of those series codes.
 */
export function getInheritedLicensesFromWeaveSeries(
	app: PluginLookupApp | undefined,
): LicenseInfo[] {
	if (!app) {
		return [];
	}

	const inherited: LicenseInfo[] = [];
	for (const pluginId of WEAVE_LICENSE_INHERIT_PLUGIN_IDS) {
		const plugin = getPluginById(app, pluginId);
		if (!plugin) {
			continue;
		}
		const sourcePluginId =
			String(plugin.manifest?.id || pluginId).trim() || pluginId;
		for (const license of getPluginActiveLicenses(plugin)) {
			inherited.push(cloneLicenseAsInherited(license, sourcePluginId));
		}
	}

	return dedupeLicenses(inherited);
}
