// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { TFile, type App } from "obsidian";
import { day } from "../test/day";
import { fakeEventNotes } from "../test/fakeEventNotes";
import { CreateEventModal } from "./CreateEventModal";
import { settingsFromSaved } from "./savedSettings";

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

function openForm(note?: { path: string; frontmatter: Record<string, unknown> }, takenPath?: string) {
	const file = note && Object.assign(new TFile(), { path: note.path });
	const taken = Object.assign(new TFile(), { path: takenPath });
	const app = {
		vault: { getAbstractFileByPath: (path: string) => [file, taken].find((f) => f?.path === path) ?? null },
		metadataCache: { getFileCache: () => ({ frontmatter: note?.frontmatter }) },
	} as unknown as App;
	const eventNotes = fakeEventNotes();
	const settings = settingsFromSaved({ colorMap: { "linear-calendar/work": "blue" } });
	settings.defaultMapping.titleProp = "title";
	settings.defaultMapping.descriptionProp = "description";
	new CreateEventModal(app, eventNotes, settings, day("2026-03-01"), note?.path).open();
	return eventNotes;
}

const isOpen = () => document.body.querySelector(".setting-item") !== null;

function field(label: string): Field {
	const row = [...document.querySelectorAll(".setting-item")].find((el) => el.querySelector(".setting-item-name")?.textContent === label);
	const found = row?.querySelector<Field>("input, textarea, select");
	if (!found) throw new Error(`no field labelled "${label}"`);
	return found;
}

/** The reminder's own controls have no label; an option names a dropdown. */
function dropdownOffering(option: string): HTMLSelectElement {
	const found = [...document.querySelectorAll("select")].find((el) => [...el.options].some((o) => o.text === option));
	if (!found) throw new Error(`no dropdown offers "${option}"`);
	return found;
}

function fill(el: Field, value: string): void {
	el.value = value;
	el.dispatchEvent(new Event("input", { bubbles: true }));
	el.dispatchEvent(new Event("change", { bubbles: true }));
}

function press(button: string): void {
	const found = [...document.querySelectorAll("button")].find((el) => el.textContent === button);
	if (!found) throw new Error(`no button "${button}"`);
	found.click();
}

const pressEnter = (el: Field) => el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));

afterEach(() => { document.body.empty(); });

describe("editing a note", () => {
	const note = (tag: string) => ({
		path: "Events/2026-03-05 Trip.md",
		frontmatter: {
			title: "Trip",
			tags: [tag],
			icon: "plane",
			datestart: "2026-03-05",
			dateend: "2026-03-08",
			anniversary: true,
			remindon: "2026-09-05",
			description: "Bring the tickets",
		},
	});
	const fields = (tag: string) => ({
		title: "Trip",
		tag,
		icon: "plane",
		dateEnd: day("2026-03-08"),
		anniversary: true,
		remindOn: day("2026-09-05"),
		description: "Bring the tickets",
	});

	it("saved unchanged writes back the same fields, also for a tag the dropdown does not list", () => {
		const { update, create } = openForm(note("linear-calendar/unlisted"));
		press("Save");
		expect(update).toHaveBeenCalledTimes(1);
		expect(update).toHaveBeenCalledWith("Events/2026-03-05 Trip.md", day("2026-03-05"), expect.objectContaining(fields("linear-calendar/unlisted")));
		expect(create).not.toHaveBeenCalled();
	});

	it("saved unchanged gives a note with only a title and a date no other field", () => {
		const { update } = openForm({ path: "Events/Trip.md", frontmatter: { title: "Trip", datestart: "2026-03-05" } });
		press("Save");
		// toEqual reads an undefined field as absent, as `update` does.
		expect(update.mock.calls).toEqual([
			["Events/Trip.md", day("2026-03-05"), { title: "Trip", anniversary: false, openAfterCreate: false }],
		]);
	});

	/** The messages on screen about values the form can't show: a hidden one counts as absent. */
	const messages = () => [...document.querySelectorAll("p")]
		.filter((el) => !el.classList.contains("lc-hidden"))
		.map((el) => el.textContent)
		.filter((text) => text.startsWith("The note's"));

	it.each([["Title", "title"], ["Icon", "icon"], ["Description", "description"]] as const)("says a %s that isn't text is kept while its field is blank", (label, prop) => {
		const { update } = openForm({ path: "Events/Trip.md", frontmatter: { title: "Trip", datestart: "2026-03-05", [prop]: ["a", "b"] } });
		expect(messages()).toEqual([expect.stringContaining(`${prop} (["a","b"])`)]);
		fill(field(label), "typed");
		expect(messages()).toEqual([]);
		fill(field(label), "");
		expect(messages()).toHaveLength(1);
		press("Save");
		expect(update.mock.calls[0][2][prop] || undefined).toBeUndefined();
	});

	it("says an anniversary it can't read is kept, until the switch is moved", () => {
		const unreadable = { path: "Events/Trip.md", frontmatter: { title: "Trip", datestart: "2026-03-05", anniversary: "monthly" } };
		const untouched = openForm(unreadable);
		expect(messages()).toEqual([expect.stringContaining('anniversary value "monthly"')]);
		press("Save");
		expect(untouched.update.mock.calls[0][2].anniversary).toBeUndefined();

		const moved = openForm(unreadable);
		field("Anniversary").click();
		expect(messages()).toEqual([]);
		press("Save");
		expect(moved.update.mock.calls[0][2].anniversary).toBe(true);
	});

	describe("with an end and a reminder date the plugin can't read", () => {
		const unreadable = () => ({
			path: "Events/Trip.md",
			frontmatter: { title: "Trip", datestart: "2026-03-05", dateend: "March 8, 2026", remindon: "next spring" },
		});

		it("says both are kept, and saves a new title without touching either", () => {
			const { update } = openForm(unreadable());
			expect(messages()).toEqual([expect.stringContaining('end date "March 8, 2026"'), expect.stringContaining('reminder date "next spring"')]);
			fill(field("Title"), "Holiday");
			press("Save");
			// An absent field leaves an unreadable date alone; null would clear the reminder.
			expect(update.mock.calls).toEqual([
				["Events/Trip.md", day("2026-03-05"), { title: "Holiday", anniversary: false, openAfterCreate: false }],
			]);
		});

		it("drops the end's message while the field holds a date", () => {
			openForm(unreadable());
			fill(field("Date end"), "2026-03-08");
			expect(messages()).toEqual([expect.stringContaining("reminder date")]);
			fill(field("Date end"), "");
			expect(messages()).toHaveLength(2);
		});

		const reminderMessage = () => messages().find((text) => text.includes("reminder date"));

		it("follows the reminder's own controls", () => {
			openForm(unreadable());
			const [, , exactDate] = document.querySelectorAll<HTMLInputElement>("input[type=date]");
			fill(exactDate, "2026-04-01");
			expect(reminderMessage()).toBeUndefined();
			fill(dropdownOffering("In…"), "relative");
			expect(reminderMessage()).toContain("is kept");
			fill(document.querySelector<HTMLInputElement>("input[type=number]")!, "2");
			expect(reminderMessage()).toBeUndefined();
		});

		it("warns when the reminder is switched off, and removes it on save", () => {
			const { update } = openForm(unreadable());
			field("Remind me").click();
			expect(reminderMessage()).toContain("will be removed");
			press("Save");
			expect(update.mock.calls[0][2].remindOn).toBeNull();
		});

		it("keeps the reminder when it is switched off and on again", () => {
			const { update } = openForm(unreadable());
			field("Remind me").click();
			field("Remind me").click();
			expect(reminderMessage()).toContain("is kept");
			press("Save");
			expect(update.mock.calls[0][2].remindOn).toBeUndefined();
		});
	});

	it("writes back the same fields after every field is retyped as it is shown", () => {
		const { update } = openForm(note("linear-calendar/work"));
		// Catches a field that shows one value and stores another, which an untouched form hides.
		for (const el of document.querySelectorAll<Field>("input, textarea, select")) fill(el, el.value);
		press("Save");
		expect(update.mock.calls).toEqual([
			["Events/2026-03-05 Trip.md", day("2026-03-05"), expect.objectContaining(fields("linear-calendar/work"))],
		]);
	});
});

