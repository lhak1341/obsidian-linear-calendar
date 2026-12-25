import { describe, expect, it } from "vitest";
import type { CalendarItem } from "../types";
import type { CalendarDay } from "./calendarDay";
import { MAX_WATERFALL_ROWS } from "../constants";
import { dayListAround, edgeStripWindow, resolveRange, windowEnd, type ViewRange } from "./viewRange";
import { day } from "../../test/day";

const year = (y: number, alignMode: "date" | "weekday" = "date"): ViewRange =>
	({ kind: "year", year: y, alignMode });
const nov6 = { start: day("2026-11-06"), days: 30 };
const dec20 = { start: day("2026-12-20"), days: 30 };
const win = (w: { start: CalendarDay; days: number }): ViewRange => ({ kind: "window", ...w });

function event(filePath: string, dateStart: CalendarDay, dateEnd = dateStart, extra: Partial<CalendarItem> = {}): CalendarItem {
	return { kind: "event", title: filePath, filePath, dateStart, dateEnd, ...extra } as CalendarItem;
}

describe("windowEnd", () => {
	it("is the last day inside", () => {
		expect(windowEnd(nov6)).toEqual(day("2026-12-05"));
	});
});

describe("year rows", () => {
	it("has one row per month, labelled", () => {
		const { rows } = resolveRange(year(2026));
		expect(rows.map((r) => r.label).join(" ")).toBe("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec");
	});

	it("marks the days a narrow calendar still labels: 1, 5, 10, 15, 20, 25 and 30", () => {
		const { rows } = resolveRange({ kind: "year", year: 2026, alignMode: "weekday" });
		const ticks = (row: number) => rows[row].cells.filter((c) => c.tick).map((c) => c.dayOfMonth);
		expect(ticks(0)).toEqual([1, 5, 10, 15, 20, 25, 30]);
		expect(ticks(1)).toEqual([1, 5, 10, 15, 20, 25]);
		const strip = resolveRange({ kind: "window", start: day("2026-11-06"), days: 30 }).rows[0].cells;
		expect(strip.filter((c) => c.tick).map((c) => c.dayOfMonth)).toEqual([10, 15, 20, 25, 30, 1, 5]);
	});

	it("date-aligned: day N in column N-1, every month padded to 31 columns", () => {
		const feb = resolveRange(year(2026)).rows[1];
		expect(feb.columns).toBe(31);
		expect(feb.weekdayOffset).toBe(0);
		expect(feb.cells).toHaveLength(28);
		expect(feb.cells[0]).toEqual({ date: day("2026-02-01"), month: 1, dayOfMonth: 1, column: 0, weekday: 0, monthStart: false, tick: true });
		expect(feb.emptyColumns).toEqual([28, 29, 30]);
	});

	it("gives a leap February 29 days", () => {
		const feb = resolveRange(year(2028)).rows[1];
		expect(feb.cells).toHaveLength(29);
		expect(feb.emptyColumns).toEqual([29, 30]);
	});

	it("weekday-aligned: day 1 sits under its weekday, columns fit the widest month, no padding", () => {
		const { rows } = resolveRange(year(2026, "weekday"));
		// Jan 1 2026 is a Thursday; Aug 2026 starts on a Saturday and has 31 days: 6 + 31.
		expect(rows[0].weekdayOffset).toBe(4);
		expect(rows[0].cells[0]).toMatchObject({ dayOfMonth: 1, column: 4, weekday: 4 });
		expect(rows.every((r) => r.columns === 37)).toBe(true);
		expect(rows.every((r) => r.emptyColumns.length === 0)).toBe(true);
	});

	it("never flags a month start inside a year", () => {
		expect(resolveRange(year(2026)).rows.flatMap((r) => r.cells).some((c) => c.monthStart)).toBe(false);
	});
});

