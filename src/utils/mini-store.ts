/**
 * Tiny writable store (Svelte-store compatible subset) for license guard UI.
 */

export type Unsubscriber = () => void;

export type Writable<T> = {
	subscribe: (run: (value: T) => void) => Unsubscriber;
	set: (value: T) => void;
	update: (fn: (value: T) => T) => void;
};

export function writable<T>(initial: T): Writable<T> {
	let value = initial;
	const subscribers = new Set<(value: T) => void>();

	return {
		subscribe(run) {
			subscribers.add(run);
			run(value);
			return () => {
				subscribers.delete(run);
			};
		},
		set(next) {
			value = next;
			for (const run of subscribers) {
				run(value);
			}
		},
		update(fn) {
			this.set(fn(value));
		},
	};
}

export function get<T>(store: Writable<T>): T {
	let current!: T;
	const unsub = store.subscribe((value) => {
		current = value;
	});
	unsub();
	return current;
}
