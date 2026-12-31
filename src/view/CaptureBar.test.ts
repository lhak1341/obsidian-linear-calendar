// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TFile, type App } from "obsidian";
import { Platform, iconRegistry } from "../../test/obsidian-stub";
import { all, item, mouse, setup, the } from "../../test/calendarWorld";
import { day } from "../../test/day";
import { openEventForm } from "../openEventForm";
import type { CalendarItem } from "../types";

interface Note { path: string; frontmatter: Record<string, unknown> }

/** `usedTags`: one other note in the vault for each. */
function openBar({ note, items = [], usedTags = [], titleProp = "title" }: { note?: Note; items?: CalendarItem[]; usedTags?: string[]; titleProp?: string } = {}) {
	const { deps, settings, eventNotes } = setup(items);
	const file = note && Object.assign(new TFile(), { path: note.path, basename: note.path.replace(/^.*\/|\.md$/g, "") });
	deps.app = {
		vault: {
			getAbstractFileByPath: (path: string) => (path === file?.path ? file : null),
			getMarkdownFiles: () => usedTags.map((tag) => Object.assign(new TFile(), { path: tag })),
		},
		metadataCache: { getFileCache: ({ path }: TFile) => ({ frontmatter: path === note?.path ? note.frontmatter : { tags: [path] } }) },
	} as unknown as App;
	settings.colorMap = { "linear-calendar/work": "blue" };
	settings.defaultMapping.titleProp = titleProp;
	openEventForm(deps, note ? { editFilePath: note.path } : { day: day("2026-03-01") });
	return eventNotes;
}

const nameOf = (el: HTMLElement) => el.getAttribute("aria-label") ?? el.textContent ?? "";
const button = (name: string) => all("button").find((el) => nameOf(el) === name);
const press = (name: string) => mouse(the(name, button(name)), "click");
/** A chip's accessible name: what it sets, then its value when it has one. */
const chip = (name: string) => the(name, all("[aria-expanded]").find((el) => nameOf(el).split(": ")[0] === name));
const openPicker = (name: string) => mouse(chip(name), "click");
const isExpanded = (name: string) => chip(name).getAttribute("aria-expanded") === "true";
const findField = (name: string) => all("input, textarea").find((el) => nameOf(el) === name) as HTMLInputElement | HTMLTextAreaElement | undefined;
const field = (name: string) => the(name, findField(name)) as HTMLInputElement | HTMLTextAreaElement;
const isOpen = () => all("[role=dialog]").length > 0;
const tapOutside = () => mouse(the("the bar", all("[role=dialog]")[0].querySelector<HTMLElement>(".lc-capture-outside")!), "click");
const messages = () => all("p").map((el) => el.textContent).filter((text) => text.startsWith("The note's"));

function type(name: string, value: string): void {
	field(name).value = value;
	field(name).dispatchEvent(new Event("input", { bubbles: true }));
}
const pressEnter = (name: string) => field(name).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));

beforeEach(() => {
	vi.useFakeTimers({ now: new Date("2026-03-01T12:00:00") }); // The clock, not a calendar day.
	Object.assign(Platform, { isMobile: true, isPhone: true });
	iconRegistry.listed = ["lucide-plane", "lucide-flask-conical"];
});

afterEach(() => {
	document.body.empty();
	Object.assign(Platform, { isMobile: false, isPhone: false });
	iconRegistry.listed = [];
	vi.useRealTimers();
});

