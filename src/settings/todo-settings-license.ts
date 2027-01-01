import { Notice } from "obsidian";
import type TodoPlugin from "../main";
import { get } from "../utils/mini-store";
import { showLicensePurchaseMenu } from "../ui/license-purchase-menu";
import { licenseManager } from "../utils/licenseManager";
import {
	formatLicenseDeviceStats,
	resolveLicenseDeviceStats,
} from "../utils/license-device-stats";
import {
	getPluginActivationRemovalKind,
	getPluginEffectiveLicenseState,
	getPluginLocalLicenses,
	removePluginActivation,
} from "../utils/plugin-license";
import { emitWeaveLicenseChanged } from "../utils/license-sync-bridge";
import {
	licenseCanSubmitSponsorNickname,
	normalizeSponsorDisplayPreference,
	normalizeSponsorNickname,
	SPONSOR_NICKNAME_MAX_LENGTH,
} from "../utils/sponsor-nickname";
import {
	submitSponsorAnonymous,
	submitSponsorNickname,
} from "../utils/sponsor-profile";
import { PremiumFeatureGuard } from "../services/premium/PremiumFeatureGuard";
import { emitTodoPremiumUiStateChanged } from "../services/premium/todo-premium";
import { openTodoPremiumActivationPrompt } from "../services/premium/todo-premium-preview-ui";
import { PREMIUM_FEATURES } from "../services/premium/todo-premium-features";
import {
	hasPersistedLicenseRecord,
	mapPhaseToRuntimeStatus,
	pickDisplayLicense,
	resolveLicenseUiPhase,
} from "../utils/license-ui-phase";
import { mountLicenseActivationForm } from "../ui/license-activation-form";
import type { LicenseInfo } from "../types/license";

type Translate = (
	key: Parameters<TodoPlugin["t"]>[0],
	vars?: Record<string, string | number>,
) => string;

function formatSourcePluginName(t: Translate, sourcePluginId: string | undefined): string {
	if (sourcePluginId === "weave") return t("licenseStatusWeaveReview");
	if (sourcePluginId === "weave-epub-reader") return t("licenseStatusEpubReader");
	if (sourcePluginId === "weave-incremental-reading") return t("licenseStatusIr");
	if (sourcePluginId === "weave-exam") return t("licenseStatusExam");
	return t("licenseStatusRelatedProduct");
}

async function copyText(value: string): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(value);
		return true;
	} catch {
		return false;
	}
}

function appendPurchaseLink(host: HTMLElement, plugin: TodoPlugin, t: Translate, cls?: string): void {
	const link = host.createEl("button", {
		cls: cls || "todo-license-purchase-link",
		text: t("premiumBuy"),
		attr: { type: "button" },
	});
	link.addEventListener("click", (event) => {
		showLicensePurchaseMenu(event, plugin.app, plugin);
	});
}

function appendSecondaryNav(
	host: HTMLElement,
	plugin: TodoPlugin,
	t: Translate,
	onCompare: () => void,
): void {
	const nav = host.createEl("nav", {
		cls: "weave-license-secondary-nav",
		attr: { "aria-label": t("premiumSecondaryActions") },
	});
	const compare = nav.createEl("button", {
		cls: "clickable-icon weave-license-secondary-nav__link",
		text: t("premiumFeatureCompare"),
		attr: { type: "button" },
	});
	compare.addEventListener("click", onCompare);
	nav.createSpan({
		cls: "weave-license-secondary-nav__sep",
		text: "·",
		attr: { "aria-hidden": "true" },
	});
	appendPurchaseLink(
		nav,
		plugin,
		t,
		"clickable-icon weave-license-secondary-nav__link weave-license-secondary-nav__buy weave-license-purchase-link",
	);
}

function appendDetail(
	grid: HTMLElement,
	label: string,
	value: string,
	options?: { muted?: boolean; wide?: boolean },
): void {
	const item = grid.createDiv({
		cls: options?.wide ? "detail-item detail-item-wide" : "detail-item",
	});
	item.createDiv({ cls: "detail-label", text: label });
	item.createDiv({
		cls: options?.muted ? "detail-value detail-value-muted" : "detail-value",
		text: value,
	});
}

