/**
 * Vault-scoped key/value storage for license cache / device helpers.
 * Persists into Todo plugin data.json → localKv (wired from main).
 */

import type { App } from "obsidian";
import { logger } from "./logger";

const MANAGED_PREFIXES = ["weave-", "weave_", "todo-", "todo_"] as const;
const PERSIST_DELAY_MS = 150;

export type VaultKvPersister = {
	getKv: () => Record<string, string>;
	replaceKv: (entries: Record<string, string>) => Promise<void>;
};

class VaultLocalStorage {
	private app: App | null = null;
	private entries: Record<string, string> = {};
	private initializePromise: Promise<void> | null = null;
	private persistPromise: Promise<void> = Promise.resolve();
	private persistTimer: number | null = null;
	private dirty = false;
	private persister: VaultKvPersister | null = null;

	setPersister(persister: VaultKvPersister | null): void {
		this.persister = persister;
	}

	setApp(app: App): void {
		this.app = app;
	}

	async initialize(app: App): Promise<void> {
		if (this.app !== app || !this.initializePromise) {
			this.setApp(app);
			this.initializePromise = this.loadFromDataStore();
		}
		await this.initializePromise;
	}

	getItem(key: string): string | null {
		if (!this.isManagedKey(key)) {
			return null;
		}
		return typeof this.entries[key] === "string" ? this.entries[key] : null;
	}

	setItem(key: string, value: string): void {
		if (!this.isManagedKey(key)) {
			return;
		}
		this.entries[key] = value;
		this.schedulePersist();
	}

	removeItem(key: string): void {
		if (!this.isManagedKey(key)) {
			return;
		}
		delete this.entries[key];
		this.schedulePersist();
	}

	getKeysWithPrefix(prefix: string): string[] {
		const keys: string[] = [];
		for (const key of Object.keys(this.entries)) {
			if (key.startsWith(prefix)) {
				keys.push(key);
			}
		}
		return keys;
	}

	async flush(): Promise<void> {
		if (this.persistTimer !== null) {
			window.clearTimeout(this.persistTimer);
			this.persistTimer = null;
		}
		await this.persistPendingEntries();
	}

	resetForTests(): void {
		if (this.persistTimer !== null) {
			window.clearTimeout(this.persistTimer);
			this.persistTimer = null;
		}
		this.app = null;
		this.entries = {};
		this.initializePromise = null;
		this.persistPromise = Promise.resolve();
		this.dirty = false;
		this.persister = null;
	}

	private isManagedKey(key: string): boolean {
		return MANAGED_PREFIXES.some((prefix) => key.startsWith(prefix));
	}

	private schedulePersist(): void {
		this.dirty = true;
		if (this.persistTimer !== null) {
			return;
		}
		this.persistTimer = window.setTimeout(() => {
			this.persistTimer = null;
			void this.persistPendingEntries();
		}, PERSIST_DELAY_MS);
	}

	private async loadFromDataStore(): Promise<void> {
		try {
			this.entries = { ...(this.persister?.getKv() ?? {}) };
		} catch (error) {
			logger.warn("[VaultLocalStorage] failed to load localKv:", error);
			this.entries = {};
		}
	}

	private async persistPendingEntries(): Promise<void> {
		if (!this.app || !this.dirty) {
			await this.persistPromise;
			return;
		}

		const snapshot = { ...this.entries };
		this.dirty = false;

		this.persistPromise = this.persistPromise.then(async () => {
			try {
				if (this.persister) {
					await this.persister.replaceKv(snapshot);
				}
			} catch (error) {
				logger.warn("[VaultLocalStorage] failed to persist localKv:", error);
				this.dirty = true;
				this.schedulePersist();
			}
		});

		await this.persistPromise;
	}
}

export const vaultStorage = new VaultLocalStorage();
