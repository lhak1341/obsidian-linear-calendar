import { describe, it, expect } from "vitest";
import {
	dayOfYear,
	daysInYear,
	isLeapYear,
	daysInMonth,
	dateFromDayOfYear,
	formatDateRange,
	formatDayLabel,
	formatISODate,
	daysBetween,
	monthsBetween,
	addMonthsClamped,
	parseDateString,
	monthBoundaries,
	projectAnniversaryDates,
	carryDateForward,
	shiftMonth,
} from "./dateUtils";

describe("isLeapYear", () => {
	it("divisible by 4 is leap", () => expect(isLeapYear(2024)).toBe(true));
	it("century year is not leap", () => expect(isLeapYear(1900)).toBe(false));
	it("400-year multiple is leap", () => expect(isLeapYear(2000)).toBe(true));
	it("common year", () => expect(isLeapYear(2023)).toBe(false));
});

describe("daysInMonth", () => {
	it("returns 31 for January and December", () => {
		expect(daysInMonth(2024, 0)).toBe(31);
		expect(daysInMonth(2024, 11)).toBe(31);
	});

	it("returns 28 for February in a non-leap year and 29 in a leap year", () => {
		expect(daysInMonth(2023, 1)).toBe(28);
		expect(daysInMonth(2024, 1)).toBe(29);
	});

	it("returns 30 for April", () => {
		expect(daysInMonth(2024, 3)).toBe(30);
	});
});

describe("daysInYear", () => {
	it("leap year = 366", () => expect(daysInYear(2024)).toBe(366));
	it("common year = 365", () => expect(daysInYear(2023)).toBe(365));
});

describe("dayOfYear", () => {
	it("Jan 1 = 1", () => expect(dayOfYear(new Date(2024, 0, 1))).toBe(1));
	it("Dec 31 non-leap = 365", () => expect(dayOfYear(new Date(2023, 11, 31))).toBe(365));
	it("Dec 31 leap = 366", () => expect(dayOfYear(new Date(2024, 11, 31))).toBe(366));
	it("Feb 28 common year = 59", () => expect(dayOfYear(new Date(2023, 1, 28))).toBe(59));
	it("Mar 1 common year = 60", () => expect(dayOfYear(new Date(2023, 2, 1))).toBe(60));
	it("Mar 1 leap year = 61", () => expect(dayOfYear(new Date(2024, 2, 1))).toBe(61));
});

describe("dateFromDayOfYear", () => {
	it("day 1 = Jan 1", () => {
		const d = dateFromDayOfYear(1, 2024);
		expect(d.getMonth()).toBe(0);
		expect(d.getDate()).toBe(1);
	});
	it("round-trips with dayOfYear", () => {
		const day = 200;
		expect(dayOfYear(dateFromDayOfYear(day, 2023))).toBe(day);
	});
});

describe("formatDateRange", () => {
	it("same date returns single date", () => {
		const d = new Date(2024, 0, 15);
		expect(formatDateRange(d, d)).toBe("2024-01-15");
	});
	it("range returns arrow-separated", () => {
		expect(formatDateRange(new Date(2024, 0, 1), new Date(2024, 2, 31))).toBe(
			"2024-01-01 → 2024-03-31",
		);
	});
	it("pads single-digit month and day", () => {
		expect(formatDateRange(new Date(2024, 1, 5), new Date(2024, 1, 5))).toBe("2024-02-05");
	});
});

describe("parseDateString", () => {
	it("parses YYYY-MM-DD in local time", () => {
		const d = parseDateString("2024-06-15");
		expect(d).not.toBeNull();
		expect(d!.getFullYear()).toBe(2024);
		expect(d!.getMonth()).toBe(5);
		expect(d!.getDate()).toBe(15);
	});
	it("passes through Date objects", () => {
		const input = new Date(2024, 0, 1);
		expect(parseDateString(input)).toBe(input);
	});
	it("returns null for empty string", () => expect(parseDateString("")).toBeNull());
	it("returns null for garbage", () => expect(parseDateString("not-a-date")).toBeNull());
	it("returns null for null", () => expect(parseDateString(null)).toBeNull());
	it("returns null for invalid Date", () => expect(parseDateString(new Date("bad"))).toBeNull());
	it("parses numeric timestamp", () => {
		const ts = new Date(2024, 5, 1).getTime();
		const d = parseDateString(ts);
		expect(d).not.toBeNull();
	});
	it("whitespace-only string → null", () => expect(parseDateString("   ")).toBeNull());
	it("Infinity → null", () => expect(parseDateString(Infinity)).toBeNull());
	it("undefined → null", () => expect(parseDateString(undefined)).toBeNull());
	it("ISO 8601 with time component parses successfully", () => {
		const d = parseDateString("2024-06-15T12:00:00Z");
		expect(d).not.toBeNull();
		expect(d!.getFullYear()).toBeGreaterThanOrEqual(2024);
	});
	it("invalid calendar date Feb 30 rolls to Mar 1 (JS behavior, not rejected)", () => {
		const d = parseDateString("2024-02-30");
		expect(d).not.toBeNull();
		expect(d!.getMonth()).toBe(2); // March
		expect(d!.getDate()).toBe(1);
	});
});