describe("window rows", () => {
	it("is one row of consecutive days across the month end, labelled with the start month", () => {
		const [row, ...rest] = resolveRange(win(nov6)).rows;
		expect(rest).toEqual([]);
		expect(row.label).toBe("Nov");
		expect(row.columns).toBe(30);
		expect(row.cells).toHaveLength(30);
		expect(row.cells[24]).toMatchObject({ date: day("2026-11-30"), month: 10, dayOfMonth: 30, column: 24 });
		expect(row.cells[25]).toMatchObject({ date: day("2026-12-01"), month: 11, dayOfMonth: 1, column: 25, weekday: 2 });
	});

	it("flags the first of a month after the first column, and only there", () => {
		const cells = resolveRange(win(nov6)).rows[0].cells;
		expect(cells.filter((c) => c.monthStart).map((c) => c.column)).toEqual([25]);
		const startsOnFirst = resolveRange(win({ start: day("2026-12-01"), days: 30 })).rows[0].cells;
		expect(startsOnFirst[0].monthStart).toBe(false);
	});

	it("crosses New Year", () => {
		expect(resolveRange(win(dec20)).rows[0].cells[12]).toMatchObject({ date: day("2027-01-01"), month: 0, dayOfMonth: 1, monthStart: true });
	});
});

describe("locate", () => {
	it("year, date-aligned: the month's row, day - 1", () => {
		expect(resolveRange(year(2026)).locate(day("2026-03-05"))).toEqual({ row: 2, column: 4 });
	});

	it("year, weekday-aligned: shifted by the month's weekday offset", () => {
		expect(resolveRange(year(2026, "weekday")).locate(day("2026-01-01"))).toEqual({ row: 0, column: 4 });
	});

	it("year: null for another year", () => {
		expect(resolveRange(year(2026)).locate(day("2027-01-01"))).toBeNull();
	});

	it("window: counts from zero", () => {
		const range = resolveRange(win(nov6));
		expect(range.locate(day("2026-11-06"))).toEqual({ row: 0, column: 0 });
		expect(range.locate(day("2026-12-05"))).toEqual({ row: 0, column: 29 });
	});

	it("window: null outside", () => {
		const range = resolveRange(win(nov6));
		expect(range.locate(day("2026-11-05"))).toBeNull();
		expect(range.locate(day("2026-12-06"))).toBeNull();
	});

	it("window: finds a day past New Year", () => {
		expect(resolveRange(win(dec20)).locate(day("2027-01-01"))).toEqual({ row: 0, column: 12 });
	});
});

describe("first and last", () => {
	it("year: Jan 1 to Dec 31", () => {
		const range = resolveRange(year(2026));
		expect([range.first, range.last]).toEqual([day("2026-01-01"), day("2026-12-31")]);
	});

	it("window: its start to its last day, across New Year", () => {
		const range = resolveRange(win({ start: day("2026-12-20"), days: 30 }));
		expect([range.first, range.last]).toEqual([day("2026-12-20"), day("2027-01-18")]);
	});
});

