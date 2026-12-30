import type { TodoPluginData } from "../types";
import { toLocalDateKey } from "../utils/dates";

/**
 * My Day is plugin-local focus state (not written into markdown).
 * Resets when the local calendar day rolls over.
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
		return true;
	}

	getDate(): string {
		this.ensureToday();
		return this.data.myDayDate;
	}

	getIds(): string[] {
		this.ensureToday();
		return [...this.data.myDayIds];
	}

	has(id: string): boolean {
		this.ensureToday();
		return this.data.myDayIds.includes(id);
	}

	add(id: string): boolean {
		this.ensureToday();
		if (this.data.myDayIds.includes(id)) return false;
		this.data.myDayIds.push(id);
		return true;
	}

	remove(id: string): boolean {
		this.ensureToday();
		const before = this.data.myDayIds.length;
		this.data.myDayIds = this.data.myDayIds.filter((x) => x !== id);
		return this.data.myDayIds.length !== before;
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
		return changed;
	}

	/**
	 * Rewrite stored ids after fingerprint drift (due edit, rename, line shift).
	 * Preserves My Day membership when the logical task still exists.
	 */
	remapIds(remaps: Map<string, string>): boolean {
		this.ensureToday();
		if (remaps.size === 0) return false;
		let changed = false;
		const next: string[] = [];
		const seen = new Set<string>();
		for (const id of this.data.myDayIds) {
			const mapped = remaps.get(id) ?? id;
			if (mapped !== id) changed = true;
			if (seen.has(mapped)) {
				changed = true;
				continue;
			}
			seen.add(mapped);
			next.push(mapped);
		}
		if (changed) this.data.myDayIds = next;
		return changed;
	}
}
