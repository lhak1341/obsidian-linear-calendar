// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceLeaf } from "obsidian";
import { Menu, Platform } from "../../test/obsidian-stub";
import { all, item, mouse, setup, the } from "../../test/calendarWorld";
import { day } from "../../test/day";
import type { CalendarItem } from "../types";
import { LinearCalendarView } from "./LinearCalendarView";
import { PhoneCalendarView } from "./PhoneCalendarView";

/** The calendar by touch: the phone's day list, and the desktop layout as a tablet gets it. */

let close: (() => void)[] = [];

async function openPhone(items: CalendarItem[], dailyNotes?: Record<string, string>, hiddenCategories: string[] = []) {
	Object.assign(Platform, { isMobile: true, isPhone: true });
	const world = setup(items, dailyNotes);
	const view = new PhoneCalendarView({ app: world.deps.app } as unknown as WorkspaceLeaf, world.deps);
	document.body.append(view.contentEl);
	await view.onOpen();
	await view.setState({ year: 2024, rowHeight: 40, hiddenCategories }, {});
	close.push(() => void view.onClose());
	return { ...world, view };
}

async function openTablet(items: CalendarItem[], dailyNotes?: Record<string, string>) {
	Object.assign(Platform, { isMobile: true, isTablet: true });
	const world = setup(items, dailyNotes);
	const view = new LinearCalendarView({ app: world.deps.app } as unknown as WorkspaceLeaf, world.deps);
	document.body.append(view.contentEl);
	await view.onOpen();
	close.push(() => void view.onClose());
	return world;
}

const button = (label: string) => all("button").find((el) => el.textContent === label || el.getAttribute("aria-label") === label);
const press = (label: string) => mouse(the(label, button(label)), "click");
const line = (iso: string) => the(iso, all("[data-day]").find((el) => el.dataset.day === iso));
/** The titles on a day's line, in order. */
const titlesOn = (iso: string) => [...line(iso).querySelectorAll(".lc-item-title")].map((el) => el.textContent);
const onLine = (iso: string, title: string) =>
	the(title, [...line(iso).querySelectorAll<HTMLElement>("button")].find((el) => el.querySelector(".lc-item-title")?.textContent === title));
const panel = () => all(".lc-panel")[0];
const panelTitles = () => [...the("a panel", panel()).querySelectorAll(".lc-item-title")].map((el) => el.textContent);
const startDate = () => all("input[type=date]")[0] as HTMLInputElement | undefined;

beforeEach(() => {
	vi.useFakeTimers({ now: new Date("2026-06-15T12:00:00") }); // The clock, not a calendar day.
});

afterEach(() => {
	for (const fn of close) fn();
	close = [];
	document.body.empty();
	Object.assign(Platform, { isMobile: false, isPhone: false, isTablet: false });
	Menu.shown = null;
	vi.useRealTimers();
});

const work = { tags: ["linear-calendar/work"] };
const travel = { tags: ["linear-calendar/travel"] };

describe("the day list", () => {
	it("has a line for every day from the first of last month to the end of next year", async () => {
		await openPhone([]);
		const days = all("[data-day]").map((el) => el.dataset.day);
		expect([days[0], days[days.length - 1]]).toEqual(["2026-05-01", "2027-12-31"]);
		expect(days).toHaveLength(610);
	});

	it("names a long event at its start, on today and at each month start", async () => {
		await openPhone([item("Course", "2026-06-10", "2026-08-03")]);
		const named = all("[data-day]").map((el) => el.dataset.day!).filter((iso) => titlesOn(iso).length > 0);
		expect(named).toEqual(["2026-06-10", "2026-06-15", "2026-07-01", "2026-08-01"]);
	});

	it("moves today on once midnight passes", async () => {
		await openPhone([item("Course", "2026-06-10", "2026-06-20")]);
		vi.setSystemTime(new Date("2026-06-16T00:00:30"));
		vi.advanceTimersByTime(60_000);
		expect(titlesOn("2026-06-15")).toEqual([]);
		expect(titlesOn("2026-06-16")).toEqual(["Course"]);
	});

	it("follows item changes, and stops when closed", async () => {
		const { vault, itemChanges, view } = await openPhone([]);
		vault.items = [item("Trip", "2026-06-20")];
		itemChanges.fire();
		expect(titlesOn("2026-06-20")).toEqual(["Trip"]);
		await view.onClose();
		vault.items = [];
		itemChanges.fire();
		expect(titlesOn("2026-06-20")).toEqual(["Trip"]);
	});

	it("keeps the year and row height saved for the desktop layout", async () => {
		const { view } = await openPhone([], {}, ["linear-calendar/work"]);
		expect(view.getState()).toEqual({ year: 2024, rowHeight: 40, hiddenCategories: ["linear-calendar/work"] });
	});
});

