import type { MessageKey } from "../i18n/messages";
import {
	addDays,
	parseLocalDateKey,
	toLocalDateKey,
} from "../utils/dates";

/** Curated repeat presets written as Tasks emoji recurrence rules. */
export type RecurrencePreset =
	| "none"
	| "daily"
	| "weekday"
	| "weekly"
	| "monthly"
	| "yearly"
	| "custom";

const WEEKDAY_EN = [
	"Sunday",
	"Monday",
	"Tuesday",
	"Wednesday",
	"Thursday",
	"Friday",
	"Saturday",
] as const;

const WEEKDAY_MSG: MessageKey[] = [
	"weekdaySun",
	"weekdayMon",
	"weekdayTue",
	"weekdayWed",
	"weekdayThu",
	"weekdayFri",
	"weekdaySat",
];

const WHEN_DONE_SUFFIX = " when done";

export type RecurrenceTranslate = (
	key: MessageKey,
	vars?: Record<string, string | number>,
) => string;

export function dayOrdinal(day: number): string {
	const v = day % 100;
	if (v >= 11 && v <= 13) return `${day}th`;
	switch (day % 10) {
		case 1:
			return `${day}st`;
		case 2:
			return `${day}nd`;
		case 3:
			return `${day}rd`;
		default:
			return `${day}th`;
	}
}

export function stripWhenDone(rule: string): { base: string; whenDone: boolean } {
	const trimmed = rule.trim().replace(/\s+/g, " ");
	const lower = trimmed.toLowerCase();
	if (lower.endsWith(WHEN_DONE_SUFFIX)) {
		return {
			base: trimmed.slice(0, trimmed.length - WHEN_DONE_SUFFIX.length).trim(),
			whenDone: true,
		};
	}
	return { base: trimmed, whenDone: false };
}

export function withWhenDone(baseRule: string, whenDone: boolean): string {
	const base = baseRule.trim().replace(/\s+/g, " ");
	if (!base) return whenDone ? "every day when done" : "";
	const stripped = stripWhenDone(base).base;
	return whenDone ? `${stripped}${WHEN_DONE_SUFFIX}` : stripped;
}

/** Build a Tasks recurrence rule (without leading 🔁) for a curated preset. */
export function buildRecurrenceRule(
	preset: Exclude<RecurrencePreset, "none" | "custom">,
	dueDate: string,
	whenDone = false,
): string {
	const date = parseLocalDateKey(dueDate);
	let base: string;
	switch (preset) {
		case "daily":
			base = "every day";
			break;
		case "weekday":
			base = "every weekday";
			break;
		case "weekly":
			base = `every week on ${WEEKDAY_EN[date.getDay()] ?? "Sunday"}`;
			break;
		case "monthly":
			base = `every month on the ${dayOrdinal(date.getDate())}`;
			break;
		case "yearly":
			base = "every year";
			break;
	}
	return withWhenDone(base, whenDone);
}

/**
 * Match a stored rule to a curated preset.
 * Weekly/monthly match any weekday/day-of-month form, not only the current due.
 */
export function matchRecurrencePreset(rule: string | null): {
	preset: RecurrencePreset;
	whenDone: boolean;
} {
	if (rule == null) return { preset: "none", whenDone: false };
	const { base, whenDone } = stripWhenDone(rule);
	const normalized = base.toLowerCase();
	if (!normalized) return { preset: "custom", whenDone };

	if (normalized === "every day") return { preset: "daily", whenDone };
	if (normalized === "every weekday") return { preset: "weekday", whenDone };
	if (/^every week on [a-z]+$/i.test(normalized)) {
		return { preset: "weekly", whenDone };
	}
	if (/^every month on the (\d+(st|nd|rd|th)|last)$/i.test(normalized)) {
		return { preset: "monthly", whenDone };
	}
	if (normalized === "every year") return { preset: "yearly", whenDone };
	return { preset: "custom", whenDone };
}

/** Human-readable tooltip / panel summary for a Tasks recurrence rule. */
export function formatRecurrenceLabel(
	rule: string | null,
	t: RecurrenceTranslate,
): string {
	if (rule == null) return t("recurrenceNone");
	const { base, whenDone } = stripWhenDone(rule);
	const normalized = base.toLowerCase();
	let core: string;

	if (!normalized) {
		core = t("recurring");
	} else if (normalized === "every day") {
		core = t("recurrenceDaily");
	} else if (normalized === "every weekday") {
		core = t("recurrenceWeekday");
	} else if (normalized === "every year") {
		core = t("recurrenceYearly");
	} else {
		const weekly = normalized.match(/^every week on ([a-z]+)$/i);
		if (weekly?.[1]) {
			const idx = WEEKDAY_EN.findIndex(
				(name) => name.toLowerCase() === weekly[1]!.toLowerCase(),
			);
			const weekday =
				idx >= 0 ? t(WEEKDAY_MSG[idx] ?? "weekdaySun") : weekly[1];
			core = t("recurrenceWeekly", { weekday });
		} else {
			const monthly = normalized.match(
				/^every month on the (\d+)(?:st|nd|rd|th)$/i,
			);
			if (monthly?.[1]) {
				core = t("recurrenceMonthly", { day: Number.parseInt(monthly[1], 10) });
			} else if (/^every month on the last$/i.test(normalized)) {
				core = t("recurrenceMonthlyLast");
			} else {
				core = base;
			}
		}
	}

	return whenDone ? t("recurrenceWithWhenDone", { rule: core }) : core;
}

