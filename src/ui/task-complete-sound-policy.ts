/**
 * Single policy for whether the complete cue may start.
 * Preview uses force; normal checkbox plays require the settings toggle.
 */
export function shouldPlayTaskCompleteSound(
	enabled: boolean,
	options?: { force?: boolean },
): boolean {
	return options?.force === true || enabled === true;
}
