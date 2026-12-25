import { describe, it, expect } from "vitest";
import { buildEventFields, emptyFormState, formStateFromFields, moveAnniversarySwitch, moveEnd, moveStart, unreadableMessage, type EventFormState } from "./eventForm";
import { applyFields, readEventFields, readUnreadableValues, type EventFields, type Frontmatter } from "./eventFields";
import type { ColumnMapping } from "./types";
import { day } from "../test/day";

const withRemind = { remindProp: "remindOn" };

function form(over: Partial<EventFormState> = {}): EventFormState {
	return { ...emptyFormState(day("2026-01-31")), ...over };
}

function built(over: Partial<EventFormState>, opts = withRemind) {
	const out = buildEventFields(form(over), opts);
	if (!out.ok) throw new Error("expected ok");
	return out;
}

describe("buildEventFields", () => {
	it("is not submittable without a date, and says nothing", () => {
		expect(buildEventFields(form({ dateStr: "" }), withRemind)).toEqual({ ok: false });
	});
	it("rejects an end before the start with a message", () => {
		const out = buildEventFields(form({ dateEndStr: "2026-01-30" }), withRemind);
		expect(out).toEqual({ ok: false, error: "End date is before the start date." });
	});
	it("accepts an end equal to the start", () => {
		expect(built({ dateEndStr: "2026-01-31" }).fields.dateEnd).toEqual(day("2026-01-31"));
	});
	it("treats an empty end as none", () => expect(built({}).fields.dateEnd).toBeUndefined());
	it("turns empty tag, icon and description into undefined but keeps title as is", () => {
		const { fields } = built({ title: "" });
		expect(fields).toMatchObject({ title: "", tag: undefined, icon: undefined, description: undefined, anniversary: false });
	});
	it("passes filled text fields through", () => {
		const { fields } = built({ title: "Talk", tag: "linear-calendar/work", icon: "mic", description: "hi", anniversary: true });
		expect(fields).toMatchObject({ title: "Talk", tag: "linear-calendar/work", icon: "mic", description: "hi", anniversary: true });
	});

	describe("reminder", () => {
		const on = { remindEnabled: true };
		it("is dropped when disabled", () => expect(built({ remindAmount: "3" }).fields.remindOn).toBeUndefined());
		it("is dropped when the mapping has no remindProp", () => {
			expect(built({ ...on, remindAmount: "3" }, { remindProp: "" }).fields.remindOn).toBeUndefined();
		});
		it("adds days", () => expect(built({ ...on, remindAmount: "3" }).fields.remindOn).toEqual(day("2026-02-03")));
		it("adds weeks", () => expect(built({ ...on, remindAmount: "2", remindUnit: "weeks" }).fields.remindOn).toEqual(day("2026-02-14")));
		it("drops the fraction of an amount", () => {
			expect(built({ ...on, remindAmount: "1.5" }).fields.remindOn).toEqual(day("2026-02-01"));
			expect(built({ ...on, remindAmount: "1.5", remindUnit: "months" }).fields.remindOn).toEqual(day("2026-02-28"));
		});
		it("clamps months to the target month's last day", () => {
			expect(built({ ...on, remindAmount: "1", remindUnit: "months" }).fields.remindOn).toEqual(day("2026-02-28"));
		});
		it("clamps Feb 29 plus a year", () => {
			const out = built({ ...on, dateStr: "2028-02-29", remindAmount: "1", remindUnit: "years" });
			expect(out.fields.remindOn).toEqual(day("2029-02-28"));
		});
		it("ignores a non-positive or non-numeric amount", () => {
			for (const remindAmount of ["", "0", "-2", "abc"]) {
				expect(built({ ...on, remindAmount }).fields.remindOn).toBeUndefined();
			}
		});
		it("uses the exact date in exact mode", () => {
			expect(built({ ...on, remindMode: "exact", remindStr: "2026-03-05", remindAmount: "9" }).fields.remindOn).toEqual(day("2026-03-05"));
		});
		it("is undefined for an empty exact date", () => {
			expect(built({ ...on, remindMode: "exact" }).fields.remindOn).toBeUndefined();
		});
	});
});

describe("moving the dates", () => {
	const dates = (state: EventFormState | null) => state && [state.dateStr, state.dateEndStr];

	it("keeps an event's length when its start moves", () => {
		expect(dates(moveStart(form({ dateStr: "2026-02-27", dateEndStr: "2026-03-02" }), day("2026-12-30")))).toEqual(["2026-12-30", "2027-01-02"]);
	});
	it("gives an event without an end none, and leaves one before the start alone", () => {
		expect(dates(moveStart(form(), day("2026-03-05")))).toEqual(["2026-03-05", ""]);
		expect(dates(moveStart(form({ dateEndStr: "2026-01-20" }), day("2026-01-10")))).toEqual(["2026-01-10", "2026-01-20"]);
	});
	it("takes an end from the start on, and stores none for the start itself", () => {
		expect(dates(moveEnd(form(), day("2026-02-02")))).toEqual(["2026-01-31", "2026-02-02"]);
		expect(dates(moveEnd(form({ dateEndStr: "2026-02-02" }), day("2026-01-31")))).toEqual(["2026-01-31", ""]);
		expect(moveEnd(form(), day("2026-01-30"))).toBeNull();
	});
	it("stores an end on the start itself when it replaces one the form can't read", () => {
		expect(dates(moveEnd(form({ unreadable: { dateEnd: "soon" } }), day("2026-01-31")))).toEqual(["2026-01-31", "2026-01-31"]);
	});
});

