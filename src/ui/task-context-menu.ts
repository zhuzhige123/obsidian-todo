import { Menu, type App } from "obsidian";
import type { ParsedTask, TaskPriority } from "../types";
import {
	addMenuSubmenuGroup,
	attachMenuApp,
	preferDomMenu,
} from "../utils/obsidian-menu";

export interface TaskContextMenuLabels {
	priority: string;
	priorityNone: string;
	priorityHighest: string;
	priorityHigh: string;
	priorityMedium: string;
	priorityLow: string;
	priorityLowest: string;
	setDue: string;
	addToMyDay: string;
	removeFromMyDay: string;
	deleteTask: string;
}

export interface ShowTaskContextMenuOptions {
	app: App;
	event: MouseEvent;
	task: ParsedTask;
	labels: TaskContextMenuLabels;
	inMyDay: boolean;
	onSetPriority: (priority: TaskPriority) => void;
	onRequestDue: () => void;
	onAddToMyDay?: () => void;
	onRemoveFromMyDay?: () => void;
	onDelete?: () => void;
}

const PRIORITY_ITEMS: Array<{
	priority: TaskPriority;
	labelKey: keyof Pick<
		TaskContextMenuLabels,
		| "priorityNone"
		| "priorityHighest"
		| "priorityHigh"
		| "priorityMedium"
		| "priorityLow"
		| "priorityLowest"
	>;
}> = [
	{ priority: null, labelKey: "priorityNone" },
	{ priority: "highest", labelKey: "priorityHighest" },
	{ priority: "high", labelKey: "priorityHigh" },
	{ priority: "medium", labelKey: "priorityMedium" },
	{ priority: "low", labelKey: "priorityLow" },
	{ priority: "lowest", labelKey: "priorityLowest" },
];

export function showTaskContextMenu(options: ShowTaskContextMenuOptions): void {
	const { event, task, labels } = options;
	event.preventDefault();
	event.stopPropagation();

	const menu = new Menu();
	preferDomMenu(menu);
	attachMenuApp(menu, options.app);

	addMenuSubmenuGroup(menu, { title: labels.priority, icon: "flag" }, (sub) => {
		for (const item of PRIORITY_ITEMS) {
			sub.addItem((menuItem) => {
				menuItem
					.setTitle(labels[item.labelKey])
					.setChecked(task.priority === item.priority)
					.onClick(() => {
						options.onSetPriority(item.priority);
					});
			});
		}
	});

	menu.addItem((item) => {
		item
			.setTitle(labels.setDue)
			.setIcon("calendar")
			.onClick(() => {
				options.onRequestDue();
			});
	});

	const showRemoveMyDay = options.inMyDay && !!options.onRemoveFromMyDay;
	const showAddMyDay = !showRemoveMyDay && !task.completed && !!options.onAddToMyDay;
	if (showRemoveMyDay || showAddMyDay || options.onDelete) {
		menu.addSeparator();
	}

	if (showRemoveMyDay) {
		menu.addItem((item) => {
			item
				.setTitle(labels.removeFromMyDay)
				.setIcon("minus")
				.onClick(() => {
					options.onRemoveFromMyDay?.();
				});
		});
	} else if (showAddMyDay) {
		menu.addItem((item) => {
			item
				.setTitle(labels.addToMyDay)
				.setIcon("sun")
				.onClick(() => {
					options.onAddToMyDay?.();
				});
		});
	}

	if (options.onDelete) {
		menu.addItem((item) => {
			item
				.setTitle(labels.deleteTask)
				.setIcon("trash")
				.onClick(() => {
					options.onDelete?.();
				});
		});
	}

	menu.showAtMouseEvent(event);
}
