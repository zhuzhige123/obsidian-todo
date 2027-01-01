import { App, Modal, Setting } from "obsidian";
import type TodoPlugin from "../main";
import { WEAVE_SUPPORT_EMAIL } from "../config/weave-links";
import { openExternalHref } from "../utils/open-web-url";

export class LicensePurchaseCommunityPromoModal extends Modal {
	private readonly plugin: TodoPlugin;

	constructor(app: App, plugin: TodoPlugin) {
		super(app);
		this.plugin = plugin;
	}

	onOpen(): void {
		const { contentEl } = this;
		const t = (key: Parameters<TodoPlugin["t"]>[0], vars?: Record<string, string | number>) =>
			this.plugin.t(key, vars);
		contentEl.empty();
		contentEl.addClass("todo-license-purchase-community-promo-modal");
		this.setTitle(t("purchaseCommunityPromoTitle"));

		const body = contentEl.createEl("p", {
			text: t("purchaseCommunityPromoBody"),
		});
		body.addClass("todo-license-purchase-community-promo-modal__body");
		body.addClass("weave-exam-license-purchase-community-promo-modal__body");

		new Setting(contentEl)
			.addButton((button) =>
				button
					.setButtonText(t("purchaseCommunityPromoEmail"))
					.setCta()
					.onClick(() => {
						const subject = t("purchaseCommunityPromoMailSubject");
						openExternalHref(
							`mailto:${WEAVE_SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}`,
						);
						this.close();
					}),
			)
			.addButton((button) =>
				button.setButtonText(t("purchaseCommunityPromoClose")).onClick(() => {
					this.close();
				}),
			);
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

export function openLicensePurchaseCommunityPromoModal(
	app: App,
	plugin: TodoPlugin,
): void {
	new LicensePurchaseCommunityPromoModal(app, plugin).open();
}