describe("the line at the top", () => {
	const LABEL = 30;

	/** happy-dom lays nothing out, so heights come from here: a line grows with the items it names. */
	function giveListALayout() {
		const heightOf = (el: HTMLElement) => el.matches(".lc-list-month-label") ? LABEL : 10 + 30 * Math.max(1, el.querySelectorAll(".lc-item-title").length);
		vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(600);
		vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(LABEL);
		vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
			if (!this.dataset.day) return { top: 0, bottom: 600 } as DOMRect;
			let top = -all(".lc-list")[0].scrollTop;
			for (const el of all(".lc-list-month-label, [data-day]")) {
				if (el === this) break;
				top += heightOf(el);
			}
			return { top, bottom: top + heightOf(this) } as DOMRect;
		});
	}
	/** The first day showing below the month label. */
	const topDay = () => all("[data-day]").find((el) => el.getBoundingClientRect().bottom > LABEL)?.dataset.day;

	beforeEach(giveListALayout);
	afterEach(() => { vi.restoreAllMocks(); });

	it("is today on opening, also when the saved filter hides yesterday's items", async () => {
		const yesterday = Array.from({ length: 4 }, (_, i) => item(`Event ${i}`, "2026-06-14", "2026-06-14", work));
		await openPhone(yesterday, {}, ["linear-calendar/work"]);
		expect(topDay()).toBe("2026-06-15");
	});

	it("stays put when items above it change", async () => {
		const { vault, itemChanges } = await openPhone([]);
		all(".lc-list")[0].scrollTop += 40 * 5;
		vault.items = [item("A", "2026-06-01"), item("B", "2026-06-01"), item("C", "2026-06-19"), item("D", "2026-06-19")];
		itemChanges.fire();
		expect(topDay()).toBe("2026-06-20");
	});

	it("follows today past midnight, but only from today", async () => {
		await openPhone([]);
		vi.setSystemTime(new Date("2026-06-16T00:00:30"));
		vi.advanceTimersByTime(60_000);
		expect(topDay()).toBe("2026-06-16");
		all(".lc-list")[0].scrollTop += 40 * 5;
		vi.setSystemTime(new Date("2026-06-17T00:00:30"));
		vi.advanceTimersByTime(60_000);
		expect(topDay()).toBe("2026-06-21");
	});
});

describe("tapping an item", () => {
	it("opens its details and not its note, nor the day behind it; Open note opens the note", async () => {
		const { openLinkText } = await openPhone([item("Trip", "2026-06-20")]);
		mouse(onLine("2026-06-20", "Trip"), "click");
		expect(openLinkText).not.toHaveBeenCalled();
		expect(all(".lc-panel")).toHaveLength(1);
		press("Open note");
		expect(openLinkText.mock.calls).toEqual([["Events/Trip.md", "", false]]);
		expect(panel()).toBeUndefined();
	});

	it.each([["Events/Trip.md", true], ["Journal/Trip.md", false]])("offers Edit for %s: %s", async (filePath, offered) => {
		await openPhone([item("Trip", "2026-06-20", "2026-06-20", { filePath })]);
		mouse(onLine("2026-06-20", "Trip"), "click");
		expect(button("Open note")).toBeDefined();
		expect(button("Edit") !== undefined).toBe(offered);
	});

	it("creates nothing from a reminder until asked to", async () => {
		const { eventNotes, openLinkText } = await openPhone([item("Renew", "2026-06-20", "2026-06-20", { kind: "reminder" })]);
		mouse(onLine("2026-06-20", "Renew"), "click");
		expect(eventNotes.promoteReminder).not.toHaveBeenCalled();
		expect(button("Open source note")).toBeDefined();
		press("Create note from reminder");
		expect(eventNotes.promoteReminder.mock.calls).toEqual([["Events/Renew.md"]]);
		expect(openLinkText).not.toHaveBeenCalled();
	});
});

