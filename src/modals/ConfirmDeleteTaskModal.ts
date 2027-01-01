import { App, Modal, Setting } from "obsidian";

export interface ConfirmDeleteTaskLabels {
	title: string;
	body: string;
	confirm: string;
	cancel: string;
}

/**
 * Returns true when the user confirms deletion.
 * Uses Obsidian Modal (not window.confirm) for consistent plugin chrome.
 */
export function confirmDeleteTask(
	app: App,
	labels: ConfirmDeleteTaskLabels,
): Promise<boolean> {
	return new Promise((resolve) => {
		const modal = new ConfirmDeleteTaskModal(app, labels, (ok) => resolve(ok));
		modal.open();
	});
}

class ConfirmDeleteTaskModal extends Modal {
	private readonly labels: ConfirmDeleteTaskLabels;
	private readonly onDone: (ok: boolean) => void;
	private settled = false;

	constructor(app: App, labels: ConfirmDeleteTaskLabels, onDone: (ok: boolean) => void) {
		super(app);
		this.labels = labels;
		this.onDone = onDone;
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("todo-confirm-delete-modal");
		this.setTitle(this.labels.title);
		contentEl.createEl("p", {
			text: this.labels.body,
			cls: "todo-confirm-delete-modal__body",
		});

		new Setting(contentEl)
			.addButton((button) =>
				button.setButtonText(this.labels.cancel).onClick(() => {
					this.finish(false);
				}),
			)
			.addButton((button) =>
				button
					.setButtonText(this.labels.confirm)
					.setWarning()
					.onClick(() => {
						this.finish(true);
					}),
			);
	}

	onClose(): void {
		this.contentEl.empty();
		if (!this.settled) {
			this.settled = true;
			this.onDone(false);
		}
	}

	private finish(ok: boolean): void {
		if (this.settled) return;
		this.settled = true;
		this.onDone(ok);
		this.close();
	}
}
