// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TFile, type App, type WorkspaceLeaf } from "obsidian";
import { Menu } from "../../test/obsidian-stub";
import { day } from "../../test/day";
import { fakeEventNotes } from "../../test/fakeEventNotes";
import type { DailyNotes } from "../DailyNotes";
import { SettingsChanges } from "../SettingsChanges";
import { settingsFromSaved } from "../savedSettings";
import type { CalendarItem } from "../types";
import { formatISODate, type CalendarDay } from "../utils/calendarDay";
import { CalendarRenderer, type CalendarDeps } from "./CalendarRenderer";
import { LinearCalendarView } from "./LinearCalendarView";
import { RollingStrip } from "./RollingStrip";

/**
 * The calendar as a user meets it: real renderers and layout over fake items, daily notes and
 * event notes. Pins what opens, writes or hides the wrong thing when it breaks, never class names,
 * colours or positions; the selectors below only find things.
 */

function item(title: string, start: string, end = start, extra: { kind?: "event" | "reminder"; tags?: string[]; filePath?: string } = {}): CalendarItem {
	return { kind: "event", title, filePath: `Events/${title}.md`, dateStart: day(start), dateEnd: day(end), ...extra };
}

/** A thing the calendar subscribes to, with its trigger. */
function changeSource() {
	const subscribers = new Set<() => void>();
	return {
		onChange: (cb: () => void) => {
			subscribers.add(cb);
			return () => { subscribers.delete(cb); };
		},
		fire: () => { for (const cb of [...subscribers]) cb(); },
	};
}

function setup(items: CalendarItem[], dailyNotes: Record<string, string> = {}) {
	const vault = { items, dailyNotes };
	const itemChanges = changeSource();
	const dailyChanges = changeSource();
	const settingsChanges = new SettingsChanges();
	const settings = settingsFromSaved({ newEventFolder: "Events" });
	const openLinkText = vi.fn(async (_path: string, _source: string, _newTab: boolean) => {});
	const eventNotes = fakeEventNotes();
	const dailyNoteAt = (at: CalendarDay) => {
		const path = vault.dailyNotes[formatISODate(at)];
		return path ? Object.assign(new TFile(), { path }) : undefined;
	};
	const deps: CalendarDeps = {
		app: { workspace: { openLinkText } } as unknown as App,
		source: { items: () => vault.items, onChange: itemChanges.onChange },
		dailyNotes: { get: dailyNoteAt, onChange: dailyChanges.onChange } as unknown as DailyNotes,
		eventNotes,
		getSettings: () => settings,
		settingsChanges,
	};
	return { vault, deps, settings, openLinkText, eventNotes, itemChanges, dailyChanges, settingsChanges };
}

let close: (() => void)[] = [];

/** Draws 2026 in a bare host. */
function draw(items: CalendarItem[], dailyNotes?: Record<string, string>) {
	const world = setup(items, dailyNotes);
	const calendar = new CalendarRenderer(world.deps, {
		container: document.body.createDiv(),
		categoriesEl: document.body.createDiv(),
		config: () => ({ range: { kind: "year", year: 2026, alignMode: "date" }, rowHeight: 0 }),
		hiddenCategories: new Set(),
	});
	calendar.render();
	close.push(() => calendar.cleanup());
	return { ...world, calendar };
}

/** Opens the full view, which adds the host's own day gestures. */
async function openView(items: CalendarItem[], dailyNotes?: Record<string, string>) {
	const world = setup(items, dailyNotes);
	const view = new LinearCalendarView({ app: world.deps.app } as unknown as WorkspaceLeaf, world.deps);
	document.body.append(view.contentEl);
	await view.onOpen();
	close.push(() => void view.onClose());
	return world;
}

const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
const the = (what: string, found: HTMLElement | undefined): HTMLElement => {
	if (!found) throw new Error(`not on the calendar: ${what}`);
	return found;
};
const barTitles = () => all(".calendar-bar").map((el) => el.textContent);
const bar = (title: string) => the(title, all(".calendar-bar").find((el) => el.textContent === title));
const dayCell = (iso: string) => {
	const [, month, date] = iso.split("-").map(Number);
	const cells = all(".lc-month-row")[month - 1]?.querySelectorAll<HTMLElement>(".lc-day-cell") ?? [];
	return the(iso, [...cells].find((el) => el.querySelector(".lc-day-num")?.textContent === String(date)));
};
const chip = (name: string) => the(name, all(".lc-category-chip").find((el) => el.querySelector(".lc-category-name")?.textContent === name));
const chipCount = (name: string) => chip(name).querySelector(".lc-category-count")?.textContent;