describe("projectAnniversaryDates", () => {
	it("projects single-day event into target year", () => {
		const { dateStart, dateEnd } = projectAnniversaryDates(
			new Date(2023, 2, 15),
			new Date(2023, 2, 15),
			2026,
		);
		expect(dateStart.getFullYear()).toBe(2026);
		expect(dateStart.getMonth()).toBe(2);
		expect(dateStart.getDate()).toBe(15);
		expect(dateEnd.getTime()).toBe(dateStart.getTime());
	});

	it("preserves duration for multi-day event", () => {
		const start = new Date(2022, 5, 10); // Jun 10
		const end = new Date(2022, 5, 17);   // Jun 17 — 7 days
		const { dateStart, dateEnd } = projectAnniversaryDates(start, end, 2025);
		const days = (dateEnd.getTime() - dateStart.getTime()) / (1000 * 60 * 60 * 24);
		expect(days).toBe(7);
		expect(dateStart.getFullYear()).toBe(2025);
		expect(dateStart.getMonth()).toBe(5);
		expect(dateStart.getDate()).toBe(10);
	});

	it("year-crossing event: dateEnd spills into next year", () => {
		// Dec 29 – Jan 2 (4-day span)
		const start = new Date(2023, 11, 29);
		const end = new Date(2024, 0, 2);
		const { dateStart, dateEnd } = projectAnniversaryDates(start, end, 2026);
		expect(dateStart.getFullYear()).toBe(2026);
		expect(dateStart.getMonth()).toBe(11);
		expect(dateStart.getDate()).toBe(29);
		expect(dateEnd.getFullYear()).toBe(2027);
		expect(dateEnd.getMonth()).toBe(0);
		expect(dateEnd.getDate()).toBe(2);
	});

	it("Feb 29 projected to non-leap year overflows to Mar 1 (JS behavior)", () => {
		const { dateStart } = projectAnniversaryDates(
			new Date(2024, 1, 29),
			new Date(2024, 1, 29),
			2025,
		);
		// new Date(2025, 1, 29) → March 1 2025
		expect(dateStart.getFullYear()).toBe(2025);
		expect(dateStart.getMonth()).toBe(2);
		expect(dateStart.getDate()).toBe(1);
	});
});

describe("monthBoundaries", () => {
	it("returns 12 entries", () => expect(monthBoundaries(2024).length).toBe(12));
	it("Jan startDay = 1", () => expect(monthBoundaries(2024)[0].startDay).toBe(1));
	it("Feb has 29 days in leap year", () => expect(monthBoundaries(2024)[1].days).toBe(29));
	it("Feb has 28 days in common year", () => expect(monthBoundaries(2023)[1].days).toBe(28));
	it("Dec startDay = 335 in common year", () => {
		// Jan(31)+Feb(28)+Mar(31)+Apr(30)+May(31)+Jun(30)+Jul(31)+Aug(31)+Sep(30)+Oct(31)+Nov(30) = 334 → Dec 1 = day 335
		expect(monthBoundaries(2023)[11].startDay).toBe(335);
	});
});

describe("formatISODate", () => {
	it("pads month and day", () => expect(formatISODate(new Date(2026, 0, 5))).toBe("2026-01-05"));
	it("no padding needed", () => expect(formatISODate(new Date(2026, 10, 21))).toBe("2026-11-21"));
});

describe("daysBetween", () => {
	it("same day is 0", () => expect(daysBetween(new Date(2026, 7, 21), new Date(2026, 7, 21))).toBe(0));
	it("counts forward whole days", () => expect(daysBetween(new Date(2026, 7, 21), new Date(2026, 7, 26))).toBe(5));
	it("counts backward as negative", () => expect(daysBetween(new Date(2026, 7, 26), new Date(2026, 7, 21))).toBe(-5));
	it("crosses a month boundary", () => expect(daysBetween(new Date(2026, 0, 30), new Date(2026, 1, 2))).toBe(3));
	it("is unaffected by a spring-forward DST transition in between", () => {
		// US spring-forward: 2026-03-08. A naive ms-diff of two local midnights would be off by one hour here.
		expect(daysBetween(new Date(2026, 2, 1), new Date(2026, 2, 15))).toBe(14);
	});
});

