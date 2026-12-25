import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { day } from "../../test/day";
import {
	addDays,
	addMonthsClamped,
	calendarDay,
	carryDateForward,
	dayParts,
	daysInMonth,
	formatDateRange,
	formatDayLabel,
	formatEndLabel,
	formatMonthLabel,
	formatISODate,
	monthsBetween,
	parseDateString,
	projectAnniversaryDates,
	toLocalDate,
	today,
	yearOf,
} from "./calendarDay";

describe("calendarDay", () => {
	it("counts days from 1970-01-01, both ways", () => {
		expect(calendarDay(1970, 0, 1)).toBe(0);
		expect(calendarDay(1970, 0, 2)).toBe(1);
		expect(calendarDay(1969, 11, 31)).toBe(-1);
		expect(calendarDay(2026, 2, 1)).toBe(20513);
	});

	it("is one apart for neighbouring days, across a leap day and New Year", () => {
		expect(calendarDay(2024, 2, 1) - calendarDay(2024, 1, 29)).toBe(1);
		expect(calendarDay(2027, 0, 1) - calendarDay(2026, 11, 31)).toBe(1);
	});

	it("does not read a year below 100 as 19xx", () => {
		expect(yearOf(calendarDay(26, 2, 1))).toBe(26);
	});
});

describe("dayParts", () => {
	it("gives the year, 0-based month, day of month and weekday", () => {
		expect(dayParts(day("2026-03-12"))).toEqual({ year: 2026, month: 2, dayOfMonth: 12, weekday: 4 });
	});

	it("works before 1970", () => {
		expect(dayParts(day("1969-12-28"))).toEqual({ year: 1969, month: 11, dayOfMonth: 28, weekday: 0 });
	});
});

describe("addDays", () => {
	it("crosses a month and a year, both ways", () => {
		expect(addDays(day("2026-12-31"), 1)).toBe(day("2027-01-01"));
		expect(addDays(day("2024-03-01"), -1)).toBe(day("2024-02-29"));
	});

	it("drops a fraction, so the result is still a day", () => {
		expect(addDays(day("2026-03-01"), 1.5)).toBe(day("2026-03-02"));
	});
});

/** Runs its body in each time zone: behind UTC with daylight saving, far ahead of it, and one whose clocks change at midnight. */
describe.each(["America/New_York", "Asia/Ho_Chi_Minh", "America/Santiago"])("the device's clock in %s", (zone) => {
	beforeEach(() => {
		vi.stubEnv("TZ", zone);
		vi.useFakeTimers();
		expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toMatch(zone === "Asia/Ho_Chi_Minh" ? /Ho_Chi_Minh|Saigon/ : zone);
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllEnvs();
	});

	it("today is the local date from the day's first minute to its last", () => {
		vi.setSystemTime(new Date(2026, 5, 15, 0, 0));
		expect(today()).toBe(day("2026-06-15"));
		vi.setSystemTime(new Date(2026, 5, 15, 23, 59));
		expect(today()).toBe(day("2026-06-15"));
	});

	it("toLocalDate gives a Date showing that day, every day of a year", () => {
		for (let d = day("2026-01-01"); d <= day("2026-12-31"); d = addDays(d, 1)) {
			const date = toLocalDate(d);
			expect([date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, "0")).join("-")).toBe(formatISODate(d));
		}
	});

	it("reads the day as written, whatever time or zone follows it", () => {
		for (const text of ["2026-03-01T23:30:00Z", "2026-03-01T00:30:00+14:00", "2026-03-01T23:30:00-11:00", "2026-03-01 08:00"]) {
			expect(parseDateString(text)).toBe(day("2026-03-01"));
		}
	});
});

describe("parseDateString", () => {
	it.each(["2026-03-01", "2026-3-1", "2026/03/01", "2026/3/1", " 2026-03-01 "])("reads %j", (text) => {
		expect(parseDateString(text)).toBe(day("2026-03-01"));
	});

	it("reads 1970-01-01 as a day, not as nothing", () => expect(parseDateString("1970-01-01")).toBe(0));

	it("reads a real leap day", () => expect(parseDateString("2024-02-29")).toBe(day("2024-02-29")));

	it.each([
		"", "   ", "not-a-date", "2026", "2026-03", "March 1, 2026", "01/03/2026", "2026-03/01", "20260301", "on 2026-03-01",
		"2026-02-30", "2026-02-29", "2026-13-01", "2026-00-10", "2026-04-31", "2026-03-00", "2026-03-011",
	])("rejects %j", (text) => expect(parseDateString(text)).toBeNull());

	it.each([[2026], [1772323200000], [Infinity], [null], [undefined], [true], [["2026-03-01"]], [new Date(2026, 2, 1)]])(
		"rejects %j, which is not text",
		(value) => expect(parseDateString(value)).toBeNull(),
	);
});

