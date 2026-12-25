import { afterEach, describe, it, expect, vi } from "vitest";
import { day } from "../../test/day";
import { expandForSpan, ageOn, describeItem } from "./calendarItems";
import type { RawCalendarItem } from "../types";
import type { CalendarDay } from "./calendarDay";

function raw(start: CalendarDay, end: CalendarDay, overrides: Partial<RawCalendarItem> = {}): RawCalendarItem {
	return { kind: "event", filePath: "n.md", title: "N", dateStart: start, dateEnd: end, ...overrides };
}

/** The year view's request: every item touching `year`. */
const inYear = (raws: RawCalendarItem[], year: number) => expandForSpan(raws, day(`${year}-01-01`), day(`${year}-12-31`));

describe("expandForSpan", () => {
	it("keeps a plain event in its own year as kind event", () => {
		const [item] = inYear([raw(day("2026-05-03"), day("2026-05-03"))], 2026);
		expect(item?.kind).toBe("event");
	});

	it("drops items outside the year", () => {
		expect(inYear([raw(day("2025-05-03"), day("2025-05-03"))], 2026)).toEqual([]);
		expect(inYear([raw(day("2027-01-01"), day("2027-01-01"))], 2026)).toEqual([]);
	});

	it("keeps the item's own span when it runs past both edges of the request", () => {
		const [item] = inYear([raw(day("2025-12-30"), day("2027-01-02"))], 2026);
		expect(item?.dateStart).toEqual(day("2025-12-30"));
		expect(item?.dateEnd).toEqual(day("2027-01-02"));
	});

	it("returns an event across New Year once for a request across New Year", () => {
		const items = expandForSpan([raw(day("2026-12-30"), day("2027-01-02"))], day("2026-12-20"), day("2027-01-18"));
		expect(items).toHaveLength(1);
	});

	it("includes the request's first and last day and nothing past them", () => {
		const at = (iso: string) => expandForSpan([raw(day(iso), day(iso))], day("2026-11-05"), day("2026-11-07"));
		expect(["2026-11-04", "2026-11-05", "2026-11-07", "2026-11-08"].map((iso) => at(iso).length)).toEqual([0, 1, 1, 0]);
	});

	it("keeps an anniversary note in its origin year as kind event", () => {
		const [item] = inYear([raw(day("2020-08-12"), day("2020-08-12"), { anniversary: true })], 2020);
		expect(item?.kind).toBe("event");
	});

	it("projects an anniversary note into a later year as a recurrence with originYear", () => {
		const [item] = inYear([raw(day("2020-08-12"), day("2020-08-12"), { anniversary: true })], 2026);
		expect(item).toMatchObject({ kind: "recurrence", originYear: 2020, dateStart: day("2026-08-12") });
	});

	it("does not project into years before the origin", () => {
		expect(inYear([raw(day("2020-08-12"), day("2020-08-12"), { anniversary: true })], 2019)).toEqual([]);
	});

	it("preserves duration when projecting a multi-day anniversary", () => {
		const [item] = inYear([raw(day("2020-03-10"), day("2020-03-12"), { anniversary: true })], 2026);
		expect(item?.dateStart).toEqual(day("2026-03-10"));
		expect(item?.dateEnd).toEqual(day("2026-03-12"));
	});

	describe("in a time zone with daylight saving", () => {
		afterEach(() => { vi.unstubAllEnvs(); });

		it("keeps an anniversary's length when its own dates span the clock change and the copy's do not", () => {
			vi.stubEnv("TZ", "America/New_York");
			// The zone is really in force: clocks went forward on 9 March 2025, and on 14 March in 2027.
			expect(new Date("2025-03-10T00:00:00").getTimezoneOffset() - new Date("2025-03-08T00:00:00").getTimezoneOffset()).toBe(-60);
			const [item] = inYear([raw(day("2025-03-08"), day("2025-03-10"), { anniversary: true })], 2027);
			expect([item?.dateStart, item?.dateEnd]).toEqual([day("2027-03-08"), day("2027-03-10")]);
		});
	});

	it("shows a leap-day anniversary on Feb 28 in an ordinary year", () => {
		const [item] = inYear([raw(day("2020-02-29"), day("2020-02-29"), { anniversary: true })], 2026);
		expect(item).toMatchObject({ kind: "recurrence", dateStart: day("2026-02-28"), dateEnd: day("2026-02-28") });
	});

	it("passes a reminder ghost through unprojected, even from an anniversary source", () => {
		const ghost = raw(day("2026-12-21"), day("2026-12-21"), { kind: "reminder", anniversary: true });
		expect(inYear([ghost], 2027)).toEqual([]);
		expect(inYear([ghost], 2026)[0]?.kind).toBe("reminder");
	});

	it("shows an anniversary's New Year tail in the next year, beside that year's own copy", () => {
		const note = raw(day("2025-12-30"), day("2026-01-02"), { anniversary: true });
		expect(inYear([note], 2026)).toMatchObject([
			{ kind: "event", dateStart: day("2025-12-30"), dateEnd: day("2026-01-02") },
			{ kind: "recurrence", originYear: 2025, dateStart: day("2026-12-30"), dateEnd: day("2027-01-02") },
		]);
		expect(inYear([note], 2027).map((i) => i.dateStart)).toEqual([day("2026-12-30"), day("2027-12-30")]);
	});

	it("reaches a copy that a leap year's length pushes into the next year", () => {
		// All of 2024 is 366 days, so the 2025 copy ends on 1 January 2026.
		const note = raw(day("2024-01-01"), day("2024-12-31"), { anniversary: true });
		expect(inYear([note], 2026).map((i) => i.dateStart)).toEqual([day("2025-01-01"), day("2026-01-01")]);
	});

	it("keeps a note's two yearly recurrences apart in a request over a year long", () => {
		const note = raw(day("2000-12-25"), day("2000-12-25"), { anniversary: true });
		const items = expandForSpan([note], day("2026-12-01"), day("2028-01-04"));
		expect(items.map((i) => i.dateStart)).toEqual([day("2026-12-25"), day("2027-12-25")]);
	});

	it("strips the raw anniversary flag from the output", () => {
		const [item] = inYear([raw(day("2020-08-12"), day("2020-08-12"), { anniversary: true })], 2026);
		expect(item).not.toHaveProperty("anniversary");
	});
});

