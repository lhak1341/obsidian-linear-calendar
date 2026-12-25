import { setIcon, type App } from "obsidian";
import { hueColour } from "../constants";
import type { CalendarItem, TagHue } from "../types";
import { addMonthsClamped, calendarDay, dayParts, daysInMonth, formatDayLabel, today, yearOf, type CalendarDay } from "../utils/calendarDay";
import { resolveRange } from "../utils/viewRange";
import type { CalendarSlice, SliceDays } from "./DayList";
import { drawItemIcon } from "./itemIcon";
import { Panel } from "./TapPanels";

export interface YearOverviewHost {
	slice: SliceDays;
	iconMap: () => Record<string, string>;
	/** "Go to day" was pressed; the year has closed by then. */
	onGoTo: (day: CalendarDay) => void;
	onItemTap: (item: CalendarItem, hue: TagHue) => void;
}

/** Every month has room for this many bars, so a quiet year's rows are all one height. */
const MIN_LANES = 3;
/** The days the scale above the rows numbers. */
const SCALE_DAYS = [1, 5, 10, 15, 20, 25, 30];

/** Opens the full-screen year on `day`. */
export function openYearOverview(app: App, day: CalendarDay, host: YearOverviewHost): void {
	new Panel(app, "", (panel) => new YearOverview(panel, day, host)).open();
}

/**
 * The full-screen year on a phone: twelve date-aligned rows showing its shape, over a reading panel.
 * Items longer than a day are bars, one-day items are ticks under them, and neither is named: a
 * finger on the rows picks a day, and the panel names everything on it. Only "Go to day" leaves.
 */
class YearOverview {
	private nameEl: HTMLElement;
	private rowsEl: HTMLElement;
	private readEl: HTMLElement;
	private months: { rowEl: HTMLElement; daysEl: HTMLElement }[] = [];
	private pickEl: HTMLElement | null = null;
	private dragging = false;
	/** The year on screen: its items that pass the filter, and their hues. */
	private shown!: CalendarSlice;

	constructor(private panel: Panel, private day: CalendarDay, private host: YearOverviewHost) {
		const { modalEl, contentEl } = panel;
		modalEl.addClass("lc-year");

		const head = contentEl.createDiv({ cls: "lc-year-head" });
		this.addPageButton(head, "chevron-left", "Previous year", -1);
		this.nameEl = head.createSpan({ cls: "lc-year-name" });
		this.addPageButton(head, "chevron-right", "Next year", 1);

		const scale = contentEl.createDiv({ cls: "lc-year-scale", attr: { "aria-hidden": "true" } });
		for (const date of SCALE_DAYS) scale.createSpan({ text: String(date) }).style.left = `${((date - 0.5) / 31) * 100}%`;

		// data-ignore-swipe keeps Obsidian's sidebar swipe off a sideways drag.
		this.rowsEl = contentEl.createDiv({ cls: "lc-year-rows", attr: { "data-ignore-swipe": "true" } });
		this.readEl = contentEl.createDiv({ cls: "lc-year-read" });
		this.followFinger();
		this.drawYear();
	}

	private addPageButton(parent: HTMLElement, icon: string, label: string, step: number): void {
		const button = parent.createEl("button", { cls: "lc-year-page clickable-icon", attr: { "aria-label": label } });
		setIcon(button, icon);
		button.addEventListener("click", () => {
			this.day = addMonthsClamped(this.day, step * 12);
			this.drawYear();
		});
	}

	private followFinger(): void {
		const { rowsEl } = this;
		rowsEl.addEventListener("pointerdown", (evt) => {
			this.dragging = true;
			rowsEl.setPointerCapture(evt.pointerId);
			this.pick(this.dayAt(evt));
		});
		rowsEl.addEventListener("pointermove", (evt) => {
			if (this.dragging) this.pick(this.dayAt(evt));
		});
		const release = () => { this.dragging = false; };
		rowsEl.addEventListener("pointerup", release);
		rowsEl.addEventListener("pointercancel", release);
		// Obsidian turns a long press into a contextmenu.
		rowsEl.addEventListener("contextmenu", (evt) => evt.preventDefault());
	}

	/** The day under the finger, held inside its month; a month's name counts as its first day. */
	private dayAt({ clientX, clientY }: PointerEvent): CalendarDay {
		const year = yearOf(this.day);
		const below = this.months.findIndex(({ rowEl }) => rowEl.getBoundingClientRect().top > clientY);
		const month = below === -1 ? this.months.length - 1 : Math.max(below - 1, 0);
		const { left, width } = this.months[month].daysEl.getBoundingClientRect();
		const date = width === 0 ? 1 : Math.floor(((clientX - left) / width) * 31) + 1;
		return calendarDay(year, month, Math.min(Math.max(date, 1), daysInMonth(year, month)));
	}

	private pick(day: CalendarDay): void {
		if (day === this.day) return;
		this.day = day;
		this.drawPick();
	}

