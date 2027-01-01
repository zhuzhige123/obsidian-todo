import { Menu, type App } from "obsidian";
import type TodoPlugin from "../main";
import {
	LIFETIME_LICENSE_PAYPAL_IR_PURCHASE_URL,
	LIFETIME_LICENSE_PAYPAL_READER_PURCHASE_URL,
	LIFETIME_LICENSE_PURCHASE_URL,
	WEAVE_SERIES_PAYPAL_PURCHASE_URL,
	WEAVE_SUPPORT_EMAIL,
} from "../config/weave-links";
import { openLicensePurchaseCommunityPromoModal } from "../modals/LicensePurchaseCommunityPromoModal";
import { attachMenuApp, getMenuSubmenu, preferDomMenu } from "../utils/obsidian-menu";
import { openExternalHref, openObsidianWebUrl } from "../utils/open-web-url";

function openPurchaseUrl(app: App, url: string): void {
	const normalized = String(url || "").trim();
	if (!normalized) return;
	if (normalized.startsWith("mailto:")) {
		openExternalHref(normalized);
		return;
	}
	void openObsidianWebUrl(app, normalized);
}

/** Series purchase options menu (WeChat/Alipay · PayPal submenu · community · email). */
export function showLicensePurchaseMenu(
	event: MouseEvent,
	app: App,
	plugin: TodoPlugin,
): void {
	event.preventDefault();
	event.stopPropagation();

	const t = (key: Parameters<TodoPlugin["t"]>[0], vars?: Record<string, string | number>) =>
		plugin.t(key, vars);
	const menu = new Menu();
	attachMenuApp(menu, app);
	preferDomMenu(menu);

	menu.addItem((item) => {
		item.setTitle(t("purchaseOptionMainland"));
		item.setIcon("store");
		item.onClick(() => {
			openPurchaseUrl(app, LIFETIME_LICENSE_PURCHASE_URL);
		});
	});

	menu.addItem((item) => {
		item.setTitle(t("purchaseOptionPaypal"));
		item.setIcon("globe");
		const subMenu = getMenuSubmenu(item);
		attachMenuApp(subMenu, app);
		preferDomMenu(subMenu);

		subMenu.addItem((subItem) => {
			subItem.setTitle(t("purchaseOptionPaypalReader"));
			subItem.setIcon("book-open");
			subItem.onClick(() => {
				openPurchaseUrl(app, LIFETIME_LICENSE_PAYPAL_READER_PURCHASE_URL);
			});
		});

		subMenu.addItem((subItem) => {
			subItem.setTitle(t("purchaseOptionPaypalIR"));
			subItem.setIcon("calendar");
			subItem.onClick(() => {
				openPurchaseUrl(app, LIFETIME_LICENSE_PAYPAL_IR_PURCHASE_URL);
			});
		});

		subMenu.addItem((subItem) => {
			subItem.setTitle(t("purchaseOptionPaypalSeries"));
			subItem.setIcon("layers");
			subItem.onClick(() => {
				openPurchaseUrl(app, WEAVE_SERIES_PAYPAL_PURCHASE_URL);
			});
		});
	});

	menu.addItem((item) => {
		item.setTitle(t("purchaseOptionCommunityPromo"));
		item.setIcon("share-2");
		item.onClick(() => {
			activeWindow.setTimeout(() => {
				openLicensePurchaseCommunityPromoModal(app, plugin);
			}, 0);
		});
	});

	menu.addSeparator();

	menu.addItem((item) => {
		item.setTitle(t("purchaseOptionEmailSupport", { email: WEAVE_SUPPORT_EMAIL }));
		item.setIcon("mail");
		item.onClick(() => {
			openExternalHref(
				`mailto:${WEAVE_SUPPORT_EMAIL}?subject=${encodeURIComponent("Weave Todo purchase support")}`,
			);
		});
	});

	menu.showAtMouseEvent(event);
}