describe("formStateFromFields", () => {
	const base = form({ dateStr: "2026-05-05" });

	it("keeps the base for a note with nothing set", () => {
		expect(formStateFromFields(undefined, {}, base)).toEqual({ ...base, title: "", tag: "", anniversary: false });
	});
	it("shows a stored reminder as an exact date", () => {
		const out = formStateFromFields(day("2026-01-01"), { remindOn: day("2026-01-08") }, base);
		expect(out).toMatchObject({ remindEnabled: true, remindMode: "exact", remindStr: "2026-01-08", dateStr: "2026-01-01" });
	});
	it("round-trips 1970-01-01, which is day 0", () => {
		const epoch = day("1970-01-01");
		const fields: EventFields = { title: "", anniversary: false, dateEnd: epoch, remindOn: epoch };
		const state = formStateFromFields(epoch, fields, base);
		expect(state).toMatchObject({ dateStr: "1970-01-01", dateEndStr: "1970-01-01", remindStr: "1970-01-01" });
		expect(buildEventFields(state, withRemind)).toEqual({ ok: true, date: epoch, fields });
		expect(buildEventFields({ ...state, dateStr: "1970-01-02" }, withRemind)).toMatchObject({ ok: false });
	});
	it("round-trips fields through the form", () => {
		const fields: EventFields = {
			title: "Talk", tag: "linear-calendar/work", icon: "mic", anniversary: true,
			dateEnd: day("2026-01-03"), description: "hi", remindOn: day("2025-12-25"),
		};
		const date = day("2026-01-01");
		const out = buildEventFields(formStateFromFields(date, fields, base), withRemind);
		expect(out).toEqual({ ok: true, date, fields });
	});
});