describe("projectAnniversaryDates", () => {
	const project = (start: string, end: string, year: number) => {
		const { dateStart, dateEnd } = projectAnniversaryDates(day(start), day(end), year);
		return [formatISODate(dateStart), formatISODate(dateEnd)];
	};

	it("projects a single-day event into the target year", () => {
		expect(project("2023-03-15", "2023-03-15", 2026)).toEqual(["2026-03-15", "2026-03-15"]);
	});
	it("keeps the length of a multi-day event", () => {
		expect(project("2022-06-10", "2022-06-17", 2025)).toEqual(["2025-06-10", "2025-06-17"]);
	});
	it("lets an event across New Year end in the next year", () => {
		expect(project("2023-12-29", "2024-01-02", 2026)).toEqual(["2026-12-29", "2027-01-02"]);
	});
	it("counts days, so a span over a leap day ends a date earlier or later in other years", () => {
		expect(project("2024-02-28", "2024-03-01", 2025)).toEqual(["2025-02-28", "2025-03-02"]);
	});
	it("puts Feb 29 on Feb 28 in an ordinary year and back on Feb 29 in a leap year", () => {
		expect(project("2024-02-29", "2024-02-29", 2025)).toEqual(["2025-02-28", "2025-02-28"]);
		expect(project("2024-02-29", "2024-02-29", 2028)).toEqual(["2028-02-29", "2028-02-29"]);
	});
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

describe("formatDateRange", () => {
	it("same date returns single date", () => {
		const d = day("2024-01-15");
		expect(formatDateRange(d, d)).toBe("2024-01-15");
	});
	it("range returns arrow-separated", () => {
		expect(formatDateRange(day("2024-01-01"), day("2024-03-31"))).toBe(
			"2024-01-01 → 2024-03-31",
		);
	});
	it("pads single-digit month and day", () => {
		expect(formatDateRange(day("2024-02-05"), day("2024-02-05"))).toBe("2024-02-05");
	});
});

describe("formatISODate", () => {
	it("pads month and day", () => expect(formatISODate(day("2026-01-05"))).toBe("2026-01-05"));
	it("no padding needed", () => expect(formatISODate(day("2026-11-21"))).toBe("2026-11-21"));
});

describe("monthsBetween", () => {
	it("same month is 0", () => expect(monthsBetween(day("2026-08-21"), day("2026-08-21"))).toBe(0));
	it("counts forward across a year boundary", () => {
		expect(monthsBetween(day("2026-08-21"), day("2027-04-21"))).toBe(8);
	});
	it("counts backward as negative", () => {
		expect(monthsBetween(day("2027-04-21"), day("2026-08-21"))).toBe(-8);
	});
	it("ignores day-of-month", () => {
		expect(monthsBetween(day("2026-08-01"), day("2026-12-28"))).toBe(4);
	});
});

describe("addMonthsClamped", () => {
	it("preserves day-of-month across months of different lengths", () => {
		expect(addMonthsClamped(day("2026-08-21"), 4)).toBe(day("2026-12-21"));
		expect(addMonthsClamped(day("2026-12-21"), 4)).toBe(day("2027-04-21"));
	});
	it("clamps to the last day of the target month when the day doesn't exist there", () => {
		expect(addMonthsClamped(day("2026-01-31"), 1)).toBe(day("2026-02-28"));
	});
	it("clamps to Feb 29 in a leap year", () => {
		expect(addMonthsClamped(day("2027-01-31"), 13)).toBe(day("2028-02-29"));
	});
	it("rolls over a year boundary", () => {
		expect(addMonthsClamped(day("2026-11-21"), 4)).toBe(day("2027-03-21"));
	});
});

describe("carryDateForward", () => {
	it("same day-of-month, whole months apart: carries as calendar months from newAnchor", () => {
		// anchor Aug 21, target Dec 21 (4 months, same day-of-month) → newAnchor Sep 21 + 4mo = Jan 21
		const result = carryDateForward(day("2026-08-21"), day("2026-12-21"), day("2026-09-21"));
		expect(result).toBe(day("2027-01-21"));
	});

	it("preserves day-of-month across month-length changes", () => {
		// anchor Jan 31, target Mar 31 (2mo) → newAnchor Feb 28 (clamped) + 2mo = Apr 28 (clamped again)
		const result = carryDateForward(day("2026-01-31"), day("2026-03-31"), day("2026-02-28"));
		expect(result).toBe(day("2026-04-28"));
	});

	it("different day-of-month: carries as whole day count", () => {
		// anchor Aug 21, target Aug 26 (5 days) → newAnchor Sep 1 + 5 days = Sep 6
		const result = carryDateForward(day("2026-08-21"), day("2026-08-26"), day("2026-09-01"));
		expect(result).toBe(day("2026-09-06"));
	});

	it("same day, zero months apart (same month): falls back to day count (0)", () => {
		const result = carryDateForward(day("2026-08-21"), day("2026-08-21"), day("2026-09-21"));
		expect(result).toBe(day("2026-09-21"));
	});

	it("carries a longer day count", () => {
		// anchor Mar 1, target Mar 15 (14 days) → newAnchor Mar 2 + 14 days
		const result = carryDateForward(day("2026-03-01"), day("2026-03-15"), day("2026-03-02"));
		expect(result).toBe(day("2026-03-16"));
	});

	it("promoteReminder's shape: target and newAnchor are the same date, carries the interval forward again", () => {
		const remindOn = day("2026-12-21");
		const result = carryDateForward(day("2026-08-21"), remindOn, remindOn);
		expect(result).toBe(day("2027-04-21"));
	});
});

describe("formatDayLabel", () => {
	it("names the weekday, day and month", () => {
		expect(formatDayLabel(day("2026-03-12"))).toBe("Thu 12 Mar");
		expect(formatDayLabel(day("2026-11-01"))).toBe("Sun 1 Nov");
	});
});

describe("formatEndLabel", () => {
	it("adds the year only to an end far enough off to be mistaken for this year's", () => {
		expect(formatEndLabel(day("2027-01-03"), day("2026-12-25"))).toBe("Sun 3 Jan");
		expect(formatEndLabel(day("2029-12-30"), day("2026-12-30"))).toBe("Sun 30 Dec 2029");
	});
});

describe("formatMonthLabel", () => {
	it("names the month and year", () => {
		expect(formatMonthLabel(day("2027-01-31"))).toBe("Jan 2027");
	});
});
