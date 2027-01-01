import { setIcon, setTooltip, type App } from "obsidian";
import type TodoPlugin from "../main";
import {
	FREE_FEATURE_DISPLAY_ORDER,
	TODO_PREMIUM_FEATURE_ORDER,
	type TodoFreeFeatureId,
} from "../services/premium/todo-premium-features";
import { resolveFeatureMetadata } from "../services/premium/PremiumFeatureGuard";
import { mountLicenseActivationForm } from "./license-activation-form";
import { showLicensePurchaseMenu } from "./license-purchase-menu";
import {
	formatActivationCodeTail,
	formatMaskedActivationCode,
	normalizeSponsorNickname,
} from "../utils/sponsor-nickname";
import type { LicenseInfo } from "../types/license";
import type { MessageKey } from "../i18n/messages";

export type TodoActivationGatePanel = "activate" | "compare" | "thanks" | "success";

export interface OpenTodoActivationPromptOptions {
	app: App;
	featureId: string;
	hostClass: string;
	onOpenSettings: () => void;
	onClose: () => void;
	initialPanel?: "activate" | "compare";
	compareOnly?: boolean;
}

const FREE_FEATURE_I18N: Record<
	TodoFreeFeatureId,
	{ name: MessageKey; description: MessageKey }
> = {
	"my-day": {
		name: "todo.free.features.myDay.name",
		description: "todo.free.features.myDay.description",
	},
	"suggest-basic": {
		name: "todo.free.features.suggestBasic.name",
		description: "todo.free.features.suggestBasic.description",
	},
	"day-basic": {
		name: "todo.free.features.dayBasic.name",
		description: "todo.free.features.dayBasic.description",
	},
	"task-list": {
		name: "todo.free.features.taskList.name",
		description: "todo.free.features.taskList.description",
	},
	"create-task": {
		name: "todo.free.features.createTask.name",
		description: "todo.free.features.createTask.description",
	},
	"due-date": {
		name: "todo.free.features.dueDate.name",
		description: "todo.free.features.dueDate.description",
	},
	nesting: {
		name: "todo.free.features.nesting.name",
		description: "todo.free.features.nesting.description",
	},
	"plain-search": {
		name: "todo.free.features.plainSearch.name",
		description: "todo.free.features.plainSearch.description",
	},
};

function resolveTodoPlugin(app: App): TodoPlugin | null {
	const plugins = (
		app as App & {
			plugins?: { getPlugin?: (id: string) => unknown };
		}
	).plugins;
	const plugin = plugins?.getPlugin?.("todo");
	return plugin && typeof plugin === "object" ? (plugin as TodoPlugin) : null;
}

/** Mount on the focused Obsidian window body (incl. popout), never trapped by leaf overflow. */
function resolveGateMountDocument(app: App): Document {
	try {
		const fromWorkspace = app.workspace?.containerEl?.ownerDocument;
		if (fromWorkspace?.body) {
			return fromWorkspace;
		}
	} catch {
		/* fall through */
	}
	if (typeof activeDocument !== "undefined" && activeDocument?.body) {
		return activeDocument;
	}
	return document;
}

function formatIndex(index: number): string {
	return String(index).padStart(2, "0");
}

/**
 * Series weave-license-gate activation overlay (activate / compare / thanks / success).
 */
