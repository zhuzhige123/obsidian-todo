import type { MyDayStore } from "./my-day-store";
import { remapAllTaskSessions } from "../ui/task-session";

/** Remap My Day + every open sidebar session binding. Returns whether My Day changed. */
export function applyTaskIdRemaps(remaps: Map<string, string>, myDay: MyDayStore): boolean {
	if (remaps.size === 0) return false;
	const myDayChanged = myDay.remapIds(remaps);
	remapAllTaskSessions(remaps);
	return myDayChanged;
}
