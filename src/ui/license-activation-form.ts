import { Notice } from "obsidian";
import type TodoPlugin from "../main";
import type { LicenseInfo, SponsorDisplayPreference } from "../types/license";
import {
	ActivationAttemptLimiter,
	licenseManager,
} from "../utils/licenseManager";
import { isCloudLicenseNetworkError } from "../utils/license-cloud-network";
import {
	getPluginInheritedLicenses,
	getPluginLicensedProduct,
	getPluginLocalLicenses,
	syncPluginLicenseSettings,
	upsertPluginLocalLicense,
} from "../utils/plugin-license";
import { emitWeaveLicenseChanged } from "../utils/license-sync-bridge";
import {
	SPONSOR_NICKNAME_MAX_LENGTH,
	isValidSponsorNickname,
	normalizeSponsorNickname,
} from "../utils/sponsor-nickname";
import { PremiumFeatureGuard } from "../services/premium/PremiumFeatureGuard";
import { emitTodoPremiumUiStateChanged } from "../services/premium/todo-premium";

export type LicenseActivationPresentation = "settings" | "gate";

export interface MountLicenseActivationFormOptions {
	plugin: TodoPlugin;
	host: HTMLElement;
	presentation: LicenseActivationPresentation;
	onSuccess?: (licenseInfo: LicenseInfo) => void;
	onError?: (message: string) => void;
}

function cleanActivationCodeInput(value: string): string {
	return String(value || "").replace(/\s+/g, "").trim();
}

