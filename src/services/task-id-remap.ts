import type { ParsedTask } from "../types";

/** Content identity ignoring path/line (survives rename / line drift). */
function contentKey(task: ParsedTask): string {
	return `${task.title}::${task.due ?? ""}::${task.scheduled ?? ""}::${task.completed ? "1" : "0"}`;
}

/**
 * Map previous task ids → new ids after a re-parse.
 * - Line-stable edits (due/title): pair by line.
 * - Insert/delete/shift: order-preserving content match.
 */
export function buildIdRemap(
	previous: readonly ParsedTask[],
	next: readonly ParsedTask[],
): Map<string, string> {
	const remaps = new Map<string, string>();
	if (!previous.length || !next.length) return remaps;

	const prevLines = new Set(previous.map((t) => t.line));
	const nextLines = new Set(next.map((t) => t.line));
	const lineStable =
		prevLines.size === nextLines.size &&
		prevLines.size === previous.length &&
		[...prevLines].every((line) => nextLines.has(line));

	if (lineStable) {
		const nextByLine = new Map(next.map((t) => [t.line, t]));
		for (const old of previous) {
			const neu = nextByLine.get(old.line);
			if (neu && neu.id !== old.id) remaps.set(old.id, neu.id);
		}
		return remaps;
	}

	const nextQueues = new Map<string, ParsedTask[]>();
	for (const task of next) {
		const key = contentKey(task);
		const queue = nextQueues.get(key);
		if (queue) queue.push(task);
		else nextQueues.set(key, [task]);
	}

	for (const old of previous) {
		const queue = nextQueues.get(contentKey(old));
		const neu = queue?.shift();
		if (neu && neu.id !== old.id) remaps.set(old.id, neu.id);
	}
	return remaps;
}