	private drawYear(): void {
		const year = yearOf(this.day);
		this.nameEl.setText(String(year));
		// Always date-aligned: the phone leaves the weekday setting to the desktop.
		const range = resolveRange({ kind: "year", year, alignMode: "date" });
		this.shown = this.host.slice(range.first, range.last);
		const { items, hueOf } = this.shown;
		const layout = range.layoutBars(items.filter((item) => item.dateEnd > item.dateStart));
		const oneDay = new Map<CalendarDay, CalendarItem[]>();
		for (const item of items) {
			if (item.dateEnd === item.dateStart) oneDay.set(item.dateStart, [...(oneDay.get(item.dateStart) ?? []), item]);
		}
		const now = today();

		this.rowsEl.empty();
		this.months = range.rows.map(({ label, columns, cells }, month) => {
			const placements = layout.placementsFor(month);
			const monthEnd = cells[cells.length - 1].date;
			const rowEl = this.rowsEl.createDiv({ cls: "lc-year-row" });
			rowEl.style.setProperty("--lc-lanes", String(Math.max(MIN_LANES, ...placements.map(({ lane }) => lane + 1))));
			rowEl.toggleClass("lc-year-past", monthEnd < now);
			rowEl.toggleClass("lc-year-current", cells[0].date <= now && now <= monthEnd);

			// A button for a screen reader and a keyboard; a finger on it picks through the rows.
			const monthEl = rowEl.createEl("button", { cls: "lc-year-month", text: label, attr: { "aria-label": `${label} ${year}` } });
			monthEl.addEventListener("click", () => this.pick(cells[0].date));

			const daysEl = rowEl.createDiv({ cls: "lc-year-days" });
			const place = (el: HTMLElement, column: number, days: number): void => {
				el.style.left = `${(column / columns) * 100}%`;
				el.style.width = `${(days / columns) * 100}%`;
			};
			for (const { date, column, weekday } of cells) {
				if (weekday === 0 || weekday === 6) place(daysEl.createDiv({ cls: "lc-year-weekend" }), column, 1);
				if (date === now) place(daysEl.createDiv({ cls: "lc-year-today" }), column, 1);
				const ticks = oneDay.get(date) ?? [];
				ticks.forEach((item, i) => {
					const tick = daysEl.createDiv({ cls: "lc-year-tick" });
					place(tick, column + i / ticks.length, 1 / ticks.length);
					this.dress(tick, item, hueOf(item));
				});
			}
			if (cells.length < columns) place(daysEl.createDiv({ cls: "lc-year-void" }), cells.length, columns - cells.length);

			for (const { segment: { item, startDay, endDay }, lane } of placements) {
				const bar = daysEl.createDiv({ cls: "lc-year-bar" });
				place(bar, startDay - 1, endDay - startDay + 1);
				bar.style.setProperty("--lc-lane", String(lane));
				// Rounded only where the item really starts or ends.
				bar.toggleClass("lc-year-bar-start", item.dateStart >= cells[0].date);
				bar.toggleClass("lc-year-bar-end", item.dateEnd <= monthEnd);
				this.dress(bar, item, hueOf(item));
			}
			return { rowEl, daysEl };
		});
		this.drawPick();
	}

	/** Marks the picked day in its row and names what is on it. */
	private drawPick(): void {
		const { month, dayOfMonth } = dayParts(this.day);
		this.pickEl?.remove();
		this.pickEl = this.months[month].daysEl.createDiv({ cls: "lc-year-pick" });
		this.pickEl.style.left = `${((dayOfMonth - 1) / 31) * 100}%`;

		const { readEl, day } = this;
		readEl.empty();
		const head = readEl.createDiv({ cls: "lc-year-read-head" });
		head.createSpan({ cls: "lc-year-day", text: formatDayLabel(day) });
		const goButton = head.createEl("button", { cls: "lc-year-go", text: "Go to day" });
		goButton.addEventListener("click", () => {
			this.panel.close();
			this.host.onGoTo(day);
		});

		// Read from the year, not the bars: a layout drops items past the lane cap.
		const { items, hueOf } = this.shown;
		const onDay = items.filter((item) => item.dateStart <= day && item.dateEnd >= day);
		const listEl = readEl.createDiv({ cls: "lc-year-items" });
		if (onDay.length === 0) listEl.createDiv({ cls: "lc-panel-empty", text: "Nothing on this day." });
		for (const item of onDay) {
			const itemEl = listEl.createEl("button", { cls: "lc-year-item" });
			this.dress(itemEl, item, hueOf(item));
			drawItemIcon(itemEl, item, this.host.iconMap(), "lc-year-item-icon");
			itemEl.createSpan({ cls: "lc-item-title", text: item.title });
			itemEl.addEventListener("click", () => this.host.onItemTap(item, hueOf(item)));
		}
	}

	private dress(el: HTMLElement, item: CalendarItem, hue: TagHue): void {
		el.style.setProperty("--lc-hue", hueColour(hue));
		el.toggleClass("lc-year-reminder", item.kind === "reminder");
	}
}