describe("monthsBetween", () => {
	it("same month is 0", () => expect(monthsBetween(new Date(2026, 7, 21), new Date(2026, 7, 21))).toBe(0));
	it("counts forward across a year boundary", () => {
		expect(monthsBetween(new Date(2026, 7, 21), new Date(2027, 3, 21))).toBe(8);
	});
	it("counts backward as negative", () => {
		expect(monthsBetween(new Date(2027, 3, 21), new Date(2026, 7, 21))).toBe(-8);
	});
	it("ignores day-of-month", () => {
		expect(monthsBetween(new Date(2026, 7, 1), new Date(2026, 11, 28))).toBe(4);
	});
});

describe("addMonthsClamped", () => {
	it("preserves day-of-month across months of different lengths", () => {
		expect(addMonthsClamped(new Date(2026, 7, 21), 4)).toEqual(new Date(2026, 11, 21));
		expect(addMonthsClamped(new Date(2026, 11, 21), 4)).toEqual(new Date(2027, 3, 21));
	});
	it("clamps to the last day of the target month when the day doesn't exist there", () => {
		expect(addMonthsClamped(new Date(2026, 0, 31), 1)).toEqual(new Date(2026, 1, 28));
	});
	it("clamps to Feb 29 in a leap year", () => {
		expect(addMonthsClamped(new Date(2027, 0, 31), 13)).toEqual(new Date(2028, 1, 29));
	});
	it("rolls over a year boundary", () => {
		expect(addMonthsClamped(new Date(2026, 10, 21), 4)).toEqual(new Date(2027, 2, 21));
	});
});

describe("carryDateForward", () => {
	it("same day-of-month, whole months apart: carries as calendar months from newAnchor", () => {
		// anchor Aug 21, target Dec 21 (4 months, same day-of-month) → newAnchor Sep 21 + 4mo = Jan 21
		const result = carryDateForward(new Date(2026, 7, 21), new Date(2026, 11, 21), new Date(2026, 8, 21));
		expect(result).toEqual(new Date(2027, 0, 21));
	});

	it("preserves day-of-month across month-length changes", () => {
		// anchor Jan 31, target Mar 31 (2mo) → newAnchor Feb 28 (clamped) + 2mo = Apr 28 (clamped again)
		const result = carryDateForward(new Date(2026, 0, 31), new Date(2026, 2, 31), new Date(2026, 1, 28));
		expect(result).toEqual(new Date(2026, 3, 28));
	});

	it("different day-of-month: carries as whole day count", () => {
		// anchor Aug 21, target Aug 26 (5 days) → newAnchor Sep 1 + 5 days = Sep 6
		const result = carryDateForward(new Date(2026, 7, 21), new Date(2026, 7, 26), new Date(2026, 8, 1));
		expect(result).toEqual(new Date(2026, 8, 6));
	});

	it("same day, zero months apart (same month): falls back to day count (0)", () => {
		const result = carryDateForward(new Date(2026, 7, 21), new Date(2026, 7, 21), new Date(2026, 8, 21));
		expect(result).toEqual(new Date(2026, 8, 21));
	});

	it("day-count carry is DST-safe across a spring-forward transition", () => {
		// anchor Mar 1, target Mar 15 (14 days) → newAnchor Mar 2 + 14 days, spanning 2026-03-08 DST
		const result = carryDateForward(new Date(2026, 2, 1), new Date(2026, 2, 15), new Date(2026, 2, 2));
		expect(result).toEqual(new Date(2026, 2, 16));
	});

	it("promoteReminder's shape: target and newAnchor are the same date, carries the interval forward again", () => {
		const remindOn = new Date(2026, 11, 21);
		const result = carryDateForward(new Date(2026, 7, 21), remindOn, remindOn);
		expect(result).toEqual(new Date(2027, 3, 21));
	});
});

describe("shiftMonth", () => {
	it("moves within a year", () => expect(shiftMonth(2026, 5, 1)).toEqual({ year: 2026, month: 6 }));
	it("rolls forward into the next year", () => expect(shiftMonth(2026, 11, 1)).toEqual({ year: 2027, month: 0 }));
	it("rolls back into the previous year", () => expect(shiftMonth(2026, 0, -1)).toEqual({ year: 2025, month: 11 }));
	it("handles deltas beyond a year", () => {
		expect(shiftMonth(2026, 3, 25)).toEqual({ year: 2028, month: 4 });
		expect(shiftMonth(2026, 3, -15)).toEqual({ year: 2025, month: 0 });
	});
	it("is a no-op for zero", () => expect(shiftMonth(2026, 7, 0)).toEqual({ year: 2026, month: 7 }));
});

describe("formatDayLabel", () => {
	it("names the weekday, day and month", () => {
		expect(formatDayLabel(new Date(2026, 2, 12))).toBe("Thu 12 Mar");
		expect(formatDayLabel(new Date(2026, 10, 1))).toBe("Sun 1 Nov");
	});
});
