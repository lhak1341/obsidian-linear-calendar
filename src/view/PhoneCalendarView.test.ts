// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceLeaf } from "obsidian";
import { Menu, Platform } from "../../test/obsidian-stub";
import { all, item, mouse, setup, the } from "../../test/calendarWorld";
import { day } from "../../test/day";
import type { CalendarItem } from "../types";
import { LinearCalendarView } from "./LinearCalendarView";
import { PhoneCalendarView } from "./PhoneCalendarView";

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

const openTablet = (items: CalendarItem[], dailyNotes?: Record<string, string>) => {
	Object.assign(Platform, { isMobile: true, isTablet: true });
	return openYear(items, dailyNotes);
};

async function openYear(items: CalendarItem[], dailyNotes?: Record<string, string>) {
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
const titlesOn = (iso: string) => [...line(iso).querySelectorAll(".lc-item-title")].map((el) => el.textContent);
const onLine = (iso: string, title: string) =>
	the(title, [...line(iso).querySelectorAll<HTMLElement>("button")].find((el) => el.querySelector(".lc-item-title")?.textContent === title));
const panel = () => all(".lc-panel")[0];
const panelTitles = () => [...the("a panel", panel()).querySelectorAll(".lc-item-title")].map((el) => el.textContent);
/** The capture bar's date chip. */
const startDate = () => all("[role=dialog] [aria-expanded]")[0]?.getAttribute("aria-label");

beforeEach(() => {
	vi.useFakeTimers({ now: new Date("2026-06-15T12:00:00") }); // The clock, not a calendar day.
});

afterEach(async () => {
	for (const fn of close) fn();
	close = [];
	document.body.empty();
	Object.assign(Platform, { isMobile: false, isPhone: false, isTablet: false });
	Menu.shown = null;
	vi.useRealTimers();
	// Without a real turn of the event loop the closed lists are never freed, and the file runs out of memory.
	await new Promise((resolve) => setTimeout(resolve));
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
			if (this.matches(".lc-year-row")) return { top: all(".lc-year-row").indexOf(this) * 50 } as DOMRect;
			if (this.matches(".lc-year-days")) return { left: 30, width: 310 } as DOMRect;
			if (!this.dataset.day) return { top: 0, bottom: 600, height: 600 } as DOMRect;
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

	/** The run's first and last day, and how many lines it has. */
	const run = () => {
		const days = all("[data-day]").map((el) => el.dataset.day);
		return [days[0], days[days.length - 1], days.length];
	};
	const NORMAL_RUN = ["2026-05-01", "2027-12-31", 610];
	/** By the month's name pinned over the top line. */
	const openYear = () => mouse(the("the pinned month", line(topDay()!).closest(".lc-list-month")!.querySelector<HTMLElement>(".lc-list-month-label")!), "click");
	/** A touch on the full-screen year, 50px a month and 10px a day; a day below 1 is on the month's name. */
	const touchYear = (type: string, month: number, date: number) =>
		the("the year", all(".lc-year-rows")[0]).dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: 25 + date * 10, clientY: month * 50 - 25, pointerId: 1 }));
	const tapYear = (month: number, date: number) => { touchYear("pointerdown", month, date); touchYear("pointerup", month, date); };
	const readDay = () => the("the day read", all(".lc-year-day")[0]).textContent;
	const strip = () => the("the edge strip", all(".lc-strip")[0]);
	const stripMonths = () => [...strip().querySelectorAll(".lc-strip-month")].map((el) => el.textContent).join(" ");
	const AHEAD = "6 7 8 9 10 11 12 1 2 3 4 5";
	const WHOLE_YEAR = "1 2 3 4 5 6 7 8 9 10 11 12";
	/** A touch `part` of the way down the strip. */
	const touch = (type: string, part: number) => strip().dispatchEvent(new PointerEvent(type, { bubbles: true, clientY: 600 * part, pointerId: 1 }));
	const scrollTo = (iso: string) => {
		const list = all(".lc-list")[0];
		list.scrollTop += line(iso).getBoundingClientRect().top - LABEL;
		list.dispatchEvent(new Event("scroll"));
	};

	it("is the day picked in the full-screen year, in the same run when the run has it", async () => {
		await openPhone([]);
		openYear();
		tapYear(9, 12);
		expect(topDay()).toBe("2026-06-15"); // Reading a day goes nowhere.
		press("Go to day");
		expect(panel()).toBeUndefined();
		expect(topDay()).toBe("2026-09-12");
		expect(run()).toEqual(NORMAL_RUN);
	});

	it("is a day picked outside the run, in a list of that whole calendar year, until Today", async () => {
		await openPhone([]);
		openYear();
		press("Previous year");
		tapYear(3, 9);
		press("Go to day");
		expect(topDay()).toBe("2025-03-09");
		expect(run()).toEqual(["2025-01-01", "2025-12-31", 365]);

		openYear();
		tapYear(12, 4);
		press("Go to day");
		expect(topDay()).toBe("2025-12-04");
		press("Today");
		expect(topDay()).toBe("2026-06-15");
		expect(run()).toEqual(NORMAL_RUN);
	});

	it("stays in another year's list past midnight", async () => {
		await openPhone([]);
		openYear();
		press("Previous year");
		tapYear(3, 1);
		press("Go to day");
		vi.setSystemTime(new Date("2026-06-16T00:00:30"));
		vi.advanceTimersByTime(60_000);
		expect(topDay()).toBe("2025-03-01");
	});

	it("stays in another year's list when midnight passes in a hidden tab", async () => {
		await openPhone([]);
		openYear();
		press("Previous year");
		tapYear(3, 1);
		press("Go to day");
		vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(0);
		vi.setSystemTime(new Date("2026-06-16T00:00:30"));
		vi.advanceTimersByTime(60_000);
		expect(run()).toEqual(["2025-01-01", "2025-12-31", 365]);
	});

	it("starts the edge strip's box, which covers the days in view", async () => {
		await openPhone([]);
		/** The box in days from the strip's top: where it starts and how many it covers. */
		const box = () => {
			const { style } = the("the box", all(".lc-strip-view")[0]);
			return [style.getPropertyValue("--lc-view-top"), style.height].map((percent) => Math.round((parseFloat(percent) / 100) * 365));
		};
		expect(box()).toEqual([14, 15]); // From 15 June: 570px below the label, 40px a line.
		scrollTo("2026-06-20");
		expect(box()).toEqual([19, 14]); // The July label takes 30px, so 3 July starts at 580px and 4 July below the fold.
	});

	it("is today on opening, also when the saved filter hides yesterday's items", async () => {
		const yesterday = Array.from({ length: 4 }, (_, i) => item(`Event ${i}`, "2026-06-14", "2026-06-14", work));
		await openPhone(yesterday, {}, ["linear-calendar/work"]);
		expect(topDay()).toBe("2026-06-15");
	});

	it("is what the full-screen year opens on, and the year follows a finger until it lifts", async () => {
		await openPhone([]);
		scrollTo("2026-07-08");
		openYear();
		expect(readDay()).toBe("Wed 8 Jul");
		touchYear("pointermove", 9, 12); // No press yet.
		expect(readDay()).toBe("Wed 8 Jul");
		touchYear("pointerdown", 9, 12);
		expect(readDay()).toBe("Sat 12 Sep");
		touchYear("pointermove", 2, 31); // February ends on the 28th.
		expect(readDay()).toBe("Sat 28 Feb");
		touchYear("pointermove", 14, -2);
		expect(readDay()).toBe("Tue 1 Dec");
		touchYear("pointerup", 14, -2);
		touchYear("pointermove", 9, 12);
		expect(readDay()).toBe("Tue 1 Dec");
	});

	const yearIsOpen = () => all(".lc-year").length > 0;
	const readItems = () => all(".lc-year-item .lc-item-title").map((el) => el.textContent);
	const trip = item("Trip", "2026-09-12");

	it.each([["Open note", trip], ["Open source note", item("Trip", "2026-09-12", "2026-09-12", { kind: "reminder" })]])("stays when %s closes the full-screen year to show the note", async (action, tapped) => {
		const { openLinkText } = await openPhone([tapped]);
		openYear();
		tapYear(9, 12);
		mouse(all(".lc-year-item")[0], "click");
		expect(yearIsOpen()).toBe(true);
		press(action);
		expect(openLinkText.mock.calls).toEqual([["Events/Trip.md", "", false]]);
		expect([yearIsOpen(), panel()]).toEqual([false, undefined]);
		expect(topDay()).toBe("2026-06-15");
	});

	it("is not where an edit from the full-screen year leads: the year stays, and shows the change on the same day", async () => {
		const { vault, itemChanges } = await openPhone([trip]);
		openYear();
		tapYear(9, 12);
		mouse(all(".lc-year-item")[0], "click");
		press("Edit");
		expect([startDate() !== undefined, yearIsOpen()]).toEqual([true, true]);
		vault.items = [item("Long trip", "2026-09-12", "2026-09-14")];
		itemChanges.fire();
		expect(readDay()).toBe("Sat 12 Sep");
		expect(readItems()).toEqual(["Long trip"]);
	});

	it("is all an item change redraws once the full-screen year has closed", async () => {
		const { itemChanges } = await openPhone([trip]);
		openYear();
		const rows = all(".lc-year-rows")[0];
		/** Whether an item change draws the year's rows anew. */
		const redraws = () => {
			const january = rows.firstElementChild;
			itemChanges.fire();
			return rows.firstElementChild !== january;
		};
		expect(redraws()).toBe(true);
		press("Go to day");
		expect(redraws()).toBe(false);
	});

	it("keeps the day being read when the year is paged, to a month's end where it has to", async () => {
		await openPhone([]);
		openYear();
		press("Next year");
		press("Next year");
		tapYear(2, 29);
		expect(readDay()).toBe("Tue 29 Feb");
		press("Next year");
		expect(readDay()).toBe("Wed 28 Feb");
	});

	it("is the day touched on the edge strip, and follows a drag until it ends", async () => {
		await openPhone([]);
		expect(stripMonths()).toBe(AHEAD);
		touch("pointermove", 0.5); // No press yet.
		expect(topDay()).toBe("2026-06-15");
		touch("pointerdown", 0.5); // 182 days on from 1 June.
		expect(topDay()).toBe("2026-11-30");
		touch("pointermove", 2);
		expect(topDay()).toBe("2027-05-31");
		touch("pointermove", -1);
		expect(topDay()).toBe("2026-06-01");
		touch("pointerup", 0);
		touch("pointermove", 0.5);
		expect(topDay()).toBe("2026-06-01");
	});

	it("turns the edge strip to its calendar year when outside the twelve months from this one", async () => {
		await openPhone([]);
		scrollTo("2027-05-31");
		expect(stripMonths()).toBe(AHEAD);
		scrollTo("2027-06-01");
		expect(stripMonths()).toBe(WHOLE_YEAR);
		press("Today");
		expect(stripMonths()).toBe(AHEAD);
	});

	it("can be dragged out of the run by the strip, which keeps its months until the drag ends", async () => {
		await openPhone([]);
		scrollTo("2026-05-10");
		expect(stripMonths()).toBe(WHOLE_YEAR);
		touch("pointerdown", 0);
		expect(topDay()).toBe("2026-01-01");
		expect(run()).toEqual(["2026-01-01", "2026-12-31", 365]);
		touch("pointermove", 0.5); // 182 days on from 1 January.
		expect(topDay()).toBe("2026-07-02");
		expect(stripMonths()).toBe(WHOLE_YEAR);
		touch("pointerup", 0.5);
		expect(stripMonths()).toBe(AHEAD);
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

describe("the year at a glance", () => {
	const marks = () => all(".lc-strip-mark").length;
	const drawn = () => all(".lc-year-bar, .lc-year-tick").length;
	const read = () => all(".lc-year-item .lc-item-title").map((el) => el.textContent);

	it("follows item changes and the filter; the strip draws only items longer than a day", async () => {
		const { vault, itemChanges, view } = await openPhone([item("Trip", "2026-06-20", "2026-06-24", travel), item("Clinic", "2026-06-20", "2026-06-20", travel)]);
		expect(marks()).toBe(1);
		vault.items = [...vault.items, item("Course", "2026-07-20", "2026-07-22", work), item("Past", "2026-02-20", "2026-02-20", travel)];
		itemChanges.fire();
		expect(marks()).toBe(2);
		mouse(all(".lc-list-month-label")[0], "click");
		expect(drawn()).toBe(4);
		await view.setState({ hiddenCategories: ["linear-calendar/work"] }, {});
		expect(marks()).toBe(1);
		press("Next year");
		press("Previous year");
		expect(drawn()).toBe(3);
	});

	it("names every item of the day being read, past the lane cap too, and opens one's details", async () => {
		const crowd = Array.from({ length: 12 }, (_, i) => item(`Event ${i}`, "2026-05-01", "2026-05-03", work));
		const { openLinkText } = await openPhone([...crowd, item("Lunch", "2026-05-01", "2026-05-01", work), item("Trip", "2026-05-01", "2026-05-01", travel)], {}, ["linear-calendar/travel"]);
		mouse(all(".lc-list-month-label")[0], "click");
		expect(read()).toEqual([...crowd.map((i) => i.title), "Lunch"]);
		mouse(all(".lc-year-item")[12], "click");
		expect(button("Open note")).toBeDefined();
		expect(openLinkText).not.toHaveBeenCalled();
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
		expect(startDate()).toBe("Date: Thu 9 Jul");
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

	it("offers no daily note to create when none can be, and still opens one that is there", async () => {
		const { vault } = await openPhone([], { "2026-06-20": "Daily/there.md" });
		vault.canCreateDailyNotes = false;
		mouse(line("2026-06-20"), "click");
		expect(button("Open daily note")).toBeDefined();
		press("Open daily note");

		mouse(line("2026-06-21"), "click");
		expect(button("Create event")).toBeDefined();
		expect(button("Create daily note")).toBeUndefined();
	});

	it("opens nothing when the daily note was not created", async () => {
		const { openLinkText, createDailyNote } = await openPhone([]);
		createDailyNote.mockResolvedValueOnce(null);
		mouse(line("2026-06-21"), "click");
		press("Create daily note");
		await vi.advanceTimersByTimeAsync(0);
		expect(createDailyNote).toHaveBeenCalledTimes(1);
		expect(openLinkText).not.toHaveBeenCalled();
	});
});

describe("the phone's top row", () => {
	it("creates an event on today", async () => {
		await openPhone([]);
		press("Create event");
		expect(startDate()).toBe("Date: Mon 15 Jun");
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

const cell = (month: number, date: number) =>
	the(String(date), [...all(".lc-month-row")[month - 1].querySelectorAll<HTMLElement>(".lc-day-cell")][date - 1]);

describe("a desktop day's menu", () => {
	const menuOn = (month: number, date: number) => {
		mouse(cell(month, date), "contextmenu");
		return Menu.shown?.items.map(({ title }) => title);
	};

	it("offers a daily note only on a day without one, and only when one can be created", async () => {
		const { vault } = await openYear([], { "2026-03-10": "Daily/2026-03-10.md" });
		expect(menuOn(3, 10)).toEqual(["Create event"]);
		expect(menuOn(3, 11)).toEqual(["Create daily note", "Create event"]);
		vault.canCreateDailyNotes = false;
		expect(menuOn(3, 11)).toEqual(["Create event"]);
	});
});

describe("a tablet's year", () => {
	const bar = (title: string) => the(title, all(".calendar-bar").find((el) => el.textContent === title));

	it("opens an item's details on a tap, with no menu on a long press", async () => {
		const { openLinkText, eventNotes } = await openTablet([item("Renew", "2026-03-10", "2026-03-10", { kind: "reminder" })]);
		mouse(bar("Renew"), "contextmenu");
		expect(Menu.shown).toBeNull();
		mouse(bar("Renew"), "click");
		expect(button("Create note from reminder")).toBeDefined();
		expect(eventNotes.promoteReminder).not.toHaveBeenCalled();
		expect(openLinkText).not.toHaveBeenCalled();
	});

	it("creates events in the desktop form", async () => {
		await openTablet([]);
		mouse(cell(3, 10), "click");
		press("Create event");
		expect((all("input[type=date]")[0] as HTMLInputElement | undefined)?.value).toBe("2026-03-10");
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
