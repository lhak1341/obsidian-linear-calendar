import { describe, it, expect } from "vitest";
import type { ColumnMapping } from "./types";
import { applyFields, readEventFields, readUnreadableValues, type EventFields, type Frontmatter } from "./eventFields";
import { day } from "../test/day";

const mapping: ColumnMapping = {
	titleProp: "title",
	startDateProp: "dateStart",
	endDateProp: "dateEnd",
	iconProp: "icon",
	anniversaryProp: "anniversary",
	descriptionProp: "description",
	remindProp: "remindOn",
};


const full: EventFields = {
	title: "Talk",
	tag: "linear-calendar/work",
	anniversary: true,
	icon: "mic",
	dateEnd: day("2026-03-03"),
	description: "Keynote",
	remindOn: day("2026-02-25"),
};

describe("readEventFields", () => {
	it.each(["merge", "replace"] as const)("reads back what applyFields wrote (%s)", (mode) => {
		const fm: Frontmatter = {};
		applyFields(fm, mapping, day("2026-03-01"), full, mode);
		expect(readEventFields(fm, mapping)).toEqual({ date: day("2026-03-01"), fields: full });
	});

	it("reads back 1970-01-01, which is day 0", () => {
		const fm: Frontmatter = {};
		const epoch = day("1970-01-01");
		applyFields(fm, mapping, epoch, { dateEnd: epoch, remindOn: epoch }, "replace");
		expect(readEventFields(fm, mapping)).toMatchObject({ date: epoch, fields: { dateEnd: epoch, remindOn: epoch } });
	});

	it("reads an empty submission as no optional fields", () => {
		const fm: Frontmatter = {};
		applyFields(fm, mapping, day("2026-03-01"), {}, "replace");
		expect(readEventFields(fm, mapping)).toEqual({
			date: day("2026-03-01"),
			fields: { anniversary: false },
		});
	});

	it("returns a null date when the start is missing or unparseable", () => {
		expect(readEventFields({}, mapping).date).toBeNull();
		expect(readEventFields({ dateStart: "soon" }, mapping).date).toBeNull();
	});

	it("leaves the title undefined for a filename-titled mapping, even if the key is present", () => {
		const fm = { title: "Ignored", dateStart: "2026-03-01" };
		expect(readEventFields(fm, { ...mapping, titleProp: "__filename__" }).fields.title).toBeUndefined();
	});

	it("leaves the title undefined when the value is not text, and reads a number as text", () => {
		expect(readEventFields({ title: ["a"] }, mapping).fields.title).toBeUndefined();
		expect(readEventFields({ title: 5 }, mapping).fields.title).toBe("5");
	});

	it("reads the first calendar subtag as the tag, and none for the bare gate tag", () => {
		expect(readEventFields({ tags: ["x", "linear-calendar/a", "linear-calendar/b"] }, mapping).fields.tag)
			.toBe("linear-calendar/a");
		expect(readEventFields({ tags: ["linear-calendar"] }, mapping).fields.tag).toBeUndefined();
		expect(readEventFields({ tags: "linear-calendar/solo" }, mapping).fields.tag).toBe("linear-calendar/solo");
	});

	it("skips end and remind dates whose property is unmapped", () => {
		const bare = { ...mapping, endDateProp: "", remindProp: "" };
		const { fields } = readEventFields({ dateEnd: "2026-03-03", remindOn: "2026-02-25", "": "2026-01-01" }, bare);
		expect(fields.dateEnd).toBeUndefined();
		expect(fields.remindOn).toBeUndefined();
	});
});

describe("readUnreadableValues", () => {
	it("returns what the note holds where a date can't be read, as text", () => {
		expect(readUnreadableValues({ dateEnd: "March 5, 2026", remindOn: 2026 }, mapping)).toEqual({ dateEnd: "March 5, 2026", remindOn: "2026" });
		expect(readUnreadableValues({ dateEnd: ["2026-03-05"], remindOn: "2026-02-30" }, mapping))
			.toEqual({ dateEnd: '["2026-03-05"]', remindOn: "2026-02-30" });
	});

	it("leaves out a readable, empty or missing date", () => {
		expect(readUnreadableValues({ dateEnd: "2026-03-05", remindOn: null }, mapping)).toEqual({});
		expect(readUnreadableValues({ dateEnd: " " }, mapping)).toEqual({});
	});

	it("returns a title, icon and description that aren't text", () => {
		expect(readUnreadableValues({ title: [["Note"]], icon: ["mic"], description: true }, mapping))
			.toEqual({ title: '[["Note"]]', icon: '["mic"]', description: "true" });
	});

	it("leaves out a title, icon and description that are text, a number, empty or missing", () => {
		expect(readUnreadableValues({ title: 1984, icon: "mic", description: null }, mapping)).toEqual({});
		expect(readUnreadableValues({ title: "" }, mapping)).toEqual({});
	});

	it("returns an anniversary that is neither a checkbox nor a yes", () => {
		expect(readUnreadableValues({ anniversary: "monthly" }, mapping)).toEqual({ anniversary: "monthly" });
		expect(readUnreadableValues({ anniversary: 1 }, mapping)).toEqual({ anniversary: "1" });
		for (const anniversary of [true, false, "yes", "True", null, ""]) expect(readUnreadableValues({ anniversary }, mapping)).toEqual({});
	});

	it("leaves out a date whose property is unmapped", () => {
		expect(readUnreadableValues({ "": "soon" }, { ...mapping, endDateProp: "", remindProp: "" })).toEqual({});
	});
});