describe("editing a note in the capture bar", () => {
	const note = (tag: string): Note => ({
		path: "Events/2026-03-05 Trip.md",
		frontmatter: {
			title: "Trip", tags: [tag], icon: "plane", datestart: "2026-03-05", dateend: "2026-03-08",
			anniversary: true, remindon: "2026-09-05", description: "Bring the tickets",
		},
	});
	const plain: Note = { path: "Events/Trip.md", frontmatter: { title: "Trip", datestart: "2026-03-05" } };

	it("saved unchanged writes back the same fields, also for a category no chip offers", () => {
		const { update, create } = openBar({ note: note("linear-calendar/unlisted") });
		press("Save");
		expect(update.mock.calls).toEqual([["Events/2026-03-05 Trip.md", day("2026-03-05"), {
			title: "Trip", tag: "linear-calendar/unlisted", icon: "plane", dateEnd: day("2026-03-08"),
			anniversary: true, remindOn: day("2026-09-05"), description: "Bring the tickets", openAfterCreate: false,
		}]]);
		expect(create).not.toHaveBeenCalled();
		expect(isOpen()).toBe(false);
	});

	it("saved after a look in every picker writes back the same fields", () => {
		const { update } = openBar({ note: note("linear-calendar/work") });
		for (const name of ["Date", "Category", "Icon", "Description", "Remind me"]) openPicker(name);
		press("Save");
		expect(update.mock.calls[0][2]).toEqual({
			title: "Trip", tag: "linear-calendar/work", icon: "plane", dateEnd: day("2026-03-08"),
			anniversary: true, remindOn: day("2026-09-05"), description: "Bring the tickets", openAfterCreate: false,
		});
	});

	it("saved unchanged gives a note with only a title and a date no other field", () => {
		const { update } = openBar({ note: plain });
		press("Save");
		expect(update.mock.calls).toEqual([["Events/Trip.md", day("2026-03-05"), { title: "Trip", anniversary: false, openAfterCreate: false }]]);
	});

	it("writes nothing and stays open while the end is before the start", () => {
		const { update } = openBar({ note: { ...plain, frontmatter: { ...plain.frontmatter, dateend: "2026-03-02" } } });
		press("Save");
		expect(update).not.toHaveBeenCalled();
		expect(isOpen()).toBe(true);
	});

	it("offers a title field only when the title is kept in a property, and raises no keyboard", () => {
		openBar({ note: plain });
		expect(field("Title").value).toBe("Trip");
		expect(document.activeElement).not.toBe(field("Title"));
		press("Close");
		openBar({ note: plain, titleProp: "__filename__" });
		expect(findField("Title")).toBeUndefined();
		expect(all("h2").map((el) => el.textContent)).toEqual(["Trip"]);
	});

	it("says what it keeps of values it can't read, with no picker open, and keeps them", () => {
		const { update } = openBar({ note: { ...plain, frontmatter: { ...plain.frontmatter, icon: ["a"], dateend: "March 8", remindon: "next spring", anniversary: "monthly" } } });
		expect(messages()).toEqual(["icon", "end date", "reminder date", "anniversary"].map((what) => expect.stringContaining(what)));
		press("Save");
		expect(update.mock.calls[0][2]).toEqual({ title: "Trip", openAfterCreate: false });
	});

	it("replaces such values once they are set, and warns before removing a reminder", () => {
		const { update } = openBar({ note: { ...plain, frontmatter: { ...plain.frontmatter, dateend: "March 8", remindon: "next spring", anniversary: "monthly" } } });
		press("Repeat yearly");
		openPicker("Date");
		press("Ends: Same day");
		press("Thu 5 Mar"); // The start itself: a one-day event, which the note must now say.
		openPicker("Remind me");
		press("Never");
		expect(messages()).toEqual([expect.stringContaining("will be removed")]);
		press("Save");
		expect(update.mock.calls[0][2]).toEqual({ title: "Trip", anniversary: true, dateEnd: day("2026-03-05"), remindOn: null, openAfterCreate: false });
	});
});

