// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceLeaf } from "obsidian";
import { Menu } from "../../test/obsidian-stub";
import { day } from "../../test/day";
import { all, item, mouse, setup, the } from "../../test/calendarWorld";
import type { CalendarItem } from "../types";
import { CalendarRenderer } from "./CalendarRenderer";
import { LinearCalendarView } from "./LinearCalendarView";
import { RollingStrip } from "./RollingStrip";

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

const barTitles = () => all(".calendar-bar").map((el) => el.textContent);
const bar = (title: string) => the(title, all(".calendar-bar").find((el) => el.textContent === title));
const dayCell = (iso: string) => {
	const [, month, date] = iso.split("-").map(Number);
	const cells = all(".lc-month-row")[month - 1]?.querySelectorAll<HTMLElement>(".lc-day-cell") ?? [];
	return the(iso, [...cells].find((el) => el.querySelector(".lc-day-num")?.textContent === String(date)));
};
const chip = (name: string) => the(name, all(".lc-category-chip").find((el) => el.querySelector(".lc-category-name")?.textContent === name));
const chipCount = (name: string) => chip(name).querySelector(".lc-category-count")?.textContent;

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

describe("today's mark in an open year view", () => {
	const marked = () => all(".lc-today-circle").map((el) => dayAndMonth(el));
	const dayAndMonth = (el: HTMLElement) => `${el.textContent} ${el.closest(".lc-month-row")?.querySelector(".lc-month-label")?.textContent}`;
	const yearShown = () => the("year", all(".lc-year-label")[0]).textContent;
	/** Long enough for the frame the first mark waits for, short of a minute. */
	const drawFrame = () => vi.advanceTimersByTime(100);

	it("moves to the next day within a minute of midnight", async () => {
		vi.setSystemTime(new Date("2026-06-15T23:59:30"));
		await openView([]);
		drawFrame();
		expect(marked()).toEqual(["15 Jun"]);
		vi.advanceTimersByTime(60_000);
		expect(marked()).toEqual(["16 Jun"]);
	});

	it("appears at New Year on a calendar already showing the new year", async () => {
		vi.setSystemTime(new Date("2026-12-31T23:59:30"));
		await openView([]);
		the("Next year", all('[aria-label="Next year"]')[0]).click();
		drawFrame();
		expect(marked()).toEqual([]);
		vi.advanceTimersByTime(60_000);
		expect(marked()).toEqual(["1 Jan"]);
	});

	it("goes at New Year from a calendar left on the old year, which stays there", async () => {
		vi.setSystemTime(new Date("2026-12-31T23:59:30"));
		await openView([]);
		drawFrame();
		expect(marked()).toEqual(["31 Dec"]);
		vi.advanceTimersByTime(60_000);
		expect(marked()).toEqual([]);
		expect(yearShown()).toBe("2026");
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
