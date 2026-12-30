/** Per-view session UI state for the task forest (survives re-renders, not disk). */

export interface TaskDraftBase {
	due: string | null;
	dueTime: string | null;
	/** In-progress title kept across re-renders. */
	title: string;
}

export type TaskDraft =
	| (TaskDraftBase & {
			kind: "child";
			parentId: string;
			path: string;
	  })
	| (TaskDraftBase & {
			kind: "sibling";
			afterId: string;
			path: string;
	  })
	| (TaskDraftBase & {
			kind: "root";
			path: string;
			/** Group collapse key; used to re-attach draft in the right group. */
			groupKey: string;
	  });

export class TaskSessionStore {
	draft: TaskDraft | null = null;
	selectedTaskId: string | null = null;
	focusDraftPending = false;
	/** Parents auto-folded by the check-motion chain (not manual twist). */
	readonly autoCollapsedByCheck = new Set<string>();
	/** Nest collapse state for this sidebar leaf. */
	readonly collapsedTaskIds = new Set<string>();

	remapIds(remaps: Map<string, string>): void {
		if (remaps.size === 0) return;
		if (this.selectedTaskId) {
			const next = remaps.get(this.selectedTaskId);
			if (next) this.selectedTaskId = next;
		}
		if (this.draft?.kind === "child") {
			const next = remaps.get(this.draft.parentId);
			if (next) this.draft = { ...this.draft, parentId: next };
		} else if (this.draft?.kind === "sibling") {
			const next = remaps.get(this.draft.afterId);
			if (next) this.draft = { ...this.draft, afterId: next };
		}
		remapSetIds(this.autoCollapsedByCheck, remaps);
		remapSetIds(this.collapsedTaskIds, remaps);
	}
}

function remapSetIds(set: Set<string>, remaps: Map<string, string>): void {
	if (set.size === 0) return;
	const next = new Set<string>();
	for (const id of set) next.add(remaps.get(id) ?? id);
	set.clear();
	for (const id of next) set.add(id);
}

const sessions = new Set<TaskSessionStore>();
let activeSession: TaskSessionStore | null = null;
/** Fallback so remaps / early calls never hit a null store. */
let fallbackSession: TaskSessionStore | null = null;

function store(): TaskSessionStore {
	if (activeSession) return activeSession;
	if (!fallbackSession) {
		fallbackSession = new TaskSessionStore();
		sessions.add(fallbackSession);
	}
	return fallbackSession;
}

export function createTaskSession(): TaskSessionStore {
	const session = new TaskSessionStore();
	sessions.add(session);
	return session;
}

export function activateTaskSession(session: TaskSessionStore): void {
	activeSession = session;
}

export function disposeTaskSession(session: TaskSessionStore): void {
	sessions.delete(session);
	if (activeSession === session) activeSession = null;
	if (fallbackSession === session) fallbackSession = null;
}

/** Remap draft / selection / collapse across every open sidebar session. */
export function remapAllTaskSessions(remaps: Map<string, string>): void {
	if (remaps.size === 0) return;
	for (const session of sessions) session.remapIds(remaps);
}

export function getTaskDraft(): TaskDraft | null {
	return store().draft;
}

export function setTaskDraft(next: TaskDraft | null): void {
	const s = store();
	s.draft = next;
	if (next) s.focusDraftPending = true;
}

export function updateTaskDraftDue(due: string | null, dueTime: string | null = null): void {
	const s = store();
	if (!s.draft) return;
	s.draft = {
		...s.draft,
		due,
		dueTime: due ? dueTime : null,
	};
}

export function updateTaskDraftTitle(title: string): void {
	const s = store();
	if (!s.draft) return;
	s.draft = { ...s.draft, title };
}

export function clearTaskDraft(): void {
	const s = store();
	s.draft = null;
	s.focusDraftPending = false;
}

export function consumeFocusDraft(): boolean {
	const s = store();
	if (!s.focusDraftPending) return false;
	s.focusDraftPending = false;
	return true;
}

export function getSelectedTaskId(): string | null {
	return store().selectedTaskId;
}

export function setSelectedTaskId(id: string | null): void {
	store().selectedTaskId = id;
}

export function markAutoCollapsedByCheck(taskId: string): void {
	store().autoCollapsedByCheck.add(taskId);
}

export function clearAutoCollapsedByCheck(taskId: string): void {
	store().autoCollapsedByCheck.delete(taskId);
}

export function isAutoCollapsedByCheck(taskId: string): boolean {
	return store().autoCollapsedByCheck.has(taskId);
}

export function isTaskCollapsed(taskId: string): boolean {
	return store().collapsedTaskIds.has(taskId);
}

export function setTaskCollapsed(taskId: string, collapsed: boolean): void {
	const set = store().collapsedTaskIds;
	if (collapsed) set.add(taskId);
	else set.delete(taskId);
}