describe("creating a note", () => {
	it("previews the name the note will get when the plain one is taken", () => {
		openForm(undefined, "2026-03-01 Talk.md");
		const preview = () => document.querySelector(".lc-create-event-filename")?.textContent;
		fill(field("Title"), "Talk");
		expect(preview()).toBe("Will be created as: 2026-03-01 Talk 1.md");
		fill(field("Date"), "2026-03-02");
		expect(preview()).toBe("Will be created as: 2026-03-02 Talk.md");
	});

	it("passes on what was typed, does not open the note, and closes", () => {
		const { create, update } = openForm();
		fill(field("Title"), "Trip");
		fill(field("Tags"), "linear-calendar/work");
		fill(field("Icon"), "plane");
		fill(field("Date"), "2026-03-05");
		fill(field("Date end"), "2026-03-08");
		field("Anniversary").click();
		field("Remind me").click();
		fill(document.querySelector<HTMLInputElement>("input[type=number]")!, "2");
		fill(dropdownOffering("Weeks"), "weeks");
		fill(field("Description"), "Bring the tickets");
		press("Create");
		expect(create.mock.calls).toEqual([[day("2026-03-05"), {
			title: "Trip",
			tag: "linear-calendar/work",
			icon: "plane",
			dateEnd: day("2026-03-08"),
			anniversary: true,
			remindOn: day("2026-03-19"),
			description: "Bring the tickets",
			openAfterCreate: false,
		}]]);
		expect(update).not.toHaveBeenCalled();
		expect(isOpen()).toBe(false);
	});

	it("takes a reminder shortcut over the exact date, and shows it in the reminder's controls", () => {
		const { create } = openForm();
		fill(field("Date"), "2026-03-05");
		field("Remind me").click();
		fill(dropdownOffering("In…"), "exact");
		press("6 months later");
		expect(document.querySelector<HTMLInputElement>("input[type=number]")!.value).toBe("6");
		expect([dropdownOffering("In…").value, dropdownOffering("Weeks").value]).toEqual(["relative", "months"]);
		press("Create");
		expect(create.mock.calls[0][1].remindOn).toBe(day("2026-09-05"));
	});

	it("keeps the form open and writes nothing while the end date is before the start", () => {
		const { create } = openForm();
		fill(field("Title"), "Trip");
		fill(field("Date"), "2026-03-05");
		fill(field("Date end"), "2026-03-04");
		press("Create");
		expect(create).not.toHaveBeenCalled();
		expect(isOpen()).toBe(true);
		expect(field("Title").value).toBe("Trip");
	});

	it("submits on Enter in a text input, not in the description", () => {
		const { create } = openForm();
		pressEnter(field("Description"));
		expect(create).not.toHaveBeenCalled();
		expect(isOpen()).toBe(true);
		pressEnter(field("Title"));
		expect(create).toHaveBeenCalledTimes(1);
		expect(isOpen()).toBe(false);
	});
});
