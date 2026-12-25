import { describe, it, expect } from "vitest";
import { mapFrontmatterToItem, deriveReminderItem, extractDisplayFields, hasGateTag } from "./frontmatterMapper";
import type { ColumnMapping, RawCalendarItem } from "../types";
import { day } from "../../test/day";

const mapping: ColumnMapping = {
	titleProp: "title",
	startDateProp: "start",
	endDateProp: "end",
	iconProp: "icon",
	anniversaryProp: "anniversary",
	descriptionProp: "description",
	remindProp: "remindon",
};

function map(fm: Record<string, unknown> | undefined, inlineTags: string[] = []) {
	return mapFrontmatterToItem(fm, inlineTags, "note.md", "note", mapping);
}

describe("mapFrontmatterToItem — gating", () => {
	it("returns null when frontmatter is undefined", () => {
		expect(map(undefined)).toBeNull();
	});

	it("returns null when no gate tag present", () => {
		expect(map({ start: "2024-01-01", tags: ["other"] })).toBeNull();
	});

	it("gates on frontmatter.tags array, no # prefix", () => {
		expect(map({ start: "2024-01-01", tags: ["linear-calendar"] })).not.toBeNull();
	});

	it("gates on frontmatter.tags subtag", () => {
		expect(map({ start: "2024-01-01", tags: ["linear-calendar/work"] })).not.toBeNull();
	});

	it("gates on frontmatter.tags as a single string", () => {
		expect(map({ start: "2024-01-01", tags: "linear-calendar" })).not.toBeNull();
	});

	it("gates on inline tag, # prefix required", () => {
		expect(map({ start: "2024-01-01" }, ["#linear-calendar"])).not.toBeNull();
	});

	it("gates on inline subtag", () => {
		expect(map({ start: "2024-01-01" }, ["#linear-calendar/work"])).not.toBeNull();
	});

	it("does not gate on inline tag missing the # prefix", () => {
		expect(map({ start: "2024-01-01" }, ["linear-calendar"])).toBeNull();
	});

	it("returns null when start date prop is missing", () => {
		expect(map({ tags: ["linear-calendar"] })).toBeNull();
	});

	it("returns null when start date is unparseable", () => {
		expect(map({ start: "not-a-date", tags: ["linear-calendar"] })).toBeNull();
	});
});

describe("mapFrontmatterToItem — dates", () => {
	it("defaults dateEnd to dateStart when end prop absent", () => {
		const item = map({ start: "2024-03-10", tags: ["linear-calendar"] });
		expect(item?.dateStart).toEqual(day("2024-03-10"));
		expect(item?.dateEnd).toEqual(day("2024-03-10"));
	});

	it("defaults dateEnd to dateStart when end date is unparseable", () => {
		const item = map({ start: "2024-03-10", end: "garbage", tags: ["linear-calendar"] });
		expect(item?.dateEnd).toEqual(day("2024-03-10"));
	});

	it("uses parsed end date when present", () => {
		const item = map({ start: "2024-03-10", end: "2024-03-15", tags: ["linear-calendar"] });
		expect(item?.dateEnd).toEqual(day("2024-03-15"));
	});
});

describe("mapFrontmatterToItem — unusual dates", () => {
	const tags = ["linear-calendar"];

	it("draws nothing for a start that is not a real year-month-day", () => {
		for (const start of [2026, "2026-03", "2026-02-30", "March 1, 2026"]) expect(map({ start, tags })).toBeNull();
	});

	it("takes the day of a start and end as written, whatever the time and zone", () => {
		const item = map({ start: "2026-03-01T23:30:00Z", end: "2026-03-02T00:30:00+14:00", tags });
		expect([item?.dateStart, item?.dateEnd]).toEqual([day("2026-03-01"), day("2026-03-02")]);
	});

	// 1970-01-01 is day 0, which is falsy.
	it("draws a note that starts, ends or reminds on 1970-01-01", () => {
		expect(map({ start: "1970-01-01", tags })?.dateStart).toBe(day("1970-01-01"));
		const item = map({ start: "1969-12-30", end: "1970-01-01", tags });
		expect(item?.dateEnd).toBe(day("1970-01-01"));
		expect(item && deriveReminderItem(item, { remindon: "1970-01-01" }, mapping)?.dateStart).toBe(day("1970-01-01"));
	});
});

