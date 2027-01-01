import type { TaskStatsSnapshot } from "../services/task-stats";
import { clearChildren, el } from "./dom";
import { renderStatusRings } from "./status-rings";

export interface StatsViewLabels {
	empty: string;
	status: string;
}

export function renderStatsView(
	host: HTMLElement,
	stats: TaskStatsSnapshot,
	labels: StatsViewLabels,
): void {
	clearChildren(host);
	const scroll = el("div", { cls: ["todo-scroll", "todo-stats"], parent: host });

	if (stats.total === 0) {
		el("div", {
			cls: "todo-empty",
			text: labels.empty,
			parent: scroll,
		});
		return;
	}

	renderStatusRings(scroll, stats.status, labels.status);
}