function renderStatusCard(
	host: HTMLElement,
	plugin: TodoPlugin,
	t: Translate,
	license: LicenseInfo | null,
	runtimeStatus: "active" | "pending" | "failed" | "inactive",
	onRefresh: () => void,
): void {
	const guard = PremiumFeatureGuard.getInstance();
	const validationIssue = get(guard.lastValidationIssue);
	const offlineGraceExpiresAtMs = get(guard.offlineGraceExpiresAtMs);
	const effective = getPluginEffectiveLicenseState(plugin);
	const displayLicense = license;
	const localCount = effective.localLicenses.length || (displayLicense?.activationCode ? 1 : 0);
	const inheritedCount = effective.inheritedLicenses.length;
	const hasLocal = localCount > 0;
	const isInheritedOnly = runtimeStatus === "active" && !hasLocal && inheritedCount > 0;
	const isOfflineGrace =
		runtimeStatus === "active" &&
		typeof offlineGraceExpiresAtMs === "number" &&
		offlineGraceExpiresAtMs > Date.now();

	let badgeText = t("licenseStatusNotActivated");
	let badgeClass = "inactive";
	let cardClass = "not-activated";
	if (runtimeStatus === "pending") {
		badgeText = t("licenseStatusVerificationPending");
		badgeClass = "pending";
		cardClass = "verification-issue";
	} else if (runtimeStatus === "failed") {
		badgeText = t("licenseStatusVerificationFailed");
		badgeClass = "warning";
		cardClass = "verification-issue";
	} else if (isInheritedOnly) {
		badgeText = t("licenseStatusShared");
		badgeClass = "inherited";
		cardClass = "activated";
	} else if (isOfflineGrace) {
		badgeText = t("licenseStatusOfflineGrace");
		badgeClass = "offline-grace";
		cardClass = "offline-grace";
	} else if (runtimeStatus === "active") {
		badgeText = t("licenseStatusActivated");
		badgeClass = "success";
		cardClass = "activated";
	}

	const card = host.createDiv({ cls: `license-status-card ${cardClass}` });
	const header = card.createDiv({ cls: "status-header" });
	header.createDiv({ cls: `status-badge ${badgeClass}` }).createSpan({
		cls: "badge-text",
		text: badgeText,
	});

	if (runtimeStatus === "pending") {
		card.createDiv({ cls: "verification-issue-message" }).createEl("p", {
			text: t("licenseStatusVerificationPendingMessage"),
		});
	} else if (runtimeStatus === "failed") {
		const kind = validationIssue?.kind ?? "generic";
		const message =
			kind === "network"
				? t("licenseStatusNetworkIssue")
				: kind === "device"
					? t("licenseStatusDeviceIssue")
					: kind === "incomplete"
						? t("licenseStatusIncompleteIssue")
						: validationIssue?.detail
							? t("licenseStatusGenericIssue", { detail: validationIssue.detail })
							: t("licenseStatusGenericIssueFallback");
		card.createDiv({ cls: "verification-issue-message" }).createEl("p", { text: message });
	}

	if (isOfflineGrace) {
		card.createDiv({ cls: "offline-grace-message" }).createEl("p", {
			text: t("licenseStatusOfflineGraceMessage"),
		});
	}

	const grid = card.createDiv({ cls: "license-details" }).createDiv({ cls: "detail-grid" });

	const typeLabel =
		displayLicense?.licenseType === "lifetime"
			? t("licenseStatusLifetime")
			: displayLicense?.licenseType === "subscription"
				? t("licenseStatusSubscription")
				: t("licenseStatusLicense");
	const typeItem = grid.createDiv({ cls: "detail-item" });
	typeItem.createDiv({ cls: "detail-label", text: t("licenseStatusType") });
	typeItem
		.createDiv({ cls: "detail-value" })
		.createSpan({
			cls: `license-type-badge ${displayLicense?.licenseType === "lifetime" ? "premium" : displayLicense?.licenseType === "subscription" ? "subscription" : "standard"}`,
			text: typeLabel,
		});

	const sourceLabel =
		displayLicense?.source === "inherited"
			? displayLicense.sourcePluginId
				? t("licenseStatusSharedFrom", {
						product: formatSourcePluginName(t, displayLicense.sourcePluginId),
					})
				: t("licenseStatusShared")
			: t("licenseStatusCurrentProduct");
	appendDetail(grid, t("licenseStatusSource"), sourceLabel);
	appendDetail(grid, t("licenseStatusLocalCount"), String(localCount));
	if (inheritedCount > 0) {
		appendDetail(grid, t("licenseStatusSharedCount"), String(inheritedCount));
	}

	const deviceStats = resolveLicenseDeviceStats(displayLicense, plugin.app);
	if (deviceStats) {
		appendDetail(grid, t("licenseStatusDeviceUsage"), formatLicenseDeviceStats(deviceStats));
		appendDetail(grid, t("licenseStatusDeviceRule"), t("licenseStatusDeviceSeatHint"), {
			muted: true,
			wide: true,
		});
	}

	if (displayLicense?.sponsorNickname) {
		const item = grid.createDiv({ cls: "detail-item" });
		item.createDiv({ cls: "detail-label", text: t("licenseStatusSponsor") });
		const value = item.createDiv({ cls: "detail-value" });
		value.appendText(displayLicense.sponsorNickname);
		value.createSpan({
			cls: "sponsor-nickname-public-tag",
			text: t("premiumSponsorPublicTag"),
		});
	} else if (normalizeSponsorDisplayPreference(displayLicense?.sponsorDisplayPreference) === "anonymous") {
		appendDetail(grid, t("licenseStatusSponsor"), t("premiumSponsorAnonymous"), { muted: true });
	}

	appendDetail(
		grid,
		t("licenseStatusActivatedAt"),
		displayLicense?.activatedAt
			? new Date(displayLicense.activatedAt).toLocaleString()
			: "—",
	);

	if (displayLicense?.expiresAt && displayLicense.licenseType !== "lifetime") {
		appendDetail(
			grid,
			t("licenseStatusExpiresAt"),
			new Date(displayLicense.expiresAt).toLocaleString(),
		);
	}

	appendDetail(
		grid,
		t("licenseStatusProductVersion"),
		displayLicense?.productVersion || `v${plugin.manifest.version}`,
	);

	if (
		runtimeStatus === "active" &&
		displayLicense &&
		displayLicense.source !== "inherited" &&
		licenseCanSubmitSponsorNickname(displayLicense)
	) {
		const fill = card.createDiv({ cls: "sponsor-profile-fill" });
		fill.createEl("p", {
			cls: "sponsor-profile-fill__title",
			text: t("premiumSponsorFillTitle"),
		});
		fill.createEl("p", {
			cls: "sponsor-profile-fill__hint",
			text: t("premiumSponsorFillHint"),
		});
		const row = fill.createDiv({ cls: "sponsor-profile-fill__row" });
		const input = row.createEl("input", {
			cls: "sponsor-profile-fill__input",
			attr: {
				type: "text",
				maxlength: String(SPONSOR_NICKNAME_MAX_LENGTH),
				placeholder: t("premiumSponsorPlaceholder"),
				autocomplete: "nickname",
			},
		});
		const submit = row.createEl("button", {
			cls: "action-button sponsor-profile-fill__submit",
			text: t("premiumSponsorSubmitNamed"),
			attr: { type: "button" },
		});
		submit.addEventListener("click", () => {
			void (async () => {
				const result = await submitSponsorNickname(
					plugin,
					normalizeSponsorNickname(input.value),
					displayLicense,
				);
				if (!result.success) {
					new Notice(result.error || t("premiumSponsorSubmitFailed"));
					return;
				}
				new Notice(
					result.deferredForNetwork
						? t("premiumSponsorSavedPending")
						: t("premiumSponsorNamedSuccess"),
				);
				onRefresh();
			})();
		});
		const anon = fill.createEl("button", {
			cls: "action-button sponsor-profile-fill__anonymous",
			text: t("premiumSponsorSubmitAnonymous"),
			attr: { type: "button" },
		});
		anon.addEventListener("click", () => {
			void (async () => {
				const result = await submitSponsorAnonymous(plugin, displayLicense);
				if (!result.success) {
					new Notice(result.error || t("premiumSponsorSubmitFailed"));
					return;
				}
				new Notice(
					result.deferredForNetwork
						? t("premiumSponsorSavedPending")
						: t("premiumSponsorAnonymousSuccess"),
				);
				onRefresh();
			})();
		});
	}

	const actions = card.createDiv({ cls: "license-actions" });
	const left = actions.createDiv({ cls: "license-actions-left" });
	const right = actions.createDiv({ cls: "license-actions-right" });

	const verifyBtn = left.createEl("button", {
		cls: "action-button",
		text: t("licenseStatusVerify"),
		attr: { type: "button" },
	});
	verifyBtn.addEventListener("click", () => {
		void (async () => {
			verifyBtn.setAttr("disabled", "true");
			try {
				licenseManager.prepareForcedCloudRevalidation();
				await plugin.refreshPremiumState(true);
				new Notice(t("settingsLicenseReverifyDone"));
				onRefresh();
			} finally {
				verifyBtn.removeAttribute("disabled");
			}
		})();
	});

	const copyBtn = left.createEl("button", {
		cls: "action-button",
		text: t("licenseStatusSaveCode"),
		attr: { type: "button" },
	});
	copyBtn.addEventListener("click", () => {
		void (async () => {
			const code = displayLicense?.activationCode?.trim();
			if (!code) {
				new Notice(t("licenseStatusNoSavableCode"));
				return;
			}
			const ok = await copyText(code);
			new Notice(ok ? t("licenseStatusCodeCopied") : t("licenseStatusCodeCopyFailed"));
		})();
	});

	const resetBtn = right.createEl("button", {
		cls: "action-button secondary",
		text: t("licenseStatusReset"),
		attr: { type: "button" },
	});
	resetBtn.addEventListener("click", () => {
		void (async () => {
			const removalKind = getPluginActivationRemovalKind(plugin, {
				disableInheritedLicenses: true,
			});
			if (removalKind === "none") {
				new Notice(t("licenseStatusNoRecord"));
				return;
			}
			const confirmed = window.confirm(t("licenseStatusResetConfirm"));
			if (!confirmed) return;
			const result = removePluginActivation(plugin, { disableInheritedLicenses: true });
			await plugin.persistLicenseSettings();
			await plugin.refreshPremiumState();
			emitWeaveLicenseChanged(plugin.app);
			emitTodoPremiumUiStateChanged();
			if (result.removalKind === "inherited-only") {
				new Notice(t("licenseStatusInheritedDisabled"));
			} else {
				new Notice(t("settingsLicenseRemoved"));
			}
			plugin.refreshOpenViews();
			onRefresh();
		})();
	});
}