/** A note opened in the form, changed there, and saved: the whole path but the widgets and the vault. */
describe("saving an edited note", () => {
	const mapping: ColumnMapping = {
		titleProp: "title",
		startDateProp: "dateStart",
		endDateProp: "dateEnd",
		iconProp: "icon",
		anniversaryProp: "anniversary",
		descriptionProp: "description",
		remindProp: "remindOn",
	};
	/** Dates the plugin can't read. */
	const unreadable = { title: "Trip", dateStart: "2026-03-01", dateEnd: "March 5, 2026", remindOn: "next spring" };

	function opened(fm: Frontmatter): EventFormState {
		const { date, fields } = readEventFields(fm, mapping);
		return formStateFromFields(date, fields, form(), readUnreadableValues(fm, mapping));
	}

	function saved(fm: Frontmatter, change: Partial<EventFormState>): Frontmatter {
		const out = buildEventFields({ ...opened(fm), ...change }, withRemind);
		if (!out.ok) throw new Error("expected ok");
		const after = { ...fm };
		applyFields(after, mapping, out.date, out.fields, "replace");
		return after;
	}

	it("keeps both dates when only the title changed", () => {
		expect(saved(unreadable, { title: "Holiday" })).toMatchObject({ title: "Holiday", dateEnd: "March 5, 2026", remindOn: "next spring" });
	});
	it("replaces a kept end with a date typed in the field", () => {
		expect(saved(unreadable, { dateEndStr: "2026-03-05" })).toMatchObject({ dateEnd: "2026-03-05", remindOn: "next spring" });
	});
	it("replaces a kept reminder with a date typed in the field", () => {
		expect(saved(unreadable, { remindStr: "2026-04-01" })).toMatchObject({ dateEnd: "March 5, 2026", remindOn: "2026-04-01" });
	});
	it("opens an unreadable reminder switched on, with an empty exact date", () => {
		expect(opened(unreadable)).toMatchObject({ remindEnabled: true, remindMode: "exact", remindStr: "" });
	});
	it("keeps the reminder while it is on without a usable amount", () => {
		expect(saved(unreadable, { remindMode: "relative", remindAmount: "0" }).remindOn).toBe("next spring");
	});
	it("removes the reminder when it is off", () => {
		const after = saved(unreadable, { remindEnabled: false });
		expect(after).not.toHaveProperty("remindOn");
		expect(after.dateEnd).toBe("March 5, 2026");
	});
	it("still clears a readable date when its field is blanked", () => {
		const after = saved({ ...unreadable, dateEnd: "2026-03-05", remindOn: "2026-04-01" }, { dateEndStr: "", remindStr: "" });
		expect(after).not.toHaveProperty("dateEnd");
		expect(after).not.toHaveProperty("remindOn");
	});

	it("says a date is kept, quoting it, until the form no longer keeps it", () => {
		const state = opened(unreadable);
		expect(unreadableMessage(state, "dateEnd")).toBe("The note's end date \"March 5, 2026\" can't be read, so it is kept. Enter a date to replace it.");
		expect(unreadableMessage(state, "remindOn")).toBe("The note's reminder date \"next spring\" can't be read, so it is kept. Enter a date to replace it.");
		expect(unreadableMessage({ ...state, dateEndStr: "2026-03-05" }, "dateEnd")).toBeNull();
		expect(unreadableMessage({ ...state, remindStr: "2026-04-01" }, "remindOn")).toBeNull();
		expect(unreadableMessage({ ...state, remindMode: "relative", remindAmount: "2" }, "remindOn")).toBeNull();
		expect(unreadableMessage({ ...state, remindMode: "relative", remindAmount: "0" }, "remindOn")).toContain("is kept");
	});
	it("warns that a reminder switched off will be removed, whatever date its hidden field holds", () => {
		const off = { ...opened(unreadable), remindEnabled: false, remindStr: "2026-04-01" };
		expect(unreadableMessage(off, "remindOn")).toBe("The note's reminder date \"next spring\" will be removed when you save.");
	});
	it("says nothing about a readable or missing date", () => {
		for (const fm of [{ ...unreadable, dateEnd: "2026-03-05", remindOn: "2026-04-01" }, { dateStart: "2026-03-01" }]) {
			expect(unreadableMessage(opened(fm), "dateEnd")).toBeNull();
			expect(unreadableMessage(opened(fm), "remindOn")).toBeNull();
			expect(unreadableMessage({ ...opened(fm), remindEnabled: false }, "remindOn")).toBeNull();
		}
	});

	const notText = { title: [["Note"]], icon: ["mic"], description: true, dateStart: "2026-03-01" };

	it("keeps a title, icon and description that aren't text when another field changed", () => {
		expect(saved(notText, { dateEndStr: "2026-03-05" })).toMatchObject({ ...notText, dateEnd: "2026-03-05" });
	});
	it.each(["title", "icon", "description"] as const)("replaces a %s that isn't text with one typed in the field", (field) => {
		expect(saved(notText, { [field]: "typed" })).toMatchObject({ ...notText, [field]: "typed" });
	});
	it("writes a number back as text", () => {
		const numbers = { title: 1984, icon: 1, description: 0, dateStart: "2026-03-01" };
		expect(opened(numbers)).toMatchObject({ title: "1984", icon: "1", description: "0" });
		expect(saved(numbers, {})).toMatchObject({ title: "1984", icon: "1", description: "0" });
	});
	it("still clears a text or number whose field is blanked", () => {
		const after = saved({ title: 1984, icon: "mic", description: "hi", dateStart: "2026-03-01" }, { title: "", icon: "", description: "" });
		for (const prop of ["title", "icon", "description"]) expect(after).not.toHaveProperty(prop);
	});
	it("says a value that isn't text is kept, until its field holds something", () => {
		const state = opened(notText);
		expect(unreadableMessage(state, "title")).toBe('The note\'s title ([["Note"]]) isn\'t text, so it is kept. Enter a new one to replace it.');
		expect(unreadableMessage(state, "icon")).toContain('icon (["mic"])');
		expect(unreadableMessage(state, "description")).toContain("description (true)");
		expect(unreadableMessage({ ...state, title: "typed" }, "title")).toBeNull();
		expect(unreadableMessage({ ...state, title: " " }, "title")).toContain("is kept");
		expect(unreadableMessage(opened(unreadable), "title")).toBeNull();
	});

	const monthly = { title: "Trip", dateStart: "2026-03-01", anniversary: "monthly" };

	it("keeps an anniversary it can't read when another field changed", () => {
		expect(saved(monthly, { title: "Holiday" })).toMatchObject({ title: "Holiday", anniversary: "monthly" });
	});
	it("writes true or false once the switch was moved", () => {
		const on = moveAnniversarySwitch(opened(monthly), true);
		expect(saved(monthly, on).anniversary).toBe(true);
		expect(saved(monthly, moveAnniversarySwitch(on, false)).anniversary).toBe(false);
	});
	it("opens a yes switched on, and writes it back as true", () => {
		const yes = { ...monthly, anniversary: "yes" };
		expect(opened(yes).anniversary).toBe(true);
		expect(saved(yes, {}).anniversary).toBe(true);
	});
	it("still writes false for a note with no anniversary, or a true one switched off", () => {
		expect(saved({ title: "Trip", dateStart: "2026-03-01" }, {}).anniversary).toBe(false);
		const yes = { ...monthly, anniversary: true };
		expect(saved(yes, moveAnniversarySwitch(opened(yes), false)).anniversary).toBe(false);
	});
	it("says an anniversary it can't read is kept, until the switch is moved", () => {
		const state = opened(monthly);
		expect(unreadableMessage(state, "anniversary")).toBe("The note's anniversary value \"monthly\" can't be read, so it is kept. Move the switch to replace it.");
		expect(unreadableMessage(moveAnniversarySwitch(state, true), "anniversary")).toBeNull();
		expect(unreadableMessage(opened(unreadable), "anniversary")).toBeNull();
	});
});
