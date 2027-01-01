import { setIcon } from "obsidian";
import { applyObsidianTooltip } from "../utils/obsidian-tooltip";
import { el } from "./dom";
import { paintAccentTitle } from "./title-chrome";

export interface TodoSideDrawerHosts {
	title: string;
	closeLabel: string;
	placeholder?: string;
	/** Called after open state settles; use for host open-state bookkeeping. */
	onOpenChange?: (open: boolean) => void;
	/** Element that should receive focus when the drawer closes (usually the selected task). */
	getRestoreFocusEl?: () => HTMLElement | null;
}

export interface TodoSideDrawer {
	root: HTMLElement;
	body: HTMLElement;
	setOpen: (open: boolean) => void;
	isOpen: () => boolean;
	destroy: () => void;
}

/**
 * Right-edge overlay drawer chrome for the Todo leaf.
 * Host owns mounting; this module owns open/close, Esc, and focus handoff.
 */
export function createTodoSideDrawer(hosts: TodoSideDrawerHosts): TodoSideDrawer {
	let open = false;

	const root = el("div", {
		cls: "todo-side-drawer",
		attr: { "aria-hidden": "true" },
	});

	const backdrop = el("div", {
		cls: "todo-side-drawer__backdrop",
		parent: root,
		attr: { "aria-hidden": "true" },
	});

	const panel = el("div", {
		cls: "todo-side-drawer__panel",
		parent: root,
		attr: {
			role: "dialog",
			"aria-modal": "true",
			"aria-label": hosts.title,
			tabindex: "-1",
		},
	});

	const header = el("div", { cls: "todo-side-drawer__header", parent: panel });
	const titleEl = el("div", {
		cls: "todo-side-drawer__title",
		parent: header,
	});
	paintAccentTitle(titleEl, hosts.title, "blue");

	const closeBtn = el("button", {
		cls: ["clickable-icon", "todo-side-drawer__close"],
		parent: header,
		attr: { type: "button", "aria-label": hosts.closeLabel },
	});
	setIcon(closeBtn, "x");
	applyObsidianTooltip(closeBtn, hosts.closeLabel);

	const body = el("div", { cls: "todo-side-drawer__body", parent: panel });
	if (hosts.placeholder) {
		el("p", {
			cls: "todo-side-drawer__placeholder",
			text: hosts.placeholder,
			parent: body,
		});
	}

	const onKeyDown = (event: KeyboardEvent): void => {
		if (!open) return;
		if (event.key !== "Escape") return;
		event.preventDefault();
		event.stopPropagation();
		setOpen(false);
	};

	const setOpen = (next: boolean): void => {
		if (open === next) return;
		open = next;
		root.classList.toggle("is-open", next);
		root.setAttribute("aria-hidden", String(!next));
		if (next) {
			document.addEventListener("keydown", onKeyDown, true);
			window.requestAnimationFrame(() => {
				panel.focus({ preventScroll: true });
			});
		} else {
			document.removeEventListener("keydown", onKeyDown, true);
			const restore = hosts.getRestoreFocusEl?.();
			if (restore && typeof restore.focus === "function") {
				window.requestAnimationFrame(() => {
					restore.focus({ preventScroll: true });
				});
			}
		}
		hosts.onOpenChange?.(next);
	};

	backdrop.addEventListener("click", () => setOpen(false));
	closeBtn.addEventListener("click", () => setOpen(false));

	return {
		root,
		body,
		setOpen,
		isOpen: () => open,
		destroy: () => {
			document.removeEventListener("keydown", onKeyDown, true);
			open = false;
			root.remove();
		},
	};
}