export function openTodoActivationPrompt(
	options: OpenTodoActivationPromptOptions,
): void {
	const resolved = resolveTodoPlugin(options.app);
	if (!resolved) {
		return;
	}
	const plugin = resolved;

	const mountDoc = resolveGateMountDocument(options.app);
	const existing = mountDoc.body.querySelector(`.${options.hostClass}`);
	existing?.remove();

	const t = (key: MessageKey, vars?: Record<string, string | number>) =>
		plugin.t(key, vars);

	let panel: TodoActivationGatePanel =
		options.initialPanel === "compare" || options.compareOnly ? "compare" : "activate";
	let compareReturnPanel: "activate" | "thanks" | "success" = "activate";
	let thanksEmail = "";
	let thanksCodeTail = "";
	let thanksNickname = "";
	let thanksMaskedCode = "";

	const overlay = mountDoc.body.createDiv({
		cls: `${options.hostClass} activation-prompt-overlay`,
		attr: { role: "dialog", "aria-modal": "true", tabindex: "-1" },
	});
	mountDoc.body.classList.add("weave-activation-prompt-open");

	const close = () => {
		mountDoc.body.classList.remove("weave-activation-prompt-open");
		overlay.remove();
		options.onClose();
	};

	overlay.addEventListener("click", (event) => {
		if (event.target === overlay) close();
	});

	const prompt = overlay.createDiv({
		cls: "activation-prompt weave-license-gate",
		attr: { role: "document", tabindex: "-1" },
	});

	const closeBtn = prompt.createEl("button", {
		cls: "clickable-icon weave-license-gate__close",
		attr: {
			type: "button",
			"aria-label": t("premiumGateClose"),
		},
	});
	setIcon(closeBtn, "x");
	setTooltip(closeBtn, t("premiumGateClose"));
	closeBtn.addEventListener("click", (event) => {
		event.preventDefault();
		event.stopPropagation();
		close();
	});

	const meta = resolveFeatureMetadata(options.featureId);

	const renderCatalogueColumn = (
		parent: HTMLElement,
		opts: {
			tierId: string;
			tierClass: string;
			tierLabel: string;
			blurb: string;
			highlighted?: boolean;
			rows: Array<{
				key: string;
				index: number;
				name: string;
				description?: string;
				badge: "shared" | "plus";
				featureId?: string;
				isIncludesAllBasic?: boolean;
			}>;
		},
	): void => {
		const column = parent.createEl("section", {
			cls: `catalogue-column catalogue-column--${opts.tierClass}${opts.highlighted ? " is-highlighted" : ""}`,
			attr: { "aria-labelledby": opts.tierId },
		});
		const head = column.createEl("header", { cls: "catalogue-column-head" });
		head.createSpan({
			cls: `catalogue-tier catalogue-tier--${opts.tierClass}`,
			attr: { id: opts.tierId },
			text: opts.tierLabel,
		});
		head.createEl("p", { cls: "catalogue-blurb", text: opts.blurb });
		const list = column.createEl("ul", { cls: "catalogue-list", attr: { role: "list" } });
		for (const row of opts.rows) {
			const active = Boolean(row.featureId && row.featureId === options.featureId);
			const item = list.createEl("li", {
				cls: `catalogue-row${active ? " is-active" : ""}${row.isIncludesAllBasic ? " is-includes-all" : ""}`,
			});
			if (row.description) item.title = row.description;
			item.createSpan({
				cls: "catalogue-index",
				text: formatIndex(row.index),
				attr: { "aria-hidden": "true" },
			});
			const body = item.createDiv({ cls: "catalogue-body" });
			body.createSpan({ cls: "catalogue-name", text: row.name });
			if (row.description) {
				body.createSpan({ cls: "catalogue-desc", text: row.description });
			}
			item.createSpan({
				cls: `catalogue-badge catalogue-badge--${row.badge}`,
				text: row.badge === "shared" ? t("premiumCompareShared") : t("premiumComparePlus"),
			});
		}
	};

	const paint = (): void => {
		while (prompt.childElementCount > 1) {
			prompt.lastElementChild?.remove();
		}
		prompt.classList.toggle("weave-license-gate--compare", panel === "compare");
		prompt.classList.toggle("weave-license-gate--thanks", panel === "thanks");
		prompt.classList.toggle("weave-license-gate--success", panel === "success");

		if (panel === "activate") {
			const brand = prompt.createDiv({ cls: "weave-license-gate__brand" });
			brand.createEl("p", {
				cls: "weave-license-gate__eyebrow",
				text: t("premiumGateBrand"),
			});
			brand.createEl("h2", {
				cls: "weave-license-gate__title",
				text: t("premiumGateHeading"),
			});
			brand.createEl("p", {
				cls: "weave-license-gate__subtitle",
				text: meta.description || t("premiumGateDesc"),
			});

			const formHost = prompt.createDiv();
			mountLicenseActivationForm({
				plugin,
				host: formHost,
				presentation: "gate",
				onSuccess: (licenseInfo) => {
					handleActivationSuccess(licenseInfo);
				},
			});

			const nav = prompt.createEl("nav", {
				cls: "weave-license-secondary-nav",
				attr: { "aria-label": t("premiumSecondaryActions") },
			});
			const compareBtn = nav.createEl("button", {
				cls: "clickable-icon weave-license-secondary-nav__link",
				text: t("premiumFeatureCompare"),
				attr: { type: "button" },
			});
			compareBtn.addEventListener("click", () => {
				compareReturnPanel = "activate";
				panel = "compare";
				paint();
			});
			nav.createSpan({
				cls: "weave-license-secondary-nav__sep",
				text: "·",
				attr: { "aria-hidden": "true" },
			});
			const buy = nav.createEl("button", {
				cls: "clickable-icon weave-license-secondary-nav__link weave-license-secondary-nav__buy weave-license-purchase-link",
				text: t("premiumBuy"),
				attr: { type: "button" },
			});
			buy.addEventListener("click", (event) => {
				showLicensePurchaseMenu(event, options.app, plugin);
			});

			prompt.createEl("p", {
				cls: "weave-license-gate__assurance",
				text: t("premiumGateAssurance"),
			});
			return;
		}

		if (panel === "thanks") {
			const thanks = prompt.createDiv({ cls: "weave-license-gate__thanks" });
			thanks.createEl("p", {
				cls: "weave-license-gate__eyebrow",
				text: t("premiumGateBrand"),
			});
			const icon = thanks.createDiv({
				cls: "weave-license-gate__thanks-icon",
				attr: { "aria-hidden": "true" },
			});
			setIcon(icon, "check");
			thanks.createEl("h2", {
				cls: "weave-license-gate__title weave-license-gate__title--center",
				text: t("premiumGateThanksHeading"),
			});
			thanks.createEl("p", {
				cls: "weave-license-gate__subtitle weave-license-gate__subtitle--center",
				text: t("premiumGateThanksSubtitle"),
			});
			if (thanksEmail || thanksCodeTail) {
				thanks.createEl("p", {
					cls: "weave-license-gate__thanks-meta",
					text: t("premiumGateThanksMeta", {
						email: thanksEmail || "—",
						tail: thanksCodeTail || "----",
					}),
				});
			}
			const start = thanks.createEl("button", {
				cls: "weave-license-gate__btn weave-license-gate__btn--primary",
				text: t("premiumGateStartUsing"),
				attr: { type: "button" },
			});
			start.addEventListener("click", close);
			const compareLink = thanks.createEl("button", {
				cls: "weave-license-gate__text-link",
				text: t("premiumFeatureCompare"),
				attr: { type: "button" },
			});
			compareLink.addEventListener("click", () => {
				compareReturnPanel = "thanks";
				panel = "compare";
				paint();
			});
			thanks.createEl("p", {
				cls: "weave-license-gate__assurance",
				text: t("premiumGateThanksFooter"),
			});
			return;
		}

		if (panel === "success") {
			const success = prompt.createDiv({ cls: "weave-license-gate__success" });
			success.createEl("p", {
				cls: "weave-license-gate__eyebrow",
				text: t("premiumGateBrand"),
			});
			const head = success.createDiv({ cls: "weave-license-gate__success-head" });
			const icon = head.createDiv({
				cls: "weave-license-gate__thanks-icon weave-license-gate__thanks-icon--inline",
				attr: { "aria-hidden": "true" },
			});
			setIcon(icon, "check");
			const headCopy = head.createDiv({ cls: "weave-license-gate__success-head-copy" });
			headCopy.createEl("h2", {
				cls: "weave-license-gate__title",
				text: t("premiumGateSuccessHeading"),
			});
			headCopy.createEl("p", {
				cls: "weave-license-gate__subtitle",
				text: t("premiumGateSuccessSubtitle"),
			});

			if (thanksNickname) {
				success.createEl("p", {
					cls: "weave-license-gate__thanks-attribution weave-license-gate__thanks-attribution--success",
					text: t("premiumGateThanksAttribution", { nickname: thanksNickname }),
				});
			}

			const receipt = success.createDiv({
				cls: "weave-license-gate__receipt",
				attr: { role: "list" },
			});
			const addReceipt = (label: string, valueNode: (row: HTMLElement) => void) => {
				const row = receipt.createDiv({
					cls: "weave-license-gate__receipt-row",
					attr: { role: "listitem" },
				});
				row.createSpan({ cls: "weave-license-gate__receipt-label", text: label });
				valueNode(row);
			};
			addReceipt(t("premiumGateReceiptVersion"), (row) => {
				const value = row.createSpan({ cls: "weave-license-gate__receipt-value" });
				value.appendText(t("premiumGateReceiptPremium"));
				value.createSpan({
					cls: "weave-license-gate__receipt-badge",
					text: t("premiumGateReceiptActivatedBadge"),
				});
			});
			if (thanksEmail) {
				addReceipt(t("premiumEmailLabel"), (row) => {
					row.createSpan({
						cls: "weave-license-gate__receipt-value",
						text: thanksEmail,
					});
				});
			}
			if (thanksNickname) {
				addReceipt(t("premiumSponsorShort"), (row) => {
					const value = row.createSpan({ cls: "weave-license-gate__receipt-value" });
					value.appendText(thanksNickname);
					value.createSpan({
						cls: "weave-license-gate__receipt-public-tag",
						text: t("premiumSponsorPublicTag"),
					});
				});
			}
			if (thanksMaskedCode) {
				addReceipt(t("premiumCodeLabel"), (row) => {
					row.createSpan({
						cls: "weave-license-gate__receipt-value weave-license-gate__receipt-mono",
						text: thanksMaskedCode,
					});
				});
			}
			addReceipt(t("premiumGateReceiptStatus"), (row) => {
				const value = row.createSpan({
					cls: "weave-license-gate__receipt-value weave-license-gate__receipt-status",
				});
				value.createSpan({
					cls: "weave-license-gate__receipt-dot",
					attr: { "aria-hidden": "true" },
				});
				value.appendText(` ${t("premiumGateReceiptStatusActive")}`);
			});

			const actions = success.createDiv({ cls: "weave-license-gate__success-actions" });
			const done = actions.createEl("button", {
				cls: "weave-license-gate__btn weave-license-gate__btn--primary",
				text: t("premiumGateSuccessDone"),
				attr: { type: "button" },
			});
			done.addEventListener("click", close);
			const compare = actions.createEl("button", {
				cls: "weave-license-gate__btn weave-license-gate__btn--ghost",
				text: t("premiumFeatureCompare"),
				attr: { type: "button" },
			});
			compare.addEventListener("click", () => {
				compareReturnPanel = "success";
				panel = "compare";
				paint();
			});
			success.createEl("p", {
				cls: "weave-license-gate__assurance",
				text: t("premiumGateSuccessFooter"),
			});
			return;
		}

		const head = prompt.createEl("header", { cls: "weave-license-gate__compare-head" });
		const headMain = head.createDiv({ cls: "weave-license-gate__compare-head-main" });
		headMain.createEl("h2", {
			cls: "weave-license-gate__compare-title weave-with-accent-bar weave-accent-purple",
			text: t("premiumFeatureCompare"),
		});
		headMain.createEl("p", {
			cls: "weave-license-gate__compare-desc",
			text: `${meta.name} · ${t("premiumCompareLockedHint")}`,
		});
		const back = head.createEl("button", {
			cls: "clickable-icon weave-license-gate__back",
			text: options.compareOnly
				? t("premiumGateBack")
				: compareReturnPanel === "activate"
					? t("premiumGateBackToActivate")
					: t("premiumGateBack"),
			attr: { type: "button" },
		});
		back.addEventListener("click", () => {
			if (options.compareOnly) {
				close();
				return;
			}
			panel = compareReturnPanel;
			paint();
		});

		const content = prompt.createDiv({ cls: "activation-prompt-content" });
		const catalogue = content.createDiv({
			cls: "catalogue",
			attr: { role: "group" },
		});

		const freeRows = FREE_FEATURE_DISPLAY_ORDER.map((id, index) => {
			const keys = FREE_FEATURE_I18N[id];
			return {
				key: id,
				index: index + 1,
				name: t(keys.name),
				description: t(keys.description),
				badge: "shared" as const,
				featureId: id,
			};
		});

		const premiumRows = [
			{
				key: "premium-includes",
				index: 1,
				name: t("premiumCompareIncludesAllBasic"),
				description: "",
				badge: "shared" as const,
				isIncludesAllBasic: true,
			},
			...TODO_PREMIUM_FEATURE_ORDER.map((id, index) => {
				const item = resolveFeatureMetadata(id);
				return {
					key: `premium-${id}`,
					index: freeRows.length + 1 + index,
					name: item.name,
					description: item.description,
					badge: "plus" as const,
					featureId: id,
				};
			}),
		];

		renderCatalogueColumn(catalogue, {
			tierId: "todo-activation-catalogue-basic-tier",
			tierClass: "basic",
			tierLabel: t("premiumCompareBasic"),
			blurb: t("premiumCompareBasicBlurb"),
			rows: freeRows,
		});
		renderCatalogueColumn(catalogue, {
			tierId: "todo-activation-catalogue-premium-tier",
			tierClass: "premium",
			tierLabel: t("premiumComparePremium"),
			blurb: t("premiumComparePremiumBlurb"),
			highlighted: true,
			rows: premiumRows,
		});
	};

	function handleActivationSuccess(licenseInfo: LicenseInfo): void {
		thanksEmail = String(licenseInfo.boundEmail || "").trim();
		thanksCodeTail = formatActivationCodeTail(String(licenseInfo.activationCode || ""));
		thanksMaskedCode = formatMaskedActivationCode(String(licenseInfo.activationCode || ""));
		thanksNickname = normalizeSponsorNickname(licenseInfo.sponsorNickname);
		plugin.refreshOpenViews();
		if (thanksNickname) {
			compareReturnPanel = "success";
			panel = "success";
		} else {
			compareReturnPanel = "thanks";
			panel = "thanks";
		}
		paint();
	}

	overlay.addEventListener("keydown", (event) => {
		if (event.key !== "Escape") return;
		if (panel === "compare" && !options.compareOnly) {
			panel = compareReturnPanel;
			paint();
			return;
		}
		close();
	});

	paint();
}
