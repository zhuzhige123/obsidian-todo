import type { TodoPluginData } from "../types";
import { toLocalDateKey } from "../utils/dates";

/**
 * My Day is plugin-local focus state (not written into markdown).
 * Resets when the local calendar day rolls over.
 *
 * Display membership is resolved separately: pins ∪ due-today − dismissals.
 */
export class MyDayStore {
	private data: TodoPluginData;

	constructor(data: TodoPluginData) {
		this.data = data;
		this.ensureToday();
	}

	/** Rebind to plugin data; returns true when the calendar day rolled. */
	replaceData(data: TodoPluginData): boolean {
		this.data = data;
		return this.ensureToday();
	}

	/**
	 * Reset My Day when the local calendar day changes.
	 * @returns true when date/ids were mutated (caller should persist).
	 */
	ensureToday(today: string = toLocalDateKey()): boolean {
		if (this.data.myDayDate === today) return false;
		this.data.myDayDate = today;
		this.data.myDayIds = [];
		this.data.myDayDismissedIds = [];
		return true;
	}

	getDate(): string {
		this.ensureToday();
		return this.data.myDayDate;
	}

	/** Explicit pins only — use resolveMyDayTasks + expandMyDayVisibleTasks for UI. */
	getIds(): string[] {
		this.ensureToday();
		return [...this.data.myDayIds];
	}

	getDismissedIds(): string[] {
		this.ensureToday();
		return [...(this.data.myDayDismissedIds ?? [])];
	}

	has(id: string): boolean {
		this.ensureToday();
		return this.data.myDayIds.includes(id);
	}

	isDismissed(id: string): boolean {
		this.ensureToday();
		return (this.data.myDayDismissedIds ?? []).includes(id);
	}

	add(id: string): boolean {
		this.ensureToday();
		let changed = false;
		if (this.clearDismiss(id)) changed = true;
		if (!this.data.myDayIds.includes(id)) {
			this.data.myDayIds.push(id);
			changed = true;
		}
		return changed;
	}

	remove(id: string): boolean {
		this.ensureToday();
		const before = this.data.myDayIds.length;
		this.data.myDayIds = this.data.myDayIds.filter((x) => x !== id);
		return this.data.myDayIds.length !== before;
	}

	/**
	 * Hide an auto due-today task from My Day for the rest of today.
	 * Also drops any explicit pin.
	 */
	dismiss(id: string): boolean {
		this.ensureToday();
		let changed = this.remove(id);
		if (!this.data.myDayDismissedIds) this.data.myDayDismissedIds = [];
		if (!this.data.myDayDismissedIds.includes(id)) {
			this.data.myDayDismissedIds.push(id);
			changed = true;
		}
		return changed;
	}

	clearDismiss(id: string): boolean {
		this.ensureToday();
		const list = this.data.myDayDismissedIds ?? [];
		const next = list.filter((x) => x !== id);
		if (next.length === list.length) return false;
		this.data.myDayDismissedIds = next;
		return true;
	}

	/**
	 * Drop ids that no longer exist in the index (after day roll if needed).
	 * @returns true when date/ids were mutated (caller should persist).
	 */
	pruneMissing(existingIds: Set<string>, today: string = toLocalDateKey()): boolean {
		let changed = this.ensureToday(today);
		const next = this.data.myDayIds.filter((id) => existingIds.has(id));
		if (next.length !== this.data.myDayIds.length) {
			this.data.myDayIds = next;
			changed = true;
		}
		const dismissed = this.data.myDayDismissedIds ?? [];
		const nextDismissed = dismissed.filter((id) => existingIds.has(id));
		if (nextDismissed.length !== dismissed.length) {
			this.data.myDayDismissedIds = nextDismissed;
			changed = true;
		}
		return changed;
	}

	/**
	 * Rewrite stored ids after fingerprint drift (due edit, rename, line shift).
	 * Preserves My Day membership when the logical task still exists.
	 */
	remapIds(remaps: Map<string, string>): boolean {
		this.ensureToday();
		if (remaps.size === 0) return false;
		const pinsChanged = remapIdList(this.data.myDayIds, remaps, (next) => {
			this.data.myDayIds = next;
		});
		if (!this.data.myDayDismissedIds) this.data.myDayDismissedIds = [];
		const dismissedChanged = remapIdList(
			this.data.myDayDismissedIds,
			remaps,
			(next) => {
				this.data.myDayDismissedIds = next;
			},
		);
		return pinsChanged || dismissedChanged;
	}
}

function remapIdList(
	ids: string[],
	remaps: Map<string, string>,
	assign: (next: string[]) => void,
): boolean {
	let changed = false;
	const next: string[] = [];
	const seen = new Set<string>();
	for (const id of ids) {
		const mapped = remaps.get(id) ?? id;
		if (mapped !== id) changed = true;
		if (seen.has(mapped)) {
			changed = true;
			continue;
		}
		seen.add(mapped);
		next.push(mapped);
	}
	if (changed) assign(next);
	return changed;
}
