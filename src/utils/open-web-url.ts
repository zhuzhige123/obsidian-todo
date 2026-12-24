import { Platform, type App } from "obsidian";

const OBSIDIAN_WEB_VIEWER_PLUGIN_ID = "web-viewer";
const OBSIDIAN_WEB_VIEWER_VIEW_TYPE = "webviewer";

interface WebViewerPluginInstance {
	openUrl?: (url: string, newLeaf?: boolean, active?: boolean) => void;
	openUrlExternally?: (url: string) => void;
}

interface InternalPluginsAccessor {
	getEnabledPluginById?: (
		id: string,
	) => { instance?: WebViewerPluginInstance } | null;
	getPluginById?: (id: string) => { instance?: WebViewerPluginInstance } | null;
}

function getWebViewerPluginInstance(app: App): WebViewerPluginInstance | null {
	const internalPlugins = (
		app as App & { internalPlugins?: InternalPluginsAccessor }
	).internalPlugins;
	if (!internalPlugins) return null;
	const plugin =
		internalPlugins.getEnabledPluginById?.(OBSIDIAN_WEB_VIEWER_PLUGIN_ID) ??
		internalPlugins.getPluginById?.(OBSIDIAN_WEB_VIEWER_PLUGIN_ID);
	return plugin?.instance ?? null;
}

export function isHttpUrl(value: string): boolean {
	return /^https?:\/\//i.test(String(value || "").trim());
}

/** Opens http(s) in Obsidian Web Viewer when possible; otherwise browser tab. */
export async function openObsidianWebUrl(app: App, url: string): Promise<boolean> {
	const normalizedUrl = String(url || "").trim();
	if (!normalizedUrl || !isHttpUrl(normalizedUrl)) return false;

	const webViewer = getWebViewerPluginInstance(app);

	if (webViewer && typeof webViewer.openUrl === "function") {
		try {
			webViewer.openUrl(normalizedUrl, true, true);
			return true;
		} catch {
			/* fall through */
		}
	}

	if (Platform.isDesktopApp) {
		try {
			const leaf = app.workspace.getLeaf(true);
			await leaf.setViewState({
				type: OBSIDIAN_WEB_VIEWER_VIEW_TYPE,
				state: { url: normalizedUrl, navigate: true },
				active: true,
			});
			void app.workspace.revealLeaf(leaf);
			return true;
		} catch {
			/* fall through */
		}
	}

	if (webViewer && typeof webViewer.openUrlExternally === "function") {
		try {
			webViewer.openUrlExternally(normalizedUrl);
			return true;
		} catch {
			/* fall through */
		}
	}

	if (typeof window !== "undefined") {
		window.open(normalizedUrl, "_blank", "noopener,noreferrer");
		return true;
	}
	return false;
}

/** Opens mailto / non-http handlers via the host window. */
export function openExternalHref(href: string): void {
	const value = String(href || "").trim();
	if (!value || typeof window === "undefined") return;
	window.open(value, "_blank", "noopener,noreferrer");
}
