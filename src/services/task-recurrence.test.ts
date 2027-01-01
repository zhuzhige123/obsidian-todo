import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
	buildRecurrenceRule,
	dayOrdinal,
	formatRecurrenceLabel,
	matchRecurrencePreset,
	nextReferenceDateKey,
	stripWhenDone,
	withWhenDone,
} from "./task-recurrence";

describe("task-recurrence", () => {
	it("builds curated Tasks rules from due date", () => {
		assert.equal(buildRecurrenceRule("daily", "2026-11-26"), "every day");
		assert.equal(
			buildRecurrenceRule("weekday", "2026-11-26", true),
			"every weekday when done",
		);
		assert.equal(
			buildRecurrenceRule("weekly", "2026-11-26"),
			"every week on Thursday",
		);
		assert.equal(
			buildRecurrenceRule("monthly", "2026-11-26"),
			"every month on the 26th",
		);
		assert.equal(buildRecurrenceRule("yearly", "2026-11-26"), "every year");
		assert.equal(dayOrdinal(1), "1st");
		assert.equal(dayOrdinal(2), "2nd");
		assert.equal(dayOrdinal(3), "3rd");
		assert.equal(dayOrdinal(11), "11th");
		assert.equal(dayOrdinal(21), "21st");
	});

	it("matches presets and when-done suffix", () => {
		assert.deepEqual(matchRecurrencePreset(null), {
			preset: "none",
			whenDone: false,
		});
		assert.deepEqual(matchRecurrencePreset("every day"), {
			preset: "daily",
			whenDone: false,
		});
		assert.deepEqual(matchRecurrencePreset("every day when done"), {
			preset: "daily",
			whenDone: true,
		});
		assert.deepEqual(matchRecurrencePreset("every week on Sunday"), {
			preset: "weekly",
			whenDone: false,
		});
		assert.deepEqual(matchRecurrencePreset("every month on the last"), {
			preset: "monthly",
			whenDone: false,
		});
		assert.deepEqual(matchRecurrencePreset("every 3 days"), {
			preset: "custom",
			whenDone: false,
		});
		assert.deepEqual(stripWhenDone("every week when done"), {
			base: "every week",
			whenDone: true,
		});
		assert.equal(withWhenDone("every day", true), "every day when done");
		assert.equal(withWhenDone("every day when done", false), "every day");
	});

	it("formats human labels with translator", () => {
		const t = (key: string, vars?: Record<string, string | number>) => {
			if (key === "recurrenceDaily") return "每天";
			if (key === "recurrenceWeekday") return "每个工作日";
			if (key === "recurrenceWeekly") return `每周${vars?.weekday ?? ""}`;
			if (key === "recurrenceMonthly") return `每月${vars?.day}日`;
			if (key === "recurrenceYearly") return "每年";
			if (key === "recurrenceNone") return "不重复";
			if (key === "recurrenceWithWhenDone") return `${vars?.rule}（完成后）`;
			if (key === "weekdayThu") return "四";
			if (key === "recurring") return "重复";
			return key;
		};
		assert.equal(formatRecurrenceLabel(null, t), "不重复");
		assert.equal(formatRecurrenceLabel("every day", t), "每天");
		assert.equal(
			formatRecurrenceLabel("every day when done", t),
			"每天（完成后）",
		);
		assert.equal(
			formatRecurrenceLabel("every week on Thursday", t),
			"每周四",
		);
		assert.equal(
			formatRecurrenceLabel("every month on the 26th", t),
			"每月26日",
		);
		assert.equal(formatRecurrenceLabel("every 3 days", t), "every 3 days");
	});

	it("advances reference dates like Tasks for curated rules", () => {
		assert.equal(
			nextReferenceDateKey("every day", "2026-11-26", "2026-11-26"),
			"2026-11-27",
		);
		assert.equal(
			nextReferenceDateKey("every day when done", "2026-11-01", "2026-11-26"),
			"2026-11-27",
		);
		assert.equal(
			nextReferenceDateKey("every weekday", "2026-11-27", "2026-11-27"),
			"2026-11-30",
		);
		assert.equal(
			nextReferenceDateKey("every week on Sunday", "2026-11-26", "2026-11-26"),
			"2026-11-29",
		);
		assert.equal(
			nextReferenceDateKey("every month on the 26th", "2026-11-26", "2026-11-26"),
			"2026-12-26",
		);
		assert.equal(
			nextReferenceDateKey("every year", "2024-02-29", "2024-02-29"),
			"2025-02-28",
		);
		assert.equal(
			nextReferenceDateKey("every 3 days", "2026-11-26", "2026-11-26"),
			"2026-11-29",
		);
		assert.equal(
			nextReferenceDateKey("every 6 months on the 2nd Wednesday", "2026-11-26", "2026-11-26"),
			null,
		);
	});
});
