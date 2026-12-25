export const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const MS_PER_DAY = 86_400_000;

declare const brand: unique symbol;

/**
 * One date on the calendar, with no time and no time zone: a whole number of days since 1970-01-01.
 * Compare with `===` and `<`, subtract two for the days between them, and add with `addDays`.
 * 1970-01-01 is 0, so test for a missing day with `=== null` or `=== undefined`, never by truthiness.
 *
 * This module owns every conversion to and from one (a lint rule bans `new Date` elsewhere in
 * `src/`). Months are 0-based throughout, like `Date`'s.
 */
export type CalendarDay = number & { readonly [brand]: "CalendarDay" };

/** The day at `year`, `month` (0-based), `dayOfMonth`. Out-of-range months and days roll over. */
export function calendarDay(year: number, month: number, dayOfMonth: number): CalendarDay {
	// setUTCFullYear, because Date.UTC reads the years 0-99 as 19xx.
	return (new Date(0).setUTCFullYear(year, month, dayOfMonth) / MS_PER_DAY) as CalendarDay;
}

export interface DayParts {
	year: number;
	/** 0-based. */
	month: number;
	dayOfMonth: number;
	/** 0 = Sunday. */
	weekday: number;
}

export function dayParts(day: CalendarDay): DayParts {
	const d = new Date(day * MS_PER_DAY);
	return { year: d.getUTCFullYear(), month: d.getUTCMonth(), dayOfMonth: d.getUTCDate(), weekday: d.getUTCDay() };
}

export function yearOf(day: CalendarDay): number {
	return dayParts(day).year;
}

/** Today by the device's own clock and time zone. */
export function today(): CalendarDay {
	const now = new Date();
	return calendarDay(now.getFullYear(), now.getMonth(), now.getDate());
}

/** The day as a local-midnight `Date`, for the APIs that take one: moment's filename formats and the dashboard's `onRangeChange`. */
export function toLocalDate(day: CalendarDay): Date {
	const { year, month, dayOfMonth } = dayParts(day);
	const date = new Date(2000, 0, 1);
	date.setFullYear(year, month, dayOfMonth);
	return date;
}

/** `days` after `day` (before, when negative). A fraction is dropped: a day is whole. */
export function addDays(day: CalendarDay, days: number): CalendarDay {
	return (day + Math.trunc(days)) as CalendarDay;
}

/** Days in `month` (0-based) of `year`. */
export function daysInMonth(year: number, month: number): number {
	return dayParts(calendarDay(year, month + 1, 0)).dayOfMonth;
}

/** Calendar months from `a` to `b`, ignoring day-of-month. */
export function monthsBetween(a: CalendarDay, b: CalendarDay): number {
	const from = dayParts(a);
	const to = dayParts(b);
	return (to.year - from.year) * 12 + (to.month - from.month);
}

/**
 * Adds N calendar months to a day, preserving day-of-month; clamps to the
 * target month's last day when the original day doesn't exist there (e.g.
 * Jan 31 + 1 month → Feb 28/29, not March 3).
 */
export function addMonthsClamped(day: CalendarDay, months: number): CalendarDay {
	const { year, month, dayOfMonth } = dayParts(day);
	const target = dayParts(calendarDay(year, month + months, 1));
	return calendarDay(target.year, target.month, Math.min(dayOfMonth, daysInMonth(target.year, target.month)));
}

/**
 * Carries `target` forward by whatever interval separates it from `anchor`,
 * re-anchored at `newAnchor`. When `target` sits on the same day-of-month as
 * `anchor` (a whole-month interval), the carry is calendar months, clamped —
 * so month-length differences don't drift the day-of-month. Otherwise the
 * carry is a whole day count.
 */
export function carryDateForward(anchor: CalendarDay, target: CalendarDay, newAnchor: CalendarDay): CalendarDay {
	const monthDiff = monthsBetween(anchor, target);
	if (monthDiff > 0 && dayParts(anchor).dayOfMonth === dayParts(target).dayOfMonth) {
		return addMonthsClamped(newAnchor, monthDiff);
	}
	return addDays(newAnchor, target - anchor);
}

/**
 * An anniversary note's dates in `year`, the same number of days long. A Feb 29 start falls on
 * Feb 28 in an ordinary year, the last-day-of-month rule reminders follow too.
 */
export function projectAnniversaryDates(
	dateStart: CalendarDay,
	dateEnd: CalendarDay,
	year: number,
): { dateStart: CalendarDay; dateEnd: CalendarDay } {
	const projected = addMonthsClamped(dateStart, (year - yearOf(dateStart)) * 12);
	return { dateStart: projected, dateEnd: addDays(projected, dateEnd - dateStart) };
}

/** YYYY-MM-DD, the form a day takes in frontmatter and in the form's inputs. */
export function formatISODate(day: CalendarDay): string {
	const { year, month, dayOfMonth } = dayParts(day);
	return `${String(year).padStart(4, "0")}-${String(month + 1).padStart(2, "0")}-${String(dayOfMonth).padStart(2, "0")}`;
}

/** One day in words, e.g. "Thu 12 Mar". */
export function formatDayLabel(day: CalendarDay): string {
	const { month, dayOfMonth, weekday } = dayParts(day);
	return `${WEEKDAY_NAMES[weekday]} ${dayOfMonth} ${MONTH_NAMES[month]}`;
}

/** Where a run seen on `from` ends: `formatDayLabel`, plus the year when the end is 300 days off or more and could be read as this year's. */
export function formatEndLabel(end: CalendarDay, from: CalendarDay): string {
	return end - from < 300 ? formatDayLabel(end) : `${formatDayLabel(end)} ${yearOf(end)}`;
}

/** The day's month and year, e.g. "Mar 2026". */
export function formatMonthLabel(day: CalendarDay): string {
	const { year, month } = dayParts(day);
	return `${MONTH_NAMES[month]} ${year}`;
}

export function formatDateRange(start: CalendarDay, end: CalendarDay): string {
	return start === end ? formatISODate(start) : `${formatISODate(start)} → ${formatISODate(end)}`;
}

/**
 * Reads a frontmatter value or form input: text that starts with a real year-month-day
 * (`2026-03-01`, `2026-3-1`, `2026/03/01`). The day is taken as written and whatever follows it is
 * ignored, so a time or a time zone never moves it and a note shows on the same day on every device.
 * Null for anything else: an impossible date (`2026-02-30`), a month alone, another word order, a
 * number, a `Date`.
 */
export function parseDateString(value: unknown): CalendarDay | null {
	if (typeof value !== "string") return null;
	const match = /^\s*(\d{4})([-/])(\d{1,2})\2(\d{1,2})(?!\d)/.exec(value);
	if (!match) return null;
	const year = Number(match[1]);
	const month = Number(match[3]) - 1;
	const dayOfMonth = Number(match[4]);
	const day = calendarDay(year, month, dayOfMonth);
	// An impossible date rolled over into another month.
	const read = dayParts(day);
	return read.month === month && read.dayOfMonth === dayOfMonth ? day : null;
}