const mouse = (target: EventTarget, type: string, init: MouseEventInit = {}) =>
	target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...init }));

/** A press at x = 100 released `dx` px away, then the `click` a browser sends after it. */
function pressAndRelease(el: HTMLElement, dx: number): void {
	mouse(el, "mousedown", { clientX: 100 });
	if (dx !== 0) mouse(document, "mousemove", { clientX: 100 + dx });
	mouse(document, "mouseup", { clientX: 100 + dx });
	mouse(el, "click", { clientX: 100 + dx });
}

/** happy-dom lays nothing out, so a day's width comes from here: 31 columns, 10px each. */
function giveGridAWidth(): void {
	for (const grid of all(".lc-days-grid")) Object.defineProperty(grid, "clientWidth", { value: 310 });
}

beforeEach(() => {
	vi.useFakeTimers({ now: new Date("2026-06-15T12:00:00") }); // The clock, not a calendar day.
});

afterEach(() => {
	for (const fn of close) fn();
	close = [];
	document.body.empty();
	Menu.shown = null;
	vi.useRealTimers();
});

describe("clicking a bar", () => {
	it("opens its note", () => {
		const { openLinkText } = draw([item("Trip", "2026-03-10")]);
		mouse(bar("Trip"), "click");
		expect(openLinkText.mock.calls).toEqual([["Events/Trip.md", "", false]]);
	});

	it.each(["metaKey", "ctrlKey"])("opens it in a new tab with %s", (key) => {
		const { openLinkText } = draw([item("Trip", "2026-03-10")]);
		mouse(bar("Trip"), "click", { [key]: true });
		expect(openLinkText.mock.calls).toEqual([["Events/Trip.md", "", true]]);
	});
});

describe("clicking a reminder", () => {
	const reminder = item("Renew", "2026-04-01", "2026-04-01", { kind: "reminder" });

	it("promotes it once, however often it is clicked, and opens nothing", async () => {
		const { eventNotes, openLinkText } = draw([reminder]);
		mouse(bar("Renew"), "click");
		mouse(bar("Renew"), "click");
		await vi.advanceTimersByTimeAsync(0);
		// Promoted, but the repaint that removes the ghost has not come yet.
		mouse(bar("Renew"), "click");
		expect(eventNotes.promoteReminder.mock.calls).toEqual([["Events/Renew.md"]]);
		expect(openLinkText).not.toHaveBeenCalled();
	});

	it("can be clicked again after a failed promotion", async () => {
		const { eventNotes } = draw([reminder]);
		eventNotes.promoteReminder.mockResolvedValueOnce(false);
		mouse(bar("Renew"), "click");
		await vi.advanceTimersByTimeAsync(0);
		mouse(bar("Renew"), "click");
		expect(eventNotes.promoteReminder).toHaveBeenCalledTimes(2);
	});
});

describe("dragging a bar", () => {
	it("writes the new dates once and does not open the note", async () => {
		const { eventNotes, openLinkText } = draw([item("Trip", "2026-03-10", "2026-03-12")]);
		giveGridAWidth();
		pressAndRelease(bar("Trip"), 20);
		mouse(document, "mouseup", { clientX: 200 });
		// Lets a second write, queued behind the first, show itself.
		await vi.advanceTimersByTimeAsync(0);
		expect(eventNotes.move.mock.calls).toEqual([
			["Events/Trip.md", day("2026-03-10"), day("2026-03-12"), day("2026-03-14")],
		]);
		expect(openLinkText).not.toHaveBeenCalled();
	});

	it("only opens the note when the press never moved", () => {
		const { eventNotes, openLinkText } = draw([item("Trip", "2026-03-10", "2026-03-12")]);
		giveGridAWidth();
		pressAndRelease(bar("Trip"), 0);
		expect(eventNotes.move).not.toHaveBeenCalled();
		expect(openLinkText.mock.calls).toEqual([["Events/Trip.md", "", false]]);
	});
});

describe("clicking a day", () => {
	/** Past the wait that tells a click from a double-click. */
	const settle = () => vi.advanceTimersByTime(1000);

	it("opens its daily note", async () => {
		const { openLinkText, eventNotes } = await openView([], { "2026-03-01": "Daily/2026-03-01.md" });
		mouse(dayCell("2026-03-01"), "click");
		settle();
		expect(openLinkText.mock.calls).toEqual([["Daily/2026-03-01.md", "", false]]);
		expect(eventNotes.create).not.toHaveBeenCalled();
	});

	it.each([
		["with a daily note", { "2026-03-01": "Daily/2026-03-01.md" }],
		["without one", {}],
	])("twice creates a note there and opens no daily note, on a day %s", async (_day, dailyNotes) => {
		const { openLinkText, eventNotes } = await openView([], dailyNotes);
		const cell = dayCell("2026-03-01");
		mouse(cell, "click");
		mouse(cell, "click");
		mouse(cell, "dblclick");
		settle();
		expect(eventNotes.create.mock.calls).toEqual([[day("2026-03-01"), { openAfterCreate: true }]]);
		expect(openLinkText).not.toHaveBeenCalled();
	});
});