describe("mapFrontmatterToItem — title", () => {
	it("falls back to basename when titleProp is __filename__", () => {
		const item = mapFrontmatterToItem(
			{ start: "2024-01-01", title: "Ignored", tags: ["linear-calendar"] },
			[],
			"note.md",
			"note",
			{ ...mapping, titleProp: "__filename__" },
		);
		expect(item?.title).toBe("note");
	});

	it("uses frontmatter title when present", () => {
		const item = map({ start: "2024-01-01", title: "My Event", tags: ["linear-calendar"] });
		expect(item?.title).toBe("My Event");
	});

	it("falls back to basename when title prop is missing or not text", () => {
		expect(map({ start: "2024-01-01", tags: ["linear-calendar"] })?.title).toBe("note");
		expect(map({ start: "2024-01-01", title: ["a"], tags: ["linear-calendar"] })?.title).toBe("note");
	});

	it("reads a number as text", () => {
		expect(map({ start: "2024-01-01", title: 1984, tags: ["linear-calendar"] })?.title).toBe("1984");
		expect(map({ start: "2024-01-01", title: 0, tags: ["linear-calendar"] })?.title).toBe("0");
	});
});

describe("mapFrontmatterToItem — robustness", () => {
	it("treats an end before the start as a single-day item", () => {
		const item = map({ start: "2024-05-10", end: "2024-03-01", tags: ["linear-calendar"] });
		expect(item?.dateEnd).toEqual(item?.dateStart);
	});

	it("takes the category from an inline subtag when frontmatter has none", () => {
		const item = map({ start: "2024-05-10" }, ["#linear-calendar/work"]);
		expect(item?.tags).toEqual(["linear-calendar/work"]);
	});
});

describe("mapFrontmatterToItem — tags/icon/anniversary/description", () => {
	it("keeps only linear-calendar/ subtags in the returned tags list", () => {
		const item = map({ start: "2024-01-01", tags: ["linear-calendar", "linear-calendar/work", "other"] });
		expect(item?.tags).toEqual(["linear-calendar/work"]);
	});

	it("extracts icon when present as a string", () => {
		const item = map({ start: "2024-01-01", tags: ["linear-calendar"], icon: "cake" });
		expect(item?.icon).toBe("cake");
	});

	it("leaves icon and description undefined when not text", () => {
		const item = map({ start: "2024-01-01", tags: ["linear-calendar"], icon: ["cake"], description: true });
		expect(item?.icon).toBeUndefined();
		expect(item?.description).toBeUndefined();
	});

	it("reads a number as text in icon and description", () => {
		const item = map({ start: "2024-01-01", tags: ["linear-calendar"], icon: 1, description: 42 });
		expect(item).toMatchObject({ icon: "1", description: "42" });
	});

	it.each([true, "true", "yes", "Yes", " TRUE "])("repeats a note whose anniversary is %j", (anniversary) => {
		expect(map({ start: "2024-01-01", tags: ["linear-calendar"], anniversary })?.anniversary).toBe(true);
	});

	it.each([false, "no", "monthly", 1, ["yes"], null, ""])("does not repeat a note whose anniversary is %j", (anniversary) => {
		expect(map({ start: "2024-01-01", tags: ["linear-calendar"], anniversary })?.anniversary).toBeUndefined();
	});

	it("leaves anniversary undefined (not false) when absent", () => {
		const item = map({ start: "2024-01-01", tags: ["linear-calendar"] });
		expect(item?.anniversary).toBeUndefined();
	});

	it("trims description and drops empty/whitespace-only values", () => {
		const withDesc = map({ start: "2024-01-01", tags: ["linear-calendar"], description: "  hello  " });
		expect(withDesc?.description).toBe("hello");

		const blank = map({ start: "2024-01-01", tags: ["linear-calendar"], description: "   " });
		expect(blank?.description).toBeUndefined();
	});
});