function isEmailFormatValid(value: string): boolean {
	return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function isBrowserOffline(): boolean {
	return typeof navigator !== "undefined" && navigator.onLine === false;
}

/**
 * Shared activation form for settings card and weave-license-gate.
 * Settings: code + email + confirm + sponsor. Gate: code + email + sponsor.
 */
export function mountLicenseActivationForm(
	options: MountLicenseActivationFormOptions,
): { destroy: () => void } {
	const { plugin, host, presentation, onSuccess, onError } = options;
	const t = (key: Parameters<TodoPlugin["t"]>[0], vars?: Record<string, string | number>) =>
		plugin.t(key, vars);
	const isGate = presentation === "gate";

	host.empty();
	const root = host.createDiv({
		cls: isGate
			? "weave-license-gate__form"
			: "todo-license-activation-form enhanced-activation-form",
	});

	let activationCode = "";
	let email = "";
	let emailConfirm = "";
	let sponsorNickname = "";
	let sponsorDisplayMode: SponsorDisplayPreference = "named";
	let isActivating = false;
	let showOfflineActivateOption = false;

	const errorEl = root.createDiv({
		cls: isGate ? "weave-license-gate__alert" : "todo-license-error",
		attr: { role: "alert" },
	});
	errorEl.hide();

	const setError = (message: string, offlineOption = false) => {
		showOfflineActivateOption = offlineOption;
		errorEl.empty();
		if (!message && !offlineOption) {
			errorEl.hide();
			return;
		}
		errorEl.show();
		if (isGate) {
			if (message) {
				errorEl.createEl("p", {
					cls: "weave-license-gate__alert-text",
					text: message,
				});
			}
			if (offlineOption) {
				const offlineBtn = errorEl.createEl("button", {
					cls: "weave-license-gate__btn weave-license-gate__btn--primary weave-license-gate__btn--offline",
					text: t("premiumOfflineActivate"),
					attr: { type: "button" },
				});
				offlineBtn.addEventListener("click", () => {
					void runActivation({ offline: true });
				});
				errorEl.createEl("p", {
					cls: "weave-license-gate__alert-hint",
					text: t("premiumOfflineActivateHint"),
				});
			}
		} else {
			errorEl.setText(message);
		}
		if (message) onError?.(message);
	};

	const appendField = (
		labelText: string,
		control: HTMLElement,
		extraClass?: string,
	): HTMLElement => {
		const field = root.createDiv({
			cls: isGate
				? `weave-license-gate__field${extraClass ? ` ${extraClass}` : ""}`
				: `todo-license-field${extraClass ? ` ${extraClass}` : ""}`,
		});
		field.createEl(isGate ? "label" : "span", {
			cls: isGate ? "weave-license-gate__label" : "todo-license-label",
			text: labelText,
		});
		if (isGate) {
			const wrap = field.createDiv({ cls: "weave-license-gate__control" });
			wrap.appendChild(control);
		} else {
			field.appendChild(control);
		}
		return field;
	};

	const codeInput = (isGate ? document.createElement("input") : document.createElement("textarea")) as
		| HTMLInputElement
		| HTMLTextAreaElement;
	codeInput.className = isGate ? "weave-license-gate__input" : "";
	if (isGate) {
		(codeInput as HTMLInputElement).type = "text";
		codeInput.setAttribute("autocomplete", "off");
		codeInput.setAttribute("spellcheck", "false");
	} else {
		(codeInput as HTMLTextAreaElement).rows = 4;
	}
	codeInput.setAttribute(
		"placeholder",
		isGate ? t("premiumGateCodePlaceholder") : t("premiumCodePlaceholder"),
	);
	codeInput.addEventListener("input", () => {
		activationCode = codeInput.value;
		setError("");
	});
	appendField(t("premiumCodeLabel"), codeInput);

	const emailInput = document.createElement("input");
	emailInput.type = "email";
	emailInput.className = isGate ? "weave-license-gate__input" : "";
	emailInput.autocomplete = "email";
	emailInput.placeholder = isGate
		? t("premiumGateEmailPlaceholder")
		: t("premiumEmailPlaceholder");
	emailInput.addEventListener("input", () => {
		email = emailInput.value;
		setError("");
	});
	appendField(t("premiumEmailLabel"), emailInput, isGate ? undefined : "is-inline");

	let emailConfirmInput: HTMLInputElement | null = null;
	if (!isGate) {
		emailConfirmInput = document.createElement("input");
		emailConfirmInput.type = "email";
		emailConfirmInput.autocomplete = "email";
		emailConfirmInput.placeholder = t("premiumEmailConfirmPlaceholder");
		emailConfirmInput.addEventListener("input", () => {
			emailConfirm = emailConfirmInput?.value || "";
			setError("");
		});
		appendField(t("premiumEmailConfirmLabel"), emailConfirmInput, "is-inline");
	}

	const sponsorField = root.createDiv({
		cls: isGate
			? "weave-license-gate__field weave-license-gate__field--sponsor"
			: "todo-license-field is-sponsor",
	});
	const sponsorHead = sponsorField.createDiv({
		cls: isGate ? "weave-license-gate__sponsor-head" : "todo-license-sponsor-head",
	});
	sponsorHead.createSpan({
		cls: isGate ? "weave-license-gate__label" : "todo-license-label",
		text: t("premiumSponsorLabel"),
	});
	const toggle = sponsorHead.createDiv({
		cls: isGate
			? "weave-license-gate__sponsor-toggle"
			: "todo-license-sponsor-toggle",
		attr: { role: "group" },
	});
	const namedBtn = toggle.createEl("button", {
		cls: isGate
			? "weave-license-gate__sponsor-toggle-btn is-active"
			: "is-active",
		text: t("premiumSponsorNamed"),
		attr: { type: "button", "aria-pressed": "true" },
	});
	const anonBtn = toggle.createEl("button", {
		cls: isGate ? "weave-license-gate__sponsor-toggle-btn" : "",
		text: t("premiumSponsorAnonymous"),
		attr: { type: "button", "aria-pressed": "false" },
	});

	const nicknameWrap = sponsorField.createDiv({
		cls: isGate ? "weave-license-gate__control" : "",
	});
	const nicknameInput = nicknameWrap.createEl("input", {
		cls: isGate ? "weave-license-gate__input" : "",
		attr: {
			type: "text",
			autocomplete: "nickname",
			maxlength: String(SPONSOR_NICKNAME_MAX_LENGTH),
			placeholder: t("premiumSponsorPlaceholder"),
		},
	});
	nicknameInput.addEventListener("input", () => {
		sponsorNickname = normalizeSponsorNickname(nicknameInput.value);
		nicknameInput.value = sponsorNickname;
		setError("");
	});
	const namedHint = sponsorField.createEl("p", {
		cls: isGate ? "weave-license-gate__field-hint" : "todo-license-field-hint",
		text: t("premiumSponsorHint"),
	});
	const anonNote = sponsorField.createEl("p", {
		cls: isGate ? "weave-license-gate__anonymous-note" : "todo-license-field-hint",
		text: t("premiumSponsorAnonymousNote"),
	});
	anonNote.hide();

	const setSponsorMode = (mode: SponsorDisplayPreference) => {
		sponsorDisplayMode = mode;
		namedBtn.classList.toggle("is-active", mode === "named");
		anonBtn.classList.toggle("is-active", mode === "anonymous");
		namedBtn.setAttribute("aria-pressed", mode === "named" ? "true" : "false");
		anonBtn.setAttribute("aria-pressed", mode === "anonymous" ? "true" : "false");
		if (mode === "named") {
			nicknameWrap.show();
			namedHint.show();
			anonNote.hide();
		} else {
			nicknameWrap.hide();
			namedHint.hide();
			anonNote.show();
		}
	};
	namedBtn.addEventListener("click", () => setSponsorMode("named"));
	anonBtn.addEventListener("click", () => setSponsorMode("anonymous"));

	const actions = root.createDiv({
		cls: isGate ? "weave-license-gate__actions" : "todo-license-actions",
	});
	const activateBtn = actions.createEl("button", {
		cls: isGate
			? "weave-license-gate__btn weave-license-gate__btn--primary"
			: "todo-license-submit",
		text: t("premiumActivateNow"),
		attr: { type: "button" },
	});

	// Keep error after actions in gate layout (matches series order: actions then alert).
	if (isGate) {
		root.appendChild(errorEl);
	}

	const resolveSponsorOptions = (): {
		sponsorNickname?: string;
		sponsorDisplayPreference?: SponsorDisplayPreference;
	} => {
		if (sponsorDisplayMode === "anonymous") {
			return { sponsorDisplayPreference: "anonymous" };
		}
		const nickname = normalizeSponsorNickname(sponsorNickname);
		return {
			sponsorNickname: nickname || undefined,
			sponsorDisplayPreference: nickname ? "named" : undefined,
		};
	};

	const canSubmit = (): boolean => {
		const cleaned = cleanActivationCodeInput(activationCode);
		if (!cleaned || cleaned.length < 64) return false;
		if (!isEmailFormatValid(email)) return false;
		if (!isGate) {
			if (email.trim().toLowerCase() !== emailConfirm.trim().toLowerCase()) {
				return false;
			}
		}
		if (sponsorDisplayMode === "named" && sponsorNickname && !isValidSponsorNickname(sponsorNickname)) {
			return false;
		}
		if (sponsorDisplayMode === "named" && !sponsorNickname) {
			// nickname optional at submit? Series requires valid choice — anonymous OR valid nickname
			return false;
		}
		return !isActivating;
	};

	async function persistActivatedLicense(licenseInfo: LicenseInfo): Promise<void> {
		upsertPluginLocalLicense(plugin, licenseInfo);
		syncPluginLicenseSettings(plugin);
		PremiumFeatureGuard.getInstance().applyResolvedLicenses({
			product: getPluginLicensedProduct(plugin),
			localLicenses: getPluginLocalLicenses(plugin),
			inheritedLicenses: getPluginInheritedLicenses(plugin),
		});
		await plugin.persistLicenseSettings();
		emitWeaveLicenseChanged(plugin.app);
		emitTodoPremiumUiStateChanged();
	}

	async function runActivation(opts?: { offline?: boolean }): Promise<void> {
		if (isGate) {
			emailConfirm = email;
		}
		const cleaned = cleanActivationCodeInput(activationCode);
		const mail = email.trim();
		if (!cleaned || !mail) {
			setError(t("premiumNeedCodeEmail"));
			return;
		}
		if (!isEmailFormatValid(mail)) {
			setError(t("premiumEmailInvalid"));
			return;
		}
		if (!isGate && mail.toLowerCase() !== emailConfirm.trim().toLowerCase()) {
			setError(t("premiumEmailMismatch"));
			return;
		}
		if (sponsorDisplayMode === "named" && !isValidSponsorNickname(sponsorNickname)) {
			setError(t("premiumSponsorInvalid"));
			return;
		}

		if (opts?.offline && !showOfflineActivateOption && !isBrowserOffline()) {
			return;
		}

		const attemptCheck = await ActivationAttemptLimiter.canAttemptActivation();
		if (!attemptCheck.canAttempt) {
			setError(attemptCheck.error || t("premiumTooManyAttempts"));
			return;
		}

		isActivating = true;
		activateBtn.setAttr("disabled", "true");
		activateBtn.classList.add("is-loading");
		setError("");

		try {
			if ((opts?.offline || (isGate && isBrowserOffline())) && (opts?.offline || showOfflineActivateOption || isBrowserOffline())) {
				if (isGate && isBrowserOffline()) {
					showOfflineActivateOption = true;
				}
				const offlineResult = await licenseManager.activateLicenseOffline(cleaned, mail, {
					targetProduct: getPluginLicensedProduct(plugin),
					...resolveSponsorOptions(),
				});
				if (offlineResult.success) {
					await ActivationAttemptLimiter.recordAttempt(true);
				} else {
					await ActivationAttemptLimiter.recordAttempt(false);
				}
				if (!offlineResult.success || !offlineResult.licenseInfo) {
					setError(offlineResult.error || t("premiumActivateFailed"));
					return;
				}
				await persistActivatedLicense(offlineResult.licenseInfo);
				if (!onSuccess) {
					new Notice(t("premiumActivateSuccess"));
				}
				onSuccess?.(offlineResult.licenseInfo);
				return;
			}

			const previousLocal = getPluginLocalLicenses(plugin).find(
				(license) => license.activationCode?.trim() === cleaned,
			);
			const result = await licenseManager.activateLicense(cleaned, mail, {
				targetProduct: getPluginLicensedProduct(plugin),
				previousDeviceFingerprint: previousLocal?.deviceFingerprint,
				...resolveSponsorOptions(),
			});

			if (result.success) {
				await ActivationAttemptLimiter.recordAttempt(true);
			} else if (!result.is_network_error) {
				await ActivationAttemptLimiter.recordAttempt(false);
			}

			if (!result.success || !result.licenseInfo) {
				setError(
					result.error || t("premiumActivateFailed"),
					Boolean(result.is_network_error),
				);
				return;
			}

			await persistActivatedLicense(result.licenseInfo);
			if (!onSuccess) {
				new Notice(t("premiumActivateSuccess"));
			}
			onSuccess?.(result.licenseInfo);
		} catch (error) {
			const networkError = isCloudLicenseNetworkError(error);
			if (!networkError) {
				await ActivationAttemptLimiter.recordAttempt(false);
			}
			setError(
				error instanceof Error ? error.message : t("premiumActivateFailed"),
				networkError,
			);
		} finally {
			isActivating = false;
			activateBtn.removeAttribute("disabled");
			activateBtn.classList.remove("is-loading");
		}
	}

	activateBtn.addEventListener("click", () => {
		if (!canSubmit() && sponsorDisplayMode === "named" && !sponsorNickname) {
			setError(t("premiumSponsorInvalid"));
			return;
		}
		void runActivation();
	});

	// Prefill draft credentials when present.
	const draft =
		getPluginLocalLicenses(plugin).find((license) => license.activationCode?.trim()) ||
		null;
	if (draft?.activationCode) {
		activationCode = draft.activationCode;
		codeInput.value = draft.activationCode;
		if (draft.boundEmail) {
			email = draft.boundEmail;
			emailInput.value = draft.boundEmail;
			if (emailConfirmInput) {
				emailConfirm = draft.boundEmail;
				emailConfirmInput.value = draft.boundEmail;
			}
		}
	}

	return {
		destroy: () => {
			host.empty();
		},
	};
}
