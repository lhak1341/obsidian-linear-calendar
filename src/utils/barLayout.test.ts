import { describe, it, expect } from "vitest";
import { gridArea, isOneDay, layoutBars, splitByMonth } from "./barLayout";
import type { CalendarItem } from "../types";
import { day } from "../../test/day";

function item(start: string, end: string, title = "T"): CalendarItem {
	return { kind: "event", filePath: `${title}.md`, title, dateStart: day(start), dateEnd: day(end) };
}

const dd = (n: number) => String(n).padStart(2, "0");

/** An item inside January 2024, days `a`..`b`. */
const jan = (a: number, b: number, title = "T") => item(`2024-01-${dd(a)}`, `2024-01-${dd(b)}`, title);

describe("splitByMonth", () => {
	it("returns a single span when start and end are in the same month", () => {
		expect(splitByMonth(day("2024-04-05"), day("2024-04-20"), 2024)).toEqual([{ row: 3, startDay: 5, endDay: 20 }]);
	});

	it("fills the months between with whole months", () => {
		expect(splitByMonth(day("2024-02-20"), day("2024-04-10"), 2024)).toEqual([
			{ row: 1, startDay: 20, endDay: 29 }, // Feb 2024 has 29 days
			{ row: 2, startDay: 1, endDay: 31 },
			{ row: 3, startDay: 1, endDay: 10 },
		]);
	});

	it("uses 28 days for February in a non-leap year", () => {
		expect(splitByMonth(day("2023-02-15"), day("2023-03-05"), 2023)).toEqual([
			{ row: 1, startDay: 15, endDay: 28 },
			{ row: 2, startDay: 1, endDay: 5 },
		]);
	});

	it("clips a start before the year to Jan 1", () => {
		const spans = splitByMonth(day("2023-11-01"), day("2024-02-15"), 2024);
		expect(spans[0]).toEqual({ row: 0, startDay: 1, endDay: 31 });
		expect(spans[1]).toEqual({ row: 1, startDay: 1, endDay: 15 });
	});

	it("clips an end after the year to Dec 31", () => {
		const spans = splitByMonth(day("2024-11-10"), day("2025-03-01"), 2024);
		expect(spans[spans.length - 1]).toEqual({ row: 11, startDay: 1, endDay: 31 });
	});

	it("returns nothing for a span entirely outside the year", () => {
		expect(splitByMonth(day("2023-01-01"), day("2023-12-31"), 2024)).toEqual([]);
		expect(splitByMonth(day("2025-01-01"), day("2025-06-01"), 2024)).toEqual([]);
	});

	it("returns nothing when the end is before the start", () => {
		expect(splitByMonth(day("2024-03-10"), day("2024-02-05"), 2024)).toEqual([]);
		expect(splitByMonth(day("2024-03-10"), day("2024-03-05"), 2024)).toEqual([]);
	});

	it("covers all twelve months for a full-year span", () => {
		const spans = splitByMonth(day("2024-01-01"), day("2024-12-31"), 2024);
		expect(spans).toHaveLength(12);
		expect(spans[11]).toEqual({ row: 11, startDay: 1, endDay: 31 });
	});

	it("keeps a single-day span on the year's first and last day", () => {
		expect(splitByMonth(day("2024-12-31"), day("2024-12-31"), 2024)).toEqual([{ row: 11, startDay: 31, endDay: 31 }]);
		expect(splitByMonth(day("2024-01-01"), day("2024-01-01"), 2024)).toEqual([{ row: 0, startDay: 1, endDay: 1 }]);
	});
});

describe("layoutBars: placements", () => {
	it("is empty for a month with no items", () => {
		expect(layoutBars([], 2024, 8).placementsFor(0)).toEqual([]);
	});

	it("puts a single bar in lane 0", () => {
		const [a] = layoutBars([jan(1, 10)], 2024, 8).placementsFor(0);
		expect(a.lane).toBe(0);
	});

	it("gives a multi-month item one segment per month, all pointing at the item", () => {
		const src = item("2024-01-15", "2024-03-10");
		const layout = layoutBars([src], 2024, 8);
		expect(layout.placementsFor(0)[0].segment).toMatchObject({ row: 0, startDay: 15, endDay: 31 });
		expect(layout.placementsFor(1)[0].segment).toMatchObject({ row: 1, startDay: 1, endDay: 29 });
		expect(layout.placementsFor(2)[0].segment).toMatchObject({ row: 2, startDay: 1, endDay: 10 });
		expect(layout.placementsFor(3)).toEqual([]);
		for (const m of [0, 1, 2]) expect(layout.placementsFor(m)[0].segment.item).toBe(src);
	});

	it("lets a bar share a lane with one that ends the day before it starts", () => {
		const lanes = layoutBars([jan(1, 9), jan(10, 20)], 2024, 8).placementsFor(0).map((p) => p.lane);
		expect(lanes).toEqual([0, 0]);
	});

	it("sends same-day adjacency to a new lane", () => {
		const lanes = layoutBars([jan(1, 10), jan(10, 20)], 2024, 8).placementsFor(0).map((p) => p.lane);
		expect(lanes).toEqual([0, 1]);
	});

	it("stacks fully overlapping bars into lanes 0 and 1", () => {
		const lanes = layoutBars([jan(1, 31, "a"), jan(1, 31, "b")], 2024, 8).placementsFor(0).map((p) => p.lane);
		expect(lanes).toEqual([0, 1]);
	});

	it("packs greedily into the earliest free lane, whatever order the items arrive in", () => {
		const a = jan(1, 10, "a");
		const b = jan(1, 10, "b");
		const c = jan(11, 20, "c");
		const laneOf = (title: string) =>
			layoutBars([c, a, b], 2024, 8).placementsFor(0).find((p) => p.segment.item.title === title)?.lane;
		expect(laneOf("a")).toBe(0);
		expect(laneOf("b")).toBe(1);
		expect(laneOf("c")).toBe(0);
	});

	it("drops bars that would need more than maxLanes lanes", () => {
		const placements = layoutBars([jan(1, 31, "a"), jan(1, 31, "b"), jan(1, 31, "c")], 2024, 2).placementsFor(0);
		expect(placements.map((p) => p.lane)).toEqual([0, 1]);
	});

	it("drops everything when maxLanes is 0", () => {
		expect(layoutBars([jan(1, 10)], 2024, 0).placementsFor(0)).toEqual([]);
	});
});

