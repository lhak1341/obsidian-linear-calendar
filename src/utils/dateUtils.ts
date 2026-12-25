export const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/**
 * 1-indexed day of year. Jan 1 = 1, Dec 31 = 365 (or 366).
 */
export function dayOfYear(date: Date): number {
	const start = new Date(date.getFullYear(), 0, 0);
	const diff = date.getTime() - start.getTime();
	return Math.floor(diff / (1000 * 60 * 60 * 24));
}

export function daysInYear(year: number): number {
	return isLeapYear(year) ? 366 : 365;
}

export function isLeapYear(year: number): boolean {
	return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function dateFromDayOfYear(day: number, year: number): Date {
	const date = new Date(year, 0);
	date.setDate(day);
	return date;
}

/** Days in `month` (0-indexed) of `year`. */
export function daysInMonth(year: number, month: number): number {
	return new Date(year, month + 1, 0).getDate();
}

/** YYYY-MM-DD for a local-midnight Date. */
export function formatISODate(d: Date): string {
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Calendar months between two local-midnight Dates (b − a), ignoring day-of-month. */
export function monthsBetween(a: Date, b: Date): number {
	return (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
}

/**
 * Adds N calendar months to a date, preserving day-of-month; clamps to the
 * target month's last day when the original day doesn't exist there (e.g.
 * Jan 31 + 1 month → Feb 28/29, not March 3).
 */
export function addMonthsClamped(date: Date, months: number): Date {
	const firstOfTargetMonth = new Date(date.getFullYear(), date.getMonth() + months, 1);
	const daysInTargetMonth = new Date(firstOfTargetMonth.getFullYear(), firstOfTargetMonth.getMonth() + 1, 0).getDate();
	const clampedDay = Math.min(date.getDate(), daysInTargetMonth);
	return new Date(firstOfTargetMonth.getFullYear(), firstOfTargetMonth.getMonth(), clampedDay);
}

/**
 * Whole calendar days between two local-midnight Dates (b − a), DST-safe.
 * Millisecond subtraction drifts across DST transitions; comparing UTC-normalized
 * midnights of the same calendar components does not.
 */
export function daysBetween(a: Date, b: Date): number {
	const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
	const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
	return Math.round((utcB - utcA) / 86_400_000);
}

/**
 * Carries `target` forward by whatever interval separates it from `anchor`,
 * re-anchored at `newAnchor`. When `target` sits on the same day-of-month as
 * `anchor` (a whole-month interval), the carry is calendar months, clamped —
 * so month-length differences don't drift the day-of-month. Otherwise the
 * carry is a whole day count, DST-safe.
 */
export function carryDateForward(anchor: Date, target: Date, newAnchor: Date): Date {
	const monthDiff = monthsBetween(anchor, target);
	if (anchor.getDate() === target.getDate() && monthDiff > 0) {
		return addMonthsClamped(newAnchor, monthDiff);
	}
	const dayDelta = daysBetween(anchor, target);
	return new Date(newAnchor.getFullYear(), newAnchor.getMonth(), newAnchor.getDate() + dayDelta);
}

/** The date's calendar day as a whole number (days since the epoch, local date); time of day and DST never shift it. */
export function dayNumber(d: Date): number {
	return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
}

/** One day in words, e.g. "Thu 12 Mar". */
export function formatDayLabel(d: Date): string {
	return `${WEEKDAY_NAMES[d.getDay()]} ${d.getDate()} ${MONTH_NAMES[d.getMonth()]}`;
}

export function formatDateRange(start: Date, end: Date): string {
	const fmt = (d: Date) =>
		`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

	if (start.getTime() === end.getTime()) {
		return fmt(start);
	}
	return `${fmt(start)} → ${fmt(end)}`;
}

/**
 * Parse a frontmatter value into a Date. Handles:
 * - Date objects (Obsidian sometimes returns these)
 * - YYYY-MM-DD strings
 * - ISO 8601 strings
 * Returns null if unparseable.
 */
export function parseDateString(value: unknown): Date | null {
	if (value instanceof Date) {
		return isNaN(value.getTime()) ? null : value;
	}
	if (typeof value === "number" && isFinite(value)) {
		const d = new Date(value);
		return isNaN(d.getTime()) ? null : d;
	}
	if (typeof value === "string") {
		const trimmed = value.trim();
		if (!trimmed) return null;
		// YYYY-MM-DD: parse in local time to avoid UTC-midnight off-by-one in negative-offset timezones
		const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(trimmed);
		if (dateOnly) {
			const [y, m, d] = trimmed.split("-").map(Number);
			const local = new Date(y, m - 1, d);
			return isNaN(local.getTime()) ? null : local;
		}
		const parsed = new Date(trimmed);
		if (!isNaN(parsed.getTime())) {
			return parsed;
		}
	}
	return null;
}

/**
 * Projects an anniversary event's dates into the target year, preserving duration.
 * Caller is responsible for only calling this when dateStart.getFullYear() < year.
 */
export function projectAnniversaryDates(
	dateStart: Date,
	dateEnd: Date,
	year: number,
): { dateStart: Date; dateEnd: Date } {
	const duration = dateEnd.getTime() - dateStart.getTime();
	const projected = new Date(year, dateStart.getMonth(), dateStart.getDate());
	return { dateStart: projected, dateEnd: new Date(projected.getTime() + duration) };
}

/**
 * Month boundaries for a given year.
 * Returns array of { name, startDay, days } for each month.
 */
export function monthBoundaries(
	year: number,
): { name: string; startDay: number; days: number }[] {
	const result: { name: string; startDay: number; days: number }[] = [];
	for (let m = 0; m < 12; m++) {
		const firstOfMonth = new Date(year, m, 1);
		result.push({
			name: MONTH_NAMES[m],
			startDay: dayOfYear(firstOfMonth),
			days: daysInMonth(year, m),
		});
	}
	return result;
}

/** `delta` months from (`year`, 0-based `month`), rolling the year over in either direction. */
export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
	const total = year * 12 + month + delta;
	return { year: Math.floor(total / 12), month: ((total % 12) + 12) % 12 };
}
