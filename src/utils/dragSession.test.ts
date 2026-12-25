import { describe, it, expect } from "vitest";
import { canDrag, startDragSession, type DragMode, type DragSession } from "./dragSession";
import type { CalendarItem, CalendarItemBase } from "../types";
import { day } from "../../test/day";

function makeItem(overrides: Partial<CalendarItemBase> = {}): CalendarItem {
	return {
		kind: "event",
		filePath: "note.md",
		title: "Note",
		dateStart: day("2026-08-21"),
		dateEnd: day("2026-08-21"),
		...overrides,
	};
}

const DAY = 10; // px per day column
const mar10to20 = { start: day("2024-03-10"), end: day("2024-03-20") };

function session(mode: DragMode, span = mar10to20, armed = true): DragSession {
	const s = startDragSession(span, mode, DAY, armed);
	if (!s) throw new Error("expected a session");
	return s;
}

/** Drags `days` day columns from the press and releases. */
function dragBy(mode: DragMode, days: number, span = mar10to20) {
	const s = session(mode, span);
	s.pointer(days * DAY, 0);
	return s.release();
}

describe("startDragSession", () => {
	it("starts no session for a width that is zero, negative or not a number", () => {
		for (const width of [0, -10, Number.NaN, Number.POSITIVE_INFINITY]) {
			expect(startDragSession(mar10to20, "move", width, true)).toBeNull();
		}
	});

	it("does not mutate the span it was given", () => {
		const span = { start: day("2024-03-10"), end: day("2024-03-20") };
		dragBy("move", 7, span);
		expect(span).toEqual(mar10to20);
	});
});

describe("body press: click or drag", () => {
	it("stays a click until the pointer passes 4px on either axis", () => {
		const s = session("move", mar10to20, false);
		expect(s.pointer(4, -4)).toBeNull();
		expect(s.armed).toBe(false);
		s.pointer(0, 5);
		expect(s.armed).toBe(true);
	});

	it("arms on a horizontal move past 4px too, and answers that move's span", () => {
		const s = session("move", mar10to20, false);
		expect(s.pointer(-5, 0)).toBeNull(); // armed, still day 0
		expect(s.armed).toBe(true);
		expect(s.pointer(-12, 0)).toEqual({ start: day("2024-03-09"), end: day("2024-03-19") });
	});

	it("releases nothing when it never armed", () => {
		const s = session("move", mar10to20, false);
		s.pointer(3, 3);
		expect(s.release()).toBeNull();
	});

	it("a handle press is armed from the start", () => {
		expect(session("resize-end").armed).toBe(true);
	});
});

describe("pointer", () => {
	it("answers only when the day changes", () => {
		const s = session("move");
		expect(s.pointer(4, 0)).toBeNull(); // rounds to day 0
		expect(s.pointer(6, 0)).toEqual({ start: day("2024-03-11"), end: day("2024-03-21") });
		expect(s.pointer(14, 0)).toBeNull(); // still day 1
		expect(s.pointer(4, 0)).toEqual(mar10to20); // back to day 0
	});
});

describe("release", () => {
	it("move: shifts both ends", () => {
		expect(dragBy("move", 5)).toEqual({ start: day("2024-03-15"), end: day("2024-03-25") });
		expect(dragBy("move", -3)).toEqual({ start: day("2024-03-07"), end: day("2024-03-17") });
	});

	it("move: crosses New Year both ways", () => {
		const nye = { start: day("2024-12-30"), end: day("2024-12-31") };
		expect(dragBy("move", 3, nye)).toEqual({ start: day("2025-01-02"), end: day("2025-01-03") });
		expect(dragBy("move", -365, { start: day("2025-01-01"), end: day("2025-01-01") }))
			.toEqual({ start: day("2024-01-02"), end: day("2024-01-02") });
	});

	it("resize-end: moves the end, keeps the start", () => {
		expect(dragBy("resize-end", 5)).toEqual({ start: mar10to20.start, end: day("2024-03-25") });
		expect(dragBy("resize-end", -3)).toEqual({ start: mar10to20.start, end: day("2024-03-17") });
	});

	it("resize-end: stops at the start", () => {
		expect(dragBy("resize-end", -100)).toEqual({ start: mar10to20.start, end: mar10to20.start });
	});

	it("resize-start: moves the start, keeps the end", () => {
		expect(dragBy("resize-start", -5)).toEqual({ start: day("2024-03-05"), end: mar10to20.end });
		expect(dragBy("resize-start", 3)).toEqual({ start: day("2024-03-13"), end: mar10to20.end });
	});

	it("resize-start: stops at the end", () => {
		expect(dragBy("resize-start", 100)).toEqual({ start: mar10to20.end, end: mar10to20.end });
	});

	it("releases nothing when dragged back to where it started", () => {
		const s = session("move");
		s.pointer(30, 0);
		s.pointer(0, 0);
		expect(s.release()).toBeNull();
	});

	it("releases nothing for a resize stopped at an edge it already sat on", () => {
		const oneDay = { start: day("2024-03-10"), end: day("2024-03-10") };
		expect(dragBy("resize-end", -3, oneDay)).toBeNull();
		expect(dragBy("resize-start", 3, oneDay)).toBeNull();
	});
});

describe("canDrag", () => {
	it("normal item is draggable", () => expect(canDrag(makeItem())).toBe(true));
	it("recurrence projection is not draggable", () =>
		expect(canDrag({ ...makeItem(), kind: "recurrence", originYear: 2020 })).toBe(false));
	it("reminder ghost is not draggable", () => expect(canDrag({ ...makeItem(), kind: "reminder" })).toBe(false));
});