describe("layoutBars: previewMove", () => {
	const feb = (a: number, b: number, title = "T") => item(`2024-02-${dd(a)}`, `2024-02-${dd(b)}`, title);

	it("returns the home slice and no ghosts for a move inside the home month", () => {
		const layout = layoutBars([jan(5, 10)], 2024, 8);
		expect(layout.previewMove(0, day("2024-01-08"), day("2024-01-13")))
			.toEqual({ home: { row: 0, startDay: 8, endDay: 13 }, ghosts: [] });
	});

	it("puts ghosts for the other months in the first free lane", () => {
		const layout = layoutBars([jan(20, 25), feb(1, 29, "busy")], 2024, 8);
		const { home, ghosts } = layout.previewMove(0, day("2024-01-28"), day("2024-02-05"));
		expect(home).toEqual({ row: 0, startDay: 28, endDay: 31 });
		expect(ghosts).toEqual([{ row: 1, startDay: 1, endDay: 5, lane: 1 }]); // lane 0 is taken by "busy"
	});

	it("reports no home slice when the new dates leave the home month", () => {
		const layout = layoutBars([jan(5, 10)], 2024, 8);
		const { home, ghosts } = layout.previewMove(0, day("2024-02-05"), day("2024-02-08"));
		expect(home).toBeNull();
		expect(ghosts).toEqual([{ row: 1, startDay: 5, endDay: 8, lane: 0 }]);
	});

	it("treats a shared end day as an overlap", () => {
		const layout = layoutBars([feb(1, 10)], 2024, 8);
		const { ghosts } = layout.previewMove(0, day("2024-02-10"), day("2024-02-20"));
		expect(ghosts[0].lane).toBe(1);
	});

	it("treats a ghost ending on the day a bar starts as an overlap", () => {
		const layout = layoutBars([feb(10, 20)], 2024, 8);
		const { ghosts } = layout.previewMove(0, day("2024-02-01"), day("2024-02-10"));
		expect(ghosts[0].lane).toBe(1);
	});

	it("treats strictly adjacent days as no overlap", () => {
		const layout = layoutBars([feb(1, 9)], 2024, 8);
		const { ghosts } = layout.previewMove(0, day("2024-02-10"), day("2024-02-20"));
		expect(ghosts[0].lane).toBe(0);
	});

	it("fits a ghost into a gap between bars in the same lane", () => {
		const layout = layoutBars([feb(1, 5, "a"), feb(20, 29, "b")], 2024, 8);
		const { ghosts } = layout.previewMove(0, day("2024-02-08"), day("2024-02-15"));
		expect(ghosts[0].lane).toBe(0);
	});

	it("omits a ghost when every lane under the cap is taken", () => {
		const layout = layoutBars([feb(1, 29, "a"), feb(1, 29, "b")], 2024, 2);
		const { home, ghosts } = layout.previewMove(0, day("2024-01-30"), day("2024-02-03"));
		expect(home).toEqual({ row: 0, startDay: 30, endDay: 31 });
		expect(ghosts).toEqual([]);
	});

	it("clips the preview to the layout's year", () => {
		const layout = layoutBars([], 2024, 8);
		expect(layout.previewMove(11, day("2024-12-30"), day("2025-01-03")))
			.toEqual({ home: { row: 11, startDay: 30, endDay: 31 }, ghosts: [] });
	});
});

describe("gridArea", () => {
	it("days along columns offset by the weekday, lanes below the header", () => {
		expect(gridArea({ row: 0, startDay: 5, endDay: 10 }, 2, 2))
			.toEqual({ gridColumn: "7 / span 6", gridRow: "4" });
	});

	it("a single day spans 1", () => {
		expect(gridArea({ row: 0, startDay: 15, endDay: 15 }, 0, 0).gridColumn).toBe("15 / span 1");
	});
});

describe("isOneDay", () => {
	it("goes by the slice drawn in the row, not the item's whole span", () => {
		const [january, february] = splitByMonth(day("2024-01-31"), day("2024-02-04"), 2024);
		expect(isOneDay(january)).toBe(true);
		expect(isOneDay(february)).toBe(false);
	});
});