describe("creating a note in the capture bar", () => {
	it("passes on what was entered, does not open the note, and closes", () => {
		const { create, update } = openBar();
		type("Title", "Trip");
		openPicker("Date");
		press("Thu 5 Mar");
		press("Ends: Same day");
		press("Sun 8 Mar");
		openPicker("Category");
		press("work");
		openPicker("Icon");
		type("Search icons", "chem"); // Found by a search word, not its name.
		press("flask-conical");
		openPicker("Description");
		type("Description", "Bring the tickets");
		openPicker("Remind me");
		press("1 month later");
		press("Repeat yearly");
		press("Create");
		expect(create.mock.calls).toEqual([[day("2026-03-05"), {
			title: "Trip", tag: "linear-calendar/work", icon: "flask-conical", dateEnd: day("2026-03-08"),
			anniversary: true, remindOn: day("2026-04-05"), description: "Bring the tickets", openAfterCreate: false,
		}]]);
		expect(update).not.toHaveBeenCalled();
		expect(isOpen()).toBe(false);
	});

	it("takes back a category, an icon, an end and a yearly repeat", () => {
		const { create } = openBar();
		for (let i = 0; i < 2; i++) { openPicker("Category"); press("work"); }
		openPicker("Icon");
		type("Search icons", "plane");
		press("plane");
		openPicker("Icon");
		press("Use the category's icon");
		openPicker("Date");
		press("Ends: Same day");
		press("Sun 8 Mar");
		press("Clear end date");
		press("Repeat yearly");
		press("Repeat yearly");
		press("Create");
		expect(create.mock.calls[0][1]).toEqual({ title: "", anniversary: false, openAfterCreate: false });
	});

	it("offers every category once: on the calendar, in the settings, or on a note of any year", () => {
		openBar({
			items: [item("Trip", "2026-06-20", "2026-06-20", { tags: ["linear-calendar/travel"] }), item("Bare", "2026-06-20")],
			usedTags: ["linear-calendar/travel", "linear-calendar/school"],
		});
		openPicker("Category");
		expect(all("[role=dialog] [aria-pressed]").map(nameOf).sort()).toEqual(["school", "travel", "work"]);
	});

	it("reminds on a date of its own", () => {
		const { create } = openBar();
		openPicker("Remind me");
		press("On a date");
		expect(nameOf(chip("Remind me"))).toBe("Remind me"); // Unset: without a date nothing is saved.
		type("Remind on", "2026-07-09");
		press("Create");
		expect(create.mock.calls[0][1].remindOn).toBe(day("2026-07-09"));
	});

	it("does not take an end before the start", () => {
		const { create } = openBar();
		openPicker("Date");
		press("Thu 5 Mar");
		press("Ends: Same day");
		press("Wed 4 Mar");
		expect(isOpen()).toBe(true);
		press("Create");
		expect(create.mock.calls).toEqual([[day("2026-03-05"), expect.not.objectContaining({ dateEnd: expect.anything() })]]);
	});

	it("submits on Enter in the title, not in the description or the icon search", () => {
		const { create } = openBar();
		openPicker("Description");
		pressEnter("Description");
		openPicker("Icon");
		pressEnter("Search icons");
		expect(create).not.toHaveBeenCalled();
		expect(isOpen()).toBe(true);
		pressEnter("Title");
		expect(create).toHaveBeenCalledTimes(1);
		expect(isOpen()).toBe(false);
	});

	it("takes the keyboard at once, and gives its place to one picker at a time", () => {
		openBar();
		expect(document.activeElement).toBe(field("Title"));
		openPicker("Date");
		expect(document.activeElement).not.toBe(field("Title"));
		openPicker("Category");
		expect([isExpanded("Date"), isExpanded("Category")]).toEqual([false, true]);
		field("Title").focus();
		expect(isExpanded("Category")).toBe(false);
	});
});

describe("tapping outside the capture bar", () => {
	const plain: Note = { path: "Events/Trip.md", frontmatter: { title: "Trip", datestart: "2026-03-05" } };

	it("closes an open picker first, then a new event with nothing entered", () => {
		const { create } = openBar();
		openPicker("Date");
		tapOutside();
		expect([isOpen(), isExpanded("Date")]).toEqual([true, false]);
		tapOutside();
		expect(isOpen()).toBe(false);
		expect(create).not.toHaveBeenCalled();
	});

	it.each<[string, () => void]>([
		["a title", () => type("Title", "Trip")],
		["a description", () => { openPicker("Description"); type("Description", "Bring the tickets"); tapOutside(); }],
		["a category", () => { openPicker("Category"); press("work"); }],
		["another date", () => { openPicker("Date"); press("Thu 5 Mar"); tapOutside(); }],
	])("keeps a new event with only %s, which × drops unsaved", (_, enter) => {
		const { create } = openBar();
		enter();
		tapOutside();
		expect(isOpen()).toBe(true);
		press("Close");
		expect(isOpen()).toBe(false);
		expect(create).not.toHaveBeenCalled();
	});

	it("closes a new event whose only choice was taken back", () => {
		openBar();
		for (let i = 0; i < 2; i++) { openPicker("Category"); press("work"); }
		tapOutside();
		expect(isOpen()).toBe(false);
	});

	it("closes an unchanged edit, writing nothing", () => {
		const { update } = openBar({ note: plain });
		tapOutside();
		expect(isOpen()).toBe(false);
		expect(update).not.toHaveBeenCalled();
	});

	it("keeps a changed edit, also one that can't be saved yet", () => {
		const { update } = openBar({ note: plain });
		type("Title", "Long trip");
		tapOutside();
		expect(isOpen()).toBe(true);
		press("Close");
		openBar({ note: { ...plain, frontmatter: { ...plain.frontmatter, dateend: "2026-03-02" } } });
		type("Title", "Long trip");
		tapOutside();
		expect(isOpen()).toBe(true);
		expect(update).not.toHaveBeenCalled();
	});
});
