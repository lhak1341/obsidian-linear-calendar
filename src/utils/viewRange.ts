import type { AlignMode, CalendarItem } from "../types";
import { MAX_WATERFALL_ROWS } from "../constants";
import { layoutBars, packSegments, type BarLayout, type DaySpan, type GhostPlacement, type RowSegment } from "./barLayout";
import { MONTH_NAMES, addDays, calendarDay, dayParts, daysInMonth, type CalendarDay } from "./calendarDay";

/** A run of consecutive calendar days, possibly crossing a month or year. */
export interface DayWindow {
	start: CalendarDay;
	days: number;
}

/**
 * What a calendar shows: a whole year (one row per month) or a day
 * window (one row of consecutive days). Hosts build this plain value; `resolveRange` answers
 * every question about it, so no renderer branches on the kind.
 */
export type ViewRange =
	| { kind: "year"; year: number; alignMode: AlignMode }
	| ({ kind: "window" } & DayWindow);

/** One day in a row. `column` is 0-based within the row. */
export interface RangeCell {
	date: CalendarDay;
	/** 0-indexed. */
	month: number;
	dayOfMonth: number;
	column: number;
	/** 0 = Sunday. */
	weekday: number;
	/** A window's first of a month after its first column; labelled "M/1". */
	monthStart: boolean;
	/** Keeps its label in a narrow calendar: 1, 5, 10, 15, 20, 25, 30. */
	tick: boolean;
}

export interface RangeRow {
	label: string;
	/** Columns the row's grid has. Every row of a year has the same count. */
	columns: number;
	/** Columns before day 1 (weekday alignment); bar spans are shifted by it. */
	weekdayOffset: number;
	cells: RangeCell[];
	/** 0-based columns drawn as blank cells after the last day (date-aligned year only). */
	emptyColumns: number[];
}

/** Where a date sits: its row and its 0-based column in that row. */
export interface RangePosition {
	row: number;
	column: number;
}

export interface ResolvedRange {
	readonly rows: RangeRow[];
	/** First and last day the range shows: what to ask the data source for (bars and chip counts). */
	readonly first: CalendarDay;
	readonly last: CalendarDay;
	/** Bars packed into the range's rows; `DaySpan.row` is a row index. */
	layoutBars(items: CalendarItem[]): BarLayout;
	/** The cell holding `date`, or null when the range does not show it. */
	locate(date: CalendarDay): RangePosition | null;
}

/** The days a narrow calendar labels; day 30 to the 1st is close, which the stylesheet's collision rules settle. */
const isTick = (day: number) => day === 1 || day % 5 === 0;

export function resolveRange(range: ViewRange): ResolvedRange {
	return range.kind === "year" ? resolveYear(range.year, range.alignMode) : resolveWindow(range);
}

function resolveYear(year: number, alignMode: AlignMode): ResolvedRange {
	const firstWeekday = (month: number) => dayParts(calendarDay(year, month, 1)).weekday;
	const offsetOf = (month: number) => (alignMode === "weekday" ? firstWeekday(month) : 0);
	let columns = 31;
	for (let m = 0; m < 12; m++) columns = Math.max(columns, offsetOf(m) + daysInMonth(year, m));

	const rows: RangeRow[] = MONTH_NAMES.map((label, month) => {
		const days = daysInMonth(year, month);
		const weekdayOffset = offsetOf(month);
		const monthStart = calendarDay(year, month, 1);
		const firstDow = firstWeekday(month);
		const cells = Array.from({ length: days }, (_, i): RangeCell => ({
			date: addDays(monthStart, i), month, dayOfMonth: i + 1, column: weekdayOffset + i, weekday: (firstDow + i) % 7, monthStart: false, tick: isTick(i + 1),
		}));
		const emptyColumns = alignMode === "date" ? Array.from({ length: columns - days }, (_, i) => days + i) : [];
		return { label, columns, weekdayOffset, cells, emptyColumns };
	});

	return {
		rows,
		first: calendarDay(year, 0, 1),
		last: calendarDay(year, 11, 31),
		layoutBars: (items) => layoutBars(items, year, MAX_WATERFALL_ROWS),
		locate: (date) => {
			const { year: y, month, dayOfMonth } = dayParts(date);
			return y === year ? { row: month, column: offsetOf(month) + dayOfMonth - 1 } : null;
		},
	};
}

/** A window's bars and cells share its single row. `DaySpan` days are then 1-based window columns. */
const WINDOW_ROW = 0;

function resolveWindow(window: DayWindow): ResolvedRange {
	const cells = Array.from({ length: window.days }, (_, column): RangeCell => {
		const date = addDays(window.start, column);
		const { month, dayOfMonth, weekday } = dayParts(date);
		return { date, month, dayOfMonth, column, weekday, monthStart: dayOfMonth === 1 && column > 0, tick: isTick(dayOfMonth) };
	});
	const row: RangeRow = {
		label: MONTH_NAMES[dayParts(window.start).month],
		columns: window.days,
		weekdayOffset: 0,
		cells,
		emptyColumns: [],
	};

	return {
		rows: [row],
		first: window.start,
		last: windowEnd(window),
		layoutBars: (items) => layoutWindow(items, window, MAX_WATERFALL_ROWS),
		locate: (date) => {
			const column = date - window.start;
			return column >= 0 && column < window.days ? { row: WINDOW_ROW, column } : null;
		},
	};
}

/** The last day inside the window. */
export function windowEnd({ start, days }: DayWindow): CalendarDay {
	return addDays(start, days - 1);
}

/** The window's columns that `from`..`to` covers, or null when they don't touch it. */
function spanInWindow(window: DayWindow, from: CalendarDay, to: CalendarDay): DaySpan | null {
	const first = from - window.start;
	const last = to - window.start;
	if (last < 0 || first >= window.days) return null;
	return {
		row: WINDOW_ROW,
		startDay: Math.max(first, 0) + 1,
		endDay: Math.min(last, window.days - 1) + 1,
	};
}

/** One row of columns, so a dragged bar has only its home slice and never a ghost. */
function layoutWindow(items: CalendarItem[], window: DayWindow, maxLanes: number): BarLayout {
	const segments: RowSegment[] = [];
	for (const item of items) {
		const span = spanInWindow(window, item.dateStart, item.dateEnd);
		if (span) segments.push({ ...span, item });
	}
	const placements = packSegments(segments, maxLanes);
	return {
		placementsFor: (row) => (row === WINDOW_ROW ? placements : []),
		previewMove: (_homeRow, newStart, newEnd) => ({
			home: spanInWindow(window, newStart, newEnd),
			ghosts: [] as GhostPlacement[],
		}),
	};
}