describe("clicking a category chip", () => {
	it("hides its bars and keeps its count and the day cells; a second click shows them again", () => {
		draw([
			item("Standup", "2026-03-02", "2026-03-02", { tags: ["linear-calendar/work"] }),
			item("Review", "2026-03-04", "2026-03-04", { tags: ["linear-calendar/work"] }),
			item("Trip", "2026-03-10", "2026-03-12", { tags: ["linear-calendar/travel"] }),
		]);
		const cell = dayCell("2026-03-02");

		mouse(chip("work"), "click");
		expect(barTitles()).toEqual(["Trip"]);
		expect(chipCount("work")).toBe("2");
		expect(dayCell("2026-03-02")).toBe(cell);

		mouse(chip("work"), "click");
		expect(barTitles()).toEqual(["Standup", "Review", "Trip"]);
	});
});

describe("repainting", () => {
	it("redraws only the bars when items change", () => {
		const { vault, itemChanges } = draw([item("Trip", "2026-03-10")]);
		const cell = dayCell("2026-03-10");
		vault.items = [item("Moved", "2026-03-20")];
		itemChanges.fire();
		expect(barTitles()).toEqual(["Moved"]);
		expect(dayCell("2026-03-10")).toBe(cell);
	});

	it("redraws everything when settings are saved", () => {
		const { vault, settings, settingsChanges } = draw([item("Trip", "2026-03-10")]);
		vault.items = [item("Moved", "2026-03-20")];
		settings.japaneseWeekdayLabels = true;
		settingsChanges.notify();
		expect(barTitles()).toEqual(["Moved"]);
		// 1 March 2026 is a Sunday.
		expect(dayCell("2026-03-01").textContent).toContain("日");
	});

	it("redraws nothing after cleanup", () => {
		const { calendar, vault, itemChanges, dailyChanges, settingsChanges } = draw([item("Trip", "2026-03-10")]);
		const cell = dayCell("2026-03-10");
		calendar.cleanup();
		vault.items = [item("Moved", "2026-03-20")];
		itemChanges.fire();
		dailyChanges.fire();
		settingsChanges.notify();
		expect(barTitles()).toEqual(["Trip"]);
		expect(dayCell("2026-03-10")).toBe(cell);
	});
});

describe("a rolling strip", () => {
	/** Mounts one and lists each range it reports, as local dates and times. */
	function mount() {
		const reported: string[] = [];
		const local = (d: Date) => `${d.toDateString()} ${d.toTimeString().slice(0, 5)}`;
		const strip = new RollingStrip(setup([]).deps, document.body.createDiv(), document.body.createDiv(), (start, end) => {
			reported.push(`${local(start)} - ${local(end)}`);
		});
		close.push(() => strip.destroy());
		return { strip, reported };
	}

	it("reports its first and last day to its host as local-midnight Dates", () => {
		const { strip, reported } = mount();
		strip.next();
		expect(reported).toEqual([
			"Mon Jun 15 2026 00:00 - Tue Jul 14 2026 00:00",
			"Wed Jul 15 2026 00:00 - Thu Aug 13 2026 00:00",
		]);
	});

	it("moves on by a day once midnight passes, and not before", () => {
		const { reported } = mount();
		vi.setSystemTime(new Date("2026-06-15T23:58:00"));
		vi.advanceTimersByTime(60_000);
		expect(reported).toHaveLength(1);
		vi.advanceTimersByTime(60_000);
		expect(reported.slice(1)).toEqual(["Tue Jun 16 2026 00:00 - Wed Jul 15 2026 00:00"]);
	});
});

describe("a bar's menu", () => {
	it.each([
		["Events/Trip.md", true],
		["Events/Old/Trip.md", false],
		["Journal/Trip.md", false],
	])("for %s offers Edit event: %s", (filePath, offered) => {
		draw([item("Trip", "2026-03-10", "2026-03-10", { filePath })]);
		mouse(bar("Trip"), "contextmenu");
		const titles = Menu.shown?.items.map((i) => i.title);
		expect(titles).toContain("Open note");
		expect(titles?.includes("Edit event")).toBe(offered);
	});
});