describe("hasGateTag", () => {
	it("returns false when frontmatter.tags is undefined and there are no inline tags", () => {
		expect(hasGateTag(undefined, [])).toBe(false);
	});

	it("gates on the bare frontmatter tag", () => {
		expect(hasGateTag(["linear-calendar"], [])).toBe(true);
	});

	it("gates on a frontmatter subtag", () => {
		expect(hasGateTag(["linear-calendar/work"], [])).toBe(true);
	});

	it("gates on frontmatter.tags as a single string", () => {
		expect(hasGateTag("linear-calendar", [])).toBe(true);
	});

	it("gates on an inline tag, # prefix required", () => {
		expect(hasGateTag(undefined, ["#linear-calendar"])).toBe(true);
	});

	it("gates on an inline subtag", () => {
		expect(hasGateTag(undefined, ["#linear-calendar/work"])).toBe(true);
	});

	it("does not gate on an inline tag missing the # prefix", () => {
		expect(hasGateTag(undefined, ["linear-calendar"])).toBe(false);
	});

	it("does not gate on an unrelated tag", () => {
		expect(hasGateTag(["other"], ["#other"])).toBe(false);
	});
});

describe("extractDisplayFields", () => {
	it("returns all matching linear-calendar/ subtags, excluding the bare gate tag", () => {
		const fields = extractDisplayFields(
			{ tags: ["linear-calendar", "linear-calendar/work", "linear-calendar/home", "other"] },
			mapping,
		);
		expect(fields.tags).toEqual(["linear-calendar/work", "linear-calendar/home"]);
	});

	it("returns an empty tags array when no subtags are present", () => {
		const fields = extractDisplayFields({ tags: ["linear-calendar"] }, mapping);
		expect(fields.tags).toEqual([]);
	});

	it("leaves icon/description undefined and anniversary false when their props are missing", () => {
		const fields = extractDisplayFields({}, mapping);
		expect(fields.icon).toBeUndefined();
		expect(fields.description).toBeUndefined();
		expect(fields.anniversary).toBe(false);
	});

	it("trims description and drops whitespace-only values to undefined", () => {
		expect(extractDisplayFields({ description: "  hello  " }, mapping).description).toBe("hello");
		expect(extractDisplayFields({ description: "   " }, mapping).description).toBeUndefined();
	});
});

describe("deriveReminderItem", () => {
	const baseItem: RawCalendarItem = {
		kind: "event",
		filePath: "note.md",
		title: "Cleaning AC",
		dateStart: day("2026-08-21"),
		dateEnd: day("2026-08-21"),
		tags: ["linear-calendar/chores"],
		icon: "wind",
	};

	it("returns null when remindProp is unset in mapping", () => {
		expect(deriveReminderItem(baseItem, { remindon: "2026-12-21" }, { ...mapping, remindProp: "" })).toBeNull();
	});

	it("returns null when the frontmatter key is absent", () => {
		expect(deriveReminderItem(baseItem, {}, mapping)).toBeNull();
	});

	it("returns null when the reminder date is unparseable", () => {
		expect(deriveReminderItem(baseItem, { remindon: "not-a-date" }, mapping)).toBeNull();
	});

	it("derives a ghost item at the remindOn date, single-day, kind reminder", () => {
		const ghost = deriveReminderItem(baseItem, { remindon: "2026-12-21" }, mapping);
		expect(ghost?.dateStart).toEqual(day("2026-12-21"));
		expect(ghost?.dateEnd).toEqual(day("2026-12-21"));
		expect(ghost?.kind).toBe("reminder");
	});

	it("carries over filePath, title, tags, and icon from the source item", () => {
		const ghost = deriveReminderItem(baseItem, { remindon: "2026-12-21" }, mapping);
		expect(ghost?.filePath).toBe("note.md");
		expect(ghost?.title).toBe("Cleaning AC");
		expect(ghost?.tags).toEqual(["linear-calendar/chores"]);
		expect(ghost?.icon).toBe("wind");
	});

	it("does not carry the source item's anniversary flag onto the ghost", () => {
		const anniversaryItem: RawCalendarItem = { ...baseItem, anniversary: true };
		const ghost = deriveReminderItem(anniversaryItem, { remindon: "2026-12-21" }, mapping);
		expect(ghost?.anniversary).toBeUndefined();
	});
});
