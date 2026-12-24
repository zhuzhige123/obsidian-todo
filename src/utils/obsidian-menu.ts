import type { App, IconName, Menu, MenuItem } from "obsidian";

/** Obsidian MenuItem 的 submenu API（类型未公开，运行时稳定）。 */
type MenuItemWithSubmenu = MenuItem & { setSubmenu: () => Menu };

export function getMenuSubmenu(item: MenuItem): Menu {
	return (item as MenuItemWithSubmenu).setSubmenu();
}

/** 挂上 app，子菜单定位更稳。 */
export function attachMenuApp(menu: Menu, app: App): Menu {
	(menu as Menu & { app?: App }).app = app;
	return menu;
}

/** 强制 DOM 菜单：原生菜单对 submenu / showAtPosition 不稳定。 */
export function preferDomMenu(menu: Menu): void {
	menu.setUseNativeMenu?.(false);
}

export function addMenuSubmenuGroup(
	parentMenu: Menu,
	group: { title: string; icon?: IconName },
	populate: (subMenu: Menu) => void,
): void {
	parentMenu.addItem((item) => {
		item.setTitle(group.title);
		if (group.icon) item.setIcon(group.icon);
		populate(getMenuSubmenu(item));
	});
}