function nextWeekdayAfter(afterKey: string): string {
	let key = addDays(afterKey, 1);
	for (let i = 0; i < 8; i++) {
		const day = parseLocalDateKey(key).getDay();
		if (day >= 1 && day <= 5) return key;
		key = addDays(key, 1);
	}
	return addDays(afterKey, 1);
}

function nextNamedWeekdayAfter(afterKey: string, weekdayName: string): string | null {
	const target = WEEKDAY_EN.findIndex(
		(name) => name.toLowerCase() === weekdayName.toLowerCase(),
	);
	if (target < 0) return null;
	let key = addDays(afterKey, 1);
	for (let i = 0; i < 8; i++) {
		if (parseLocalDateKey(key).getDay() === target) return key;
		key = addDays(key, 1);
	}
	return null;
}

function lastDayOfMonth(year: number, monthIndex: number): string {
	return toLocalDateKey(new Date(year, monthIndex + 1, 0, 12, 0, 0, 0));
}

function nextMonthDayAfter(afterKey: string, dayOfMonth: number | "last"): string {
	const after = parseLocalDateKey(afterKey);
	let year = after.getFullYear();
	let month = after.getMonth();
	for (let step = 0; step < 48; step++) {
		if (dayOfMonth === "last") {
			const candidate = lastDayOfMonth(year, month);
			if (candidate > afterKey) return candidate;
		} else {
			const last = new Date(year, month + 1, 0).getDate();
			if (dayOfMonth <= last) {
				const candidate = toLocalDateKey(
					new Date(year, month, dayOfMonth, 12, 0, 0, 0),
				);
				if (candidate > afterKey) return candidate;
			}
		}
		month += 1;
		if (month > 11) {
			month = 0;
			year += 1;
		}
	}
	return addDays(afterKey, 30);
}

function nextYearAfter(afterKey: string): string {
	const after = parseLocalDateKey(afterKey);
	const next = new Date(
		after.getFullYear() + 1,
		after.getMonth(),
		after.getDate(),
		12,
		0,
		0,
		0,
	);
	/* Feb 29 → Feb 28 on non-leap targets. */
	if (next.getMonth() !== after.getMonth()) {
		return toLocalDateKey(new Date(after.getFullYear() + 1, after.getMonth() + 1, 0, 12, 0, 0, 0));
	}
	return toLocalDateKey(next);
}

/**
 * Next reference date for a Tasks-like recurrence rule.
 * Returns null when the rule is unsupported or has no next date.
 */
export function nextReferenceDateKey(
	rule: string,
	referenceKey: string,
	todayKey: string,
): string | null {
	const { base, whenDone } = stripWhenDone(rule);
	const normalized = base.toLowerCase().replace(/\s+/g, " ").trim();
	if (!normalized) return null;

	const afterKey = whenDone ? todayKey : referenceKey;

	if (normalized === "every day") return addDays(afterKey, 1);

	const everyNDays = normalized.match(/^every (\d+) days?$/);
	if (everyNDays?.[1]) {
		const n = Number.parseInt(everyNDays[1], 10);
		if (!Number.isFinite(n) || n < 1) return null;
		return addDays(afterKey, n);
	}

	if (normalized === "every weekday") return nextWeekdayAfter(afterKey);

	if (normalized === "every week") return addDays(afterKey, 7);

	const everyNWeeks = normalized.match(/^every (\d+) weeks?$/);
	if (everyNWeeks?.[1]) {
		const n = Number.parseInt(everyNWeeks[1], 10);
		if (!Number.isFinite(n) || n < 1) return null;
		return addDays(afterKey, 7 * n);
	}

	const weeklyOn = normalized.match(/^every week on ([a-z]+)$/i);
	if (weeklyOn?.[1]) return nextNamedWeekdayAfter(afterKey, weeklyOn[1]);

	const everyNWeeksOn = normalized.match(/^every (\d+) weeks? on ([a-z]+)$/i);
	if (everyNWeeksOn?.[1] && everyNWeeksOn[2]) {
		const n = Number.parseInt(everyNWeeksOn[1], 10);
		const first = nextNamedWeekdayAfter(afterKey, everyNWeeksOn[2]);
		if (!first || !Number.isFinite(n) || n < 1) return null;
		if (n === 1) return first;
		return addDays(first, 7 * (n - 1));
	}

	if (normalized === "every month") {
		const day = parseLocalDateKey(referenceKey).getDate();
		return nextMonthDayAfter(afterKey, day);
	}

	const everyNMonths = normalized.match(/^every (\d+) months?$/);
	if (everyNMonths?.[1]) {
		const n = Number.parseInt(everyNMonths[1], 10);
		if (!Number.isFinite(n) || n < 1) return null;
		const day = parseLocalDateKey(referenceKey).getDate();
		let key = afterKey;
		for (let i = 0; i < n; i++) key = nextMonthDayAfter(key, day);
		return key;
	}

	const monthlyOn = normalized.match(/^every month on the (\d+)(?:st|nd|rd|th)$/i);
	if (monthlyOn?.[1]) {
		const day = Number.parseInt(monthlyOn[1], 10);
		if (!Number.isFinite(day) || day < 1 || day > 31) return null;
		return nextMonthDayAfter(afterKey, day);
	}

	if (normalized === "every month on the last") {
		return nextMonthDayAfter(afterKey, "last");
	}

	if (normalized === "every year") return nextYearAfter(afterKey);

	const everyNYears = normalized.match(/^every (\d+) years?$/);
	if (everyNYears?.[1]) {
		const n = Number.parseInt(everyNYears[1], 10);
		if (!Number.isFinite(n) || n < 1) return null;
		let key = afterKey;
		for (let i = 0; i < n; i++) key = nextYearAfter(key);
		return key;
	}

	return null;
}
