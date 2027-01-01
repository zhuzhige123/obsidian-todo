import { Notice, type App } from "obsidian";
import { get } from "../../utils/mini-store";
import type { LicenseInfo } from "../../types/license";
import { i18n } from "../../utils/license-i18n";
import {
	getPluginEffectiveLicenseState,
	getPluginInheritedLicenses,
	getPluginLicensedProduct,
	getPluginLocalLicenses,
	type LicenseCapablePluginLike,
} from "../../utils/plugin-license";
import { PremiumFeatureGuard, PREMIUM_FEATURES } from "./PremiumFeatureGuard";

export { PREMIUM_FEATURES };

const TODO_PLUGIN_ID = "todo";
export const TODO_PREMIUM_FEATURE_PREVIEW_REQUEST =
	"todo:premium-feature-preview-request";
export const TODO_PREMIUM_UI_STATE_CHANGED = "todo:premium-ui-state-changed";

function licenseLooksActivated(
	license: Pick<LicenseInfo, "isActivated" | "activationCode">,
): boolean {
	return Boolean(
		license.isActivated && String(license.activationCode || "").trim(),
	);
}

function resolveTodoPlugin(app: App): LicenseCapablePluginLike | null {
	const plugins = (
		app as App & {
			plugins?: { getPlugin?: (id: string) => unknown };
		}
	).plugins;
	const plugin = plugins?.getPlugin?.(TODO_PLUGIN_ID);
	return plugin && typeof plugin === "object"
		? (plugin as LicenseCapablePluginLike)
		: null;
}

function noticeText(key: string, fallback: string): string {
	return i18n.hasTranslation(key) ? i18n.t(key) : fallback;
}

export function emitTodoPremiumUiStateChanged(): void {
	if (typeof window === "undefined") {
		return;
	}
	window.dispatchEvent(new CustomEvent(TODO_PREMIUM_UI_STATE_CHANGED));
}

export function resyncTodoPremiumGuardFromPlugin(app: App): boolean {
	const plugin = resolveTodoPlugin(app);
	if (!plugin) {
		return false;
	}
	const pluginState = getPluginEffectiveLicenseState(plugin);
	if (!pluginState.isPremiumActive) {
		return false;
	}
	const guard = PremiumFeatureGuard.getInstance();
	if (get(guard.isPremiumActive)) {
		return true;
	}
	guard.applyResolvedLicenses({
		product: getPluginLicensedProduct(plugin),
		localLicenses: getPluginLocalLicenses(plugin),
		inheritedLicenses: getPluginInheritedLicenses(plugin),
	});
	return get(guard.isPremiumActive);
}

export function isTodoPremiumLicenseActive(app: App): boolean {
	const guard = PremiumFeatureGuard.getInstance();
	if (get(guard.isPremiumActive)) {
		return true;
	}
	return resyncTodoPremiumGuardFromPlugin(app);
}

/**
 * Notice + refresh when a local/inherited activation record exists but premium is locked.
 * Returns true when the activate modal must not open.
 */
export function notifyLockedTodoLicenseWithoutGate(app: App): boolean {
	const guard = PremiumFeatureGuard.getInstance();
	const plugin = resolveTodoPlugin(app);
	const pluginHasActivatedRecord = Boolean(
		plugin &&
			(getPluginLocalLicenses(plugin).some(licenseLooksActivated) ||
				getPluginInheritedLicenses(plugin).some(licenseLooksActivated)),
	);
	if (
		!(
			guard.hasLocalPremiumCandidate() ||
			guard.hasPersistedActivatedRecord() ||
			pluginHasActivatedRecord
		)
	) {
		return false;
	}

	const pending = get(guard.isLicenseVerificationPending);
	if (pending) {
		new Notice(
			noticeText(
				"todo.license.verificationPendingNotice",
				"正在向云端确认授权，高级功能暂不可用，请稍后再试",
			),
		);
		return true;
	}

	const issue = get(guard.lastValidationIssue);
	const fallbackByKind: Record<string, { key: string; fallback: string }> = {
		network: {
			key: "todo.license.verificationNetworkNotice",
			fallback:
				"检测到网络连接故障，无法进行云端验证。请恢复网络后重新验证。",
		},
		device: {
			key: "todo.license.verificationDeviceNotice",
			fallback: "云端未确认本机授权（可能已被其他设备占用），请重新激活。",
		},
		incomplete: {
			key: "todo.license.verificationIncompleteNotice",
			fallback:
				"本地许可证信息不完整（例如缺少绑定邮箱或权益），请重新激活。",
		},
	};
	const mapped = issue?.kind ? fallbackByKind[issue.kind] : undefined;
	new Notice(
		noticeText(
			mapped?.key ?? "todo.license.verificationFailedNotice",
			mapped?.fallback ??
				"本地已有激活记录，但高级功能尚未解锁。请检查网络后重新验证，或重新激活。",
		),
	);
	const refreshable = plugin as {
		refreshPremiumState?: () => Promise<void>;
	} | null;
	void refreshable?.refreshPremiumState?.();
	return true;
}

function dispatchTodoPremiumFeaturePreviewRequest(
	app: App,
	featureId: string,
): void {
	if (typeof window === "undefined") {
		return;
	}
	window.dispatchEvent(
		new CustomEvent(TODO_PREMIUM_FEATURE_PREVIEW_REQUEST, {
			detail: { featureId, app },
		}),
	);
}

/** Open activate gate only for never-purchased users. */
export function requestTodoPremiumFeaturePreview(
	app: App,
	featureId: string,
): void {
	const normalizedFeatureId = String(featureId || "").trim();
	if (!normalizedFeatureId) {
		return;
	}

	if (isTodoPremiumLicenseActive(app)) {
		return;
	}
	if (notifyLockedTodoLicenseWithoutGate(app)) {
		return;
	}
	dispatchTodoPremiumFeaturePreviewRequest(app, normalizedFeatureId);
}

/**
 * Gate a premium feature. Returns true when unlocked.
 * Locked + no record → preview/activate gate. Locked + record → notice only.
 */
export function ensureTodoPremiumFeature(
	app: App,
	featureId: string = PREMIUM_FEATURES.STATS_VIEW,
): boolean {
	const guard = PremiumFeatureGuard.getInstance();
	if (guard.canUseFeature(featureId)) {
		return true;
	}
	if (isTodoPremiumLicenseActive(app) && guard.canUseFeature(featureId)) {
		return true;
	}
	requestTodoPremiumFeaturePreview(app, featureId);
	return false;
}