describe("tapping a day", () => {
	/** More than the lane cap, all over the same days. */
	const crowd = Array.from({ length: 12 }, (_, i) => item(`Event ${i}`, "2026-06-18", "2026-06-22", work));

	it("lists every item that passes the filter, past the lane cap too", async () => {
		await openPhone([...crowd, item("Trip", "2026-06-20", "2026-06-20", travel), item("Later", "2026-06-23", "2026-06-23", work)], {}, ["linear-calendar/travel"]);
		mouse(line("2026-06-20"), "click");
		expect(panelTitles()).toEqual(crowd.map((i) => i.title));
	});

	it("goes on to an item's details", async () => {
		const { openLinkText } = await openPhone([item("Trip", "2026-06-20")]);
		mouse(line("2026-06-20"), "click");
		mouse(the("Trip", all(".lc-panel button").find((el) => el.textContent?.includes("Trip"))), "click");
		expect(all(".lc-panel")).toHaveLength(1);
		expect(button("Open note")).toBeDefined();
		expect(openLinkText).not.toHaveBeenCalled();
	});

	it("creates an event on the tapped day", async () => {
		const { eventNotes } = await openPhone([]);
		mouse(line("2026-07-09"), "click");
		mouse(the("Create event", all(".lc-panel button").find((el) => el.textContent === "Create event")), "click");
		expect(startDate()?.value).toBe("2026-07-09");
		expect(eventNotes.create).not.toHaveBeenCalled();
	});

	it("opens the day's daily note, or creates and opens one", async () => {
		const { openLinkText, createDailyNote } = await openPhone([], { "2026-06-20": "Daily/there.md" });
		mouse(line("2026-06-20"), "click");
		press("Open daily note");
		expect(openLinkText.mock.calls).toEqual([["Daily/there.md", "", false]]);
		expect(createDailyNote).not.toHaveBeenCalled();

		mouse(line("2026-06-21"), "click");
		press("Create daily note");
		await vi.advanceTimersByTimeAsync(0);
		expect(createDailyNote.mock.calls).toEqual([[day("2026-06-21")]]);
		expect(openLinkText.mock.lastCall).toEqual(["Daily/2026-06-21.md", "", false]);
	});
});

describe("the phone's top row", () => {
	it("creates an event on today", async () => {
		await openPhone([]);
		press("Create event");
		expect(startDate()?.value).toBe("2026-06-15");
	});

	it("hides a category from its filter list and shows it again, saying so while one is hidden", async () => {
		await openPhone([item("Standup", "2026-06-20", "2026-06-20", work), item("Trip", "2026-06-20", "2026-06-20", travel)]);
		const workRow = () => the("work", all(".lc-panel button").find((el) => el.textContent?.includes("work")));
		press("Filter categories");
		expect(workRow().textContent).toContain("1");
		mouse(workRow(), "click");
		expect(titlesOn("2026-06-20")).toEqual(["Trip"]);
		expect(button("Filter categories, some hidden")).toBeDefined();
		mouse(workRow(), "click");
		expect(titlesOn("2026-06-20")).toEqual(["Standup", "Trip"]);
		expect(button("Filter categories")).toBeDefined();
	});
});

describe("a tablet's year", () => {
	const bar = (title: string) => the(title, all(".calendar-bar").find((el) => el.textContent === title));
	const cell = (month: number, date: number) =>
		the(String(date), [...all(".lc-month-row")[month - 1].querySelectorAll<HTMLElement>(".lc-day-cell")][date - 1]);

	it("opens an item's details on a tap, with no menu on a long press", async () => {
		const { openLinkText, eventNotes } = await openTablet([item("Renew", "2026-03-10", "2026-03-10", { kind: "reminder" })]);
		mouse(bar("Renew"), "contextmenu");
		expect(Menu.shown).toBeNull();
		mouse(bar("Renew"), "click");
		expect(button("Create note from reminder")).toBeDefined();
		expect(eventNotes.promoteReminder).not.toHaveBeenCalled();
		expect(openLinkText).not.toHaveBeenCalled();
	});

	it("moves nothing when a bar is dragged", async () => {
		const { eventNotes } = await openTablet([item("Trip", "2026-03-10", "2026-03-12")]);
		for (const grid of all(".lc-days-grid")) Object.defineProperty(grid, "clientWidth", { value: 310 });
		mouse(bar("Trip"), "mousedown", { clientX: 100 });
		mouse(document, "mousemove", { clientX: 120 });
		mouse(document, "mouseup", { clientX: 120 });
		await vi.advanceTimersByTimeAsync(0);
		expect(eventNotes.move).not.toHaveBeenCalled();
	});

	it("opens the day panel on a tap, creating and opening nothing", async () => {
		const { openLinkText, eventNotes } = await openTablet([item("Trip", "2026-03-10")], { "2026-03-10": "Daily/2026-03-10.md" });
		mouse(cell(3, 10), "contextmenu");
		expect(Menu.shown).toBeNull();
		mouse(cell(3, 10), "click");
		mouse(cell(3, 10), "dblclick");
		vi.advanceTimersByTime(1000);
		expect(panelTitles()).toEqual(["Trip"]);
		expect(openLinkText).not.toHaveBeenCalled();
		expect(eventNotes.create).not.toHaveBeenCalled();
	});
});
