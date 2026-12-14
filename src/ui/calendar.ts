import type { CalendarDensity } from "../types";
import type { DayMarker } from "../services/task-queries";
import { parseLocalDateKey, toLocalDateKey } from "../utils/dates";
import { el, clearChildren } from "./dom";

/** 周一起始短标签（对齐 Weave 重要日程） */
const WEEKDAYS_MON_START = ["一", "二", "三", "四", "五", "六", "日"] as const;

export interface CalendarRenderOptions {
	month: Date;
	selected: string;
	today: string;
	density: CalendarDensity;
	getMarkers: (day: string) => DayMarker[];
	onSelect: (day: string) => void;
	/** 可选：覆盖短星期文案（周一→日顺序） */
	weekdayLabels?: readonly string[];
}

interface Cell {
	iso: string;
	num: number;
	outside: boolean;
	/** 0=周一 … 6=周日 */
	weekdayIndex: number;
	row: number;
}

function toIso(d: Date): string {
	return toLocalDateKey(d);
}

/** 完整 6×7 月格，周一起始（对齐重要日程） */
function buildMonthCells(year: number, monthIndex: number): Cell[] {
	const first = new Date(year, monthIndex, 1);
	const startOffset = (first.getDay() + 6) % 7;
	const start = new Date(year, monthIndex, 1 - startOffset);
	const cells: Cell[] = [];
	for (let i = 0; i < 42; i++) {
		const d = new Date(start);
		d.setDate(start.getDate() + i);
		cells.push({
			iso: toIso(d),
			num: d.getDate(),
			outside: d.getMonth() !== monthIndex,
			weekdayIndex: i % 7,
			row: Math.floor(i / 7),
		});
	}
	return cells;
}

/**
 * 双行：以选中日（或今天）所在周为锚，取两周 14 天（对齐重要日程 getDisplayCells）。
 */
function getTwoRowCells(cells: Cell[], selected: string, today: string, year: number, monthIndex: number): Cell[] {
	const todayDate = parseLocalDateKey(today);
	const isCurrentMonth =
		year === todayDate.getFullYear() && monthIndex === todayDate.getMonth();
	const selectedDate = parseLocalDateKey(selected);
	const isSelectedInMonth =
		selectedDate.getFullYear() === year && selectedDate.getMonth() === monthIndex;
	const anchorIso = isCurrentMonth
		? today
		: isSelectedInMonth
			? selected
			: toIso(new Date(year, monthIndex, 1));
	const anchorIndex = cells.findIndex((c) => c.iso === anchorIso);
	if (anchorIndex < 0) return cells.slice(0, 14);
	const rowStart = Math.floor(anchorIndex / 7) * 7;
	return cells.slice(rowStart, Math.min(rowStart + 14, cells.length));
}

export function renderCalendar(host: HTMLElement, options: CalendarRenderOptions): void {
	clearChildren(host);
	host.dataset.density = options.density;
	host.classList.add("todo-cal");

	const year = options.month.getFullYear();
	const monthIndex = options.month.getMonth();
	const allCells = buildMonthCells(year, monthIndex);
	const weekdayLabels =
		options.weekdayLabels && options.weekdayLabels.length === 7
			? options.weekdayLabels
			: WEEKDAYS_MON_START;

	const cells =
		options.density === "two"
			? getTwoRowCells(allCells, options.selected, options.today, year, monthIndex)
			: allCells;

	/*
	 * 对齐重要日程：
	 * - 完整 / 双行：顶栏「一…日」
	 * - 单行：无顶栏，格内显示短星期
	 */
	const showHeader = options.density !== "one";
	if (showHeader) {
		const weekdays = el("div", { cls: "todo-cal__weekdays", parent: host });
		for (const w of weekdayLabels) {
			el("div", { cls: "todo-cal__weekday", text: w, parent: weekdays });
		}
	}

	const days = el("div", { cls: "todo-cal__days", parent: host });
	for (const cell of cells) {
		const btn = el("button", {
			cls: [
				"todo-day",
				"clickable-icon",
				cell.outside ? "is-outside" : "",
				cell.iso === options.today ? "is-today" : "",
				cell.iso === options.selected ? "is-selected" : "",
			],
			parent: days,
			attr: {
				type: "button",
				"data-iso": cell.iso,
				"aria-label": cell.iso,
				"aria-pressed": String(cell.iso === options.selected),
			},
		});

		if (options.density === "one") {
			el("span", {
				cls: "todo-day__wd",
				text: weekdayLabels[cell.weekdayIndex] ?? "",
				parent: btn,
			});
		}

		el("span", { cls: "todo-day__num", text: String(cell.num), parent: btn });
		const dots = el("span", { cls: "todo-day__dots", parent: btn });
		for (const marker of options.getMarkers(cell.iso)) {
			el("i", { cls: ["todo-dot", `todo-dot--${marker}`], parent: dots });
		}
		btn.addEventListener("click", () => options.onSelect(cell.iso));
	}

	if (options.density === "one") {
		const selectedBtn = days.querySelector(".todo-day.is-selected");
		selectedBtn?.scrollIntoView({ inline: "center", block: "nearest" });
	}
}