describe("layoutBars", () => {
	const stack = (n: number, at: CalendarDay) => Array.from({ length: n }, (_, i) => event(String(i), at));

	it("year: one row per month, lanes capped", () => {
		const at = day("2026-04-10");
		expect(resolveRange(year(2026)).layoutBars(stack(10, at)).placementsFor(3)).toHaveLength(MAX_WATERFALL_ROWS);
	});

	it("year: clips a span begun last year to January's first day", () => {
		const [placement] = resolveRange(year(2026)).layoutBars([event("a", day("2025-12-30"), day("2026-01-03"))]).placementsFor(0);
		expect(placement?.segment).toMatchObject({ row: 0, startDay: 1, endDay: 3 });
	});

	it("window: places a bar by its column, using 1-based days", () => {
		const [placement] = resolveRange(win(nov6)).layoutBars([event("a", day("2026-11-08"))]).placementsFor(0);
		expect(placement?.segment).toMatchObject({ row: 0, startDay: 3, endDay: 3 });
	});

	it("window: uses the same row across the month end", () => {
		const [placement] = resolveRange(win(nov6)).layoutBars([event("a", day("2026-12-01"))]).placementsFor(0);
		expect(placement?.segment.startDay).toBe(26);
	});

	it("window: clips a bar running past either edge", () => {
		const [placement] = resolveRange(win(nov6)).layoutBars([event("a", day("2026-10-01"), day("2027-01-01"))]).placementsFor(0);
		expect(placement?.segment).toMatchObject({ startDay: 1, endDay: 30 });
	});

	it("window: places an across-New-Year event across it", () => {
		const item = event("trip", day("2026-12-30"), day("2027-01-02"));
		const [placement] = resolveRange(win(dec20)).layoutBars([item]).placementsFor(0);
		expect(placement?.segment).toMatchObject({ startDay: 11, endDay: 14 });
	});

	it("window: stacks overlapping bars into lanes and drops those past the cap", () => {
		const placements = resolveRange(win(nov6)).layoutBars(stack(10, day("2026-11-08"))).placementsFor(0);
		expect(placements.map((p) => p.lane)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
	});

	it("window: has nothing for any other row", () => {
		expect(resolveRange(win(nov6)).layoutBars([event("a", day("2026-11-08"))]).placementsFor(1)).toEqual([]);
	});

	describe("window previewMove", () => {
		const layout = resolveRange(win(nov6)).layoutBars([]);

		it("moves the home slice and never makes a ghost", () => {
			expect(layout.previewMove(0, day("2026-11-10"), day("2026-11-12"))).toEqual({
				home: { row: 0, startDay: 5, endDay: 7 },
				ghosts: [],
			});
		});

		it("has no home slice once dragged out of the window", () => {
			expect(layout.previewMove(0, day("2027-01-01"), day("2027-01-01")).home).toBeNull();
		});
	});
});

describe("the edge strip's window", () => {
	const strip = (top: string, today: string) => {
		const window = edgeStripWindow(day(top), day(today));
		return [window.start, windowEnd(window)];
	};

	it("is twelve months from the current one while the list is inside them", () => {
		const ahead = [day("2026-12-01"), day("2027-11-30")];
		expect(strip("2026-12-01", "2026-12-25")).toEqual(ahead);
		expect(strip("2027-11-30", "2026-12-25")).toEqual(ahead);
	});

	it("is the list's calendar year outside them, leap day included", () => {
		expect(strip("2026-11-30", "2026-12-25")).toEqual([day("2026-01-01"), day("2026-12-31")]);
		expect(strip("2028-02-01", "2026-12-25")).toEqual([day("2028-01-01"), day("2028-12-31")]);
	});
});

describe("a day list", () => {
	const range = resolveRange(dayListAround(day("2026-12-25")));

	it("runs from the first of last month to the end of next year, one row per day", () => {
		expect([range.first, range.last]).toEqual([day("2026-11-01"), day("2027-12-31")]);
		expect(range.rows).toHaveLength(426);
		expect(range.rows.every((r) => r.cells.length === 1)).toBe(true);
		expect(range.rows[61]).toMatchObject({ label: "Jan 2027", cells: [{ date: day("2027-01-01"), monthStart: true }] });
	});

	it("reaches back into last year in January", () => {
		expect(resolveRange(dayListAround(day("2027-01-31"))).first).toBe(day("2026-12-01"));
	});

	it("finds a day by its row, and none outside the run", () => {
		expect(range.locate(day("2027-01-01"))).toEqual({ row: 61, column: 0 });
		expect(range.locate(day("2026-10-31"))).toBeNull();
		expect(range.locate(day("2028-01-01"))).toBeNull();
	});

	const lanes = (items: CalendarItem[], iso: string) =>
		range.layoutBars(items).placementsFor(range.locate(day(iso))!.row).map((p) => [p.segment.item.title, p.lane]);

	it("keeps a long item in one lane over all its days, clipped to the run", () => {
		const items = [event("long", day("2026-10-01"), day("2026-12-02")), event("short", day("2026-11-30"), day("2026-12-03"))];
		expect(lanes(items, "2026-11-01")).toEqual([["long", 0]]);
		expect(lanes(items, "2026-12-02")).toEqual([["long", 0], ["short", 1]]);
		expect(lanes(items, "2026-12-03")).toEqual([["short", 1]]);
		expect(lanes(items, "2026-12-04")).toEqual([]);
	});

	it("gives a one-day item no stripe", () => {
		expect(lanes([event("a", day("2026-12-02"))], "2026-12-02")).toEqual([]);
	});
});
