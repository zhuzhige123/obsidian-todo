import { el } from "./dom";

/** Find a mounted `.todo-task` by `data-id` under `host`. */
export function findTaskRowById(host: HTMLElement, taskId: string): HTMLElement | null {
	const rows = host.querySelectorAll(".todo-task[data-id]");
	for (let i = 0; i < rows.length; i++) {
		const row = rows[i];
		if (row.instanceOf(HTMLElement) && row.getAttribute("data-id") === taskId) {
			return row;
		}
	}
	return null;
}

/** Find a row whose `data-id` appears as a remap key or value. */
export function findTaskRowByRemapIds(
	host: HTMLElement,
	remaps: Map<string, string>,
): HTMLElement | null {
	for (const [from, to] of remaps) {
		const row = findTaskRowById(host, from) ?? findTaskRowById(host, to);
		if (row) return row;
	}
	return null;
}

export interface PruneEmptyChildrenRailOptions {
	/**
	 * When the last child leaves, replace the parent's twist control with a
	 * spacer (used for in-place task removal). Draft cleanup only clears
	 * `has-children`.
	 */
	replaceTwistWithSpacer?: boolean;
}

/**
 * If `inner` is an empty `.todo-tree-children__inner`, remove its rail and
 * clear the parent's `has-children` chrome.
 */
export function pruneEmptyChildrenRail(
	inner: HTMLElement,
	options: PruneEmptyChildrenRailOptions = {},
): void {
	if (!inner.classList.contains("todo-tree-children__inner")) return;
	if (inner.childElementCount > 0) return;
	const children = inner.parentElement;
	if (!(children instanceof HTMLElement) || !children.classList.contains("todo-tree-children")) {
		return;
	}
	const treeNode = children.parentElement;
	children.remove();
	if (!(treeNode instanceof HTMLElement)) return;
	const parentRow = treeNode.querySelector(":scope > .todo-task");
	parentRow?.classList.remove("has-children");
	if (!options.replaceTwistWithSpacer || !(parentRow instanceof HTMLElement)) return;
	const twist = parentRow.querySelector(":scope > .todo-task__twist");
	if (!(twist instanceof HTMLElement)) return;
	const spacer = el("span", {
		cls: "todo-task__twist-spacer",
		attr: { "aria-hidden": "true" },
	});
	twist.replaceWith(spacer);
}