describe("ageOn", () => {
	it("is years since origin for a recurrence", () => {
		const [item] = inYear([raw(day("2020-08-12"), day("2020-08-12"), { anniversary: true })], 2026);
		expect(item && ageOn(item)).toBe(6);
	});

	it("is undefined for event and reminder", () => {
		const [event] = inYear([raw(day("2026-08-12"), day("2026-08-12"))], 2026);
		const [ghost] = inYear([raw(day("2026-08-12"), day("2026-08-12"), { kind: "reminder" })], 2026);
		expect(event && ageOn(event)).toBeUndefined();
		expect(ghost && ageOn(ghost)).toBeUndefined();
	});
});

describe("describeItem", () => {
	const BIRTHDAY = "linear-calendar/birthday";
	const first = (rawItem: RawCalendarItem, year: number) => {
		const [item] = inYear([rawItem], year);
		if (!item) throw new Error("item expected");
		return describeItem(item);
	};

	it("gives a single date for a one-day event", () => {
		expect(first(raw(day("2026-05-03"), day("2026-05-03")), 2026).dates).toBe("2026-05-03");
	});

	it("gives start → end for a multi-day event", () => {
		expect(first(raw(day("2026-05-03"), day("2026-05-05")), 2026).dates).toBe("2026-05-03 → 2026-05-05");
	});

	it("reports the note's own span, past the edges of the viewed year", () => {
		const d = first(raw(day("2025-12-30"), day("2026-01-02")), 2026);
		expect(d.dates).toBe("2025-12-30 → 2026-01-02");
	});

	it("strips the category prefix from tag labels", () => {
		const d = first(raw(day("2026-05-03"), day("2026-05-03"), { tags: ["linear-calendar/work", "plain"] }), 2026);
		expect(d.tagLabels).toEqual(["work", "plain"]);
		expect(first(raw(day("2026-05-03"), day("2026-05-03")), 2026).tagLabels).toEqual([]);
	});

	it("labels a birthday recurrence with its age", () => {
		const d = first(raw(day("2020-08-12"), day("2020-08-12"), { anniversary: true, tags: ["other", BIRTHDAY] }), 2026);
		expect(d.ageLabel).toBe("Turns 6");
	});

	it("gives no age label to a non-birthday recurrence", () => {
		const d = first(raw(day("2020-08-12"), day("2020-08-12"), { anniversary: true, tags: ["linear-calendar/work"] }), 2026);
		expect(d.ageLabel).toBeUndefined();
	});

	it("gives no age label to a birthday in its origin year", () => {
		const d = first(raw(day("2026-08-12"), day("2026-08-12"), { anniversary: true, tags: [BIRTHDAY] }), 2026);
		expect(d.ageLabel).toBeUndefined();
	});

	it("passes the description through, or leaves it undefined", () => {
		expect(first(raw(day("2026-05-03"), day("2026-05-03"), { description: "Hi" }), 2026).description).toBe("Hi");
		expect(first(raw(day("2026-05-03"), day("2026-05-03")), 2026).description).toBeUndefined();
	});
});