/** License tab — Exam single-card parity (status OR form + secondary nav). */
export function renderLicenseSettings(root: HTMLElement, plugin: TodoPlugin): void {
	const t: Translate = (key, vars) => plugin.t(key, vars);
	const guard = PremiumFeatureGuard.getInstance();
	const runtimePremiumActive = get(guard.isPremiumActive);
	const verificationPending = get(guard.isLicenseVerificationPending);
	const offlineGraceExpiresAtMs = get(guard.offlineGraceExpiresAtMs);
	const hasLicenseRecord = hasPersistedLicenseRecord({
		localLicenses: getPluginLocalLicenses(plugin),
		inheritedLicenses: plugin.getInheritedLicenses(),
		legacyLicense: plugin.settings.license ?? null,
	});
	const phase = resolveLicenseUiPhase({
		hasLicenseRecord,
		runtimePremiumActive,
		verificationPending,
		offlineGraceExpiresAtMs,
	});
	const runtimeStatus = mapPhaseToRuntimeStatus(phase);
	const displayState = getPluginEffectiveLicenseState(plugin);
	const currentLicense = pickDisplayLicense({
		effectiveState: displayState,
		legacyLicense: plugin.settings.license ?? null,
	});

	const panel = root.createEl("section", {
		cls: "todo-license-settings-panel weave-license-settings-panel",
	});
	const card = panel.createDiv({ cls: "todo-license-settings-card" });
	const header = card.createDiv({ cls: "todo-license-settings-header" });
	const titleRow = header.createDiv({ cls: "section-title-row" });
	titleRow.createEl("h3", {
		cls: "section-title weave-with-accent-bar weave-accent-purple",
		text: t("settingsLicenseHeading"),
	});
	/* Reader parity: purchase link in header only when already activated. */
	if (runtimeStatus !== "inactive") {
		appendPurchaseLink(titleRow, plugin, t);
	}
	header.createEl("p", {
		cls: "section-description",
		text: t("settingsLicenseDesc"),
	});

	const content = card.createDiv({ cls: "todo-license-settings-content" });

	const refresh = () => {
		root.empty();
		renderLicenseSettings(root, plugin);
	};

	if (runtimeStatus !== "inactive") {
		renderStatusCard(content, plugin, t, currentLicense, runtimeStatus, refresh);
		return;
	}

	mountLicenseActivationForm({
		plugin,
		host: content.createDiv(),
		presentation: "settings",
		onSuccess: () => {
			new Notice(t("premiumActivateSuccess"));
			plugin.refreshOpenViews();
			refresh();
		},
	});

	appendSecondaryNav(content, plugin, t, () => {
		const setting = (
			plugin.app as unknown as {
				setting?: {
					close?: () => void;
					open?: () => void;
					openTabById?: (id: string) => void;
				};
			}
		).setting;
		const restoreSettings = () => {
			setting?.open?.();
			setting?.openTabById?.(plugin.manifest.id);
		};
		/*
		 * Official settings is a Modal that owns the top layer of its window.
		 * Peers (Copilot, floating-settings) close it before opening anything that
		 * must be primary — z-index races against .mod-settings are unreliable.
		 */
		setting?.close?.();
		const win =
			typeof activeWindow !== "undefined" && activeWindow
				? activeWindow
				: window;
		win.setTimeout(() => {
			openTodoPremiumActivationPrompt(
				plugin.app,
				PREMIUM_FEATURES.STATS_VIEW,
				restoreSettings,
				{ initialPanel: "compare", compareOnly: true },
			);
		}, 0);
	});
}
