/**
 * 视图位置：内容区 ↔ 侧边栏（移动端侧栏抽屉同一套 leaf）。
 */
import { ItemView, WorkspaceLeaf, WorkspaceWindow } from "obsidian";

export type ViewLocation = "center" | "left" | "right";

export function getLeafLocation(leaf: WorkspaceLeaf): ViewLocation {
	const workspace = leaf.view.app.workspace;
	const root = leaf.getRoot();

	try {
		const container =
			typeof leaf.getContainer === "function" ? leaf.getContainer() : null;
		if (container instanceof WorkspaceWindow) {
			return "center";
		}
	} catch {
		/* ignore */
	}

	if (root === workspace.rootSplit) {
		return "center";
	}
	if (root === workspace.leftSplit) {
		return "left";
	}
	if (root === workspace.rightSplit) {
		return "right";
	}

	const containerEl = leaf.view instanceof ItemView ? leaf.view.containerEl : null;
	if (containerEl?.closest(".workspace-split.mod-left-split")) {
		return "left";
	}
	if (containerEl?.closest(".workspace-split.mod-right-split")) {
		return "right";
	}
	if (containerEl?.closest(".workspace-split.mod-root")) {
		return "center";
	}

	return "right";
}

export function isInSidebar(leaf: WorkspaceLeaf): boolean {
	const location = getLeafLocation(leaf);
	return location === "left" || location === "right";
}

export function isInCenter(leaf: WorkspaceLeaf): boolean {
	return getLeafLocation(leaf) === "center";
}

/**
 * 将视图移动到内容区或侧栏。已在目标区域则直接成功。
 */
export async function moveViewToLocation(
	view: ItemView,
	targetLocation: ViewLocation,
): Promise<boolean> {
	if (getLeafLocation(view.leaf) === targetLocation) {
		return true;
	}

	const workspace = view.app.workspace;
	await new Promise<void>((resolve) => {
		workspace.onLayoutReady(() => resolve());
	});

	const viewType = view.getViewType();
	const currentState = view.getState();
	const currentLeaf = view.leaf;

	let newLeaf: WorkspaceLeaf | null = null;
	if (targetLocation === "center") {
		newLeaf = workspace.getLeaf("tab");
	} else if (targetLocation === "left") {
		newLeaf = workspace.getLeftLeaf(false);
	} else {
		newLeaf = workspace.getRightLeaf(false);
	}

	if (!newLeaf) {
		return false;
	}
	if (newLeaf === currentLeaf) {
		return true;
	}

	await newLeaf.setViewState({
		type: viewType,
		state: currentState,
		active: true,
	});
	currentLeaf.detach();
	await workspace.revealLeaf(newLeaf);
	return true;
}
