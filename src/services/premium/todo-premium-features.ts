/** Premium feature IDs for Weave Todo (gated behind series activation). */
export const PREMIUM_FEATURES = {
	STATS_VIEW: "stats-view",
	FIELDED_SEARCH: "fielded-search",
	GROUP_BY_TAG: "group-by-tag",
	WEAVE_MY_DAY_INTEGRATIONS: "weave-my-day-integrations",
	ATTACHMENT_PREVIEW: "attachment-preview",
	ISSUE_MARKS: "issue-marks",
	OVERDUE_BUCKETS: "overdue-buckets",
	CALENDAR_ADVANCED: "calendar-advanced",
	DUE_TIME: "due-time",
	TASK_MOTION: "task-motion",
} as const;

export type TodoPremiumFeatureId =
	(typeof PREMIUM_FEATURES)[keyof typeof PREMIUM_FEATURES];

export const FEATURE_METADATA: Record<
	string,
	{
		icon?: string;
	}
> = {
	[PREMIUM_FEATURES.STATS_VIEW]: { icon: "pie-chart" },
	[PREMIUM_FEATURES.FIELDED_SEARCH]: { icon: "search" },
	[PREMIUM_FEATURES.GROUP_BY_TAG]: { icon: "tags" },
	[PREMIUM_FEATURES.WEAVE_MY_DAY_INTEGRATIONS]: { icon: "link" },
	[PREMIUM_FEATURES.ATTACHMENT_PREVIEW]: { icon: "image" },
	[PREMIUM_FEATURES.ISSUE_MARKS]: { icon: "alert-triangle" },
	[PREMIUM_FEATURES.OVERDUE_BUCKETS]: { icon: "calendar-clock" },
	[PREMIUM_FEATURES.CALENDAR_ADVANCED]: { icon: "calendar" },
	[PREMIUM_FEATURES.DUE_TIME]: { icon: "clock" },
	[PREMIUM_FEATURES.TASK_MOTION]: { icon: "sparkles" },
};

/** Free daily loop — not gated. */
export const FREE_FEATURE_IDS = new Set<string>([
	"sidebar",
	"my-day",
	"suggest-basic",
	"day-basic",
	"task-list",
	"create-task",
	"due-date",
	"nesting",
	"plain-search",
]);

/** Free features shown in About + gate compare catalogue (ordered). */
export const FREE_FEATURE_DISPLAY_ORDER = [
	"my-day",
	"suggest-basic",
	"day-basic",
	"task-list",
	"create-task",
	"due-date",
	"nesting",
	"plain-search",
] as const;

export type TodoFreeFeatureId = (typeof FREE_FEATURE_DISPLAY_ORDER)[number];

export const TODO_PREMIUM_FEATURE_ORDER: TodoPremiumFeatureId[] = [
	PREMIUM_FEATURES.STATS_VIEW,
	PREMIUM_FEATURES.FIELDED_SEARCH,
	PREMIUM_FEATURES.GROUP_BY_TAG,
	PREMIUM_FEATURES.WEAVE_MY_DAY_INTEGRATIONS,
	PREMIUM_FEATURES.ATTACHMENT_PREVIEW,
	PREMIUM_FEATURES.ISSUE_MARKS,
	PREMIUM_FEATURES.OVERDUE_BUCKETS,
	PREMIUM_FEATURES.CALENDAR_ADVANCED,
	PREMIUM_FEATURES.DUE_TIME,
	PREMIUM_FEATURES.TASK_MOTION,
];
