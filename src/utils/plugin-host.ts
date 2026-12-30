import type { App } from "obsidian";

type PluginsContainer = {
	getPlugin?: (id: string) => unknown;
	plugins?: Record<string, unknown>;
};

/**
 * Resolve an enabled plugin host by id.
 * Prefers `plugins.getPlugin`; falls back to the enabled map (mobile readiness).
 */
export function getPluginHost(app: App, pluginId: string): object | null {
	const pluginsContainer = (app as { plugins?: PluginsContainer }).plugins;
	const getPlugin = pluginsContainer?.getPlugin;
	let host: unknown = null;
	if (typeof getPlugin === "function") {
		host = getPlugin.call(pluginsContainer, pluginId);
	}
	if ((!host || typeof host !== "object") && pluginsContainer?.plugins) {
		host = pluginsContainer.plugins[pluginId];
	}
	if (!host || typeof host !== "object") return null;
	return host;
}
