import { hueColour } from "../constants";
import { addDays, daysInMonth, formatDayLabel, today, yearOf, type CalendarDay } from "../utils/calendarDay";
import { edgeStripWindow, resolveRange, windowEnd, type DayWindow } from "../utils/viewRange";
import type { DaysInView, SliceDays } from "./DayList";

export interface EdgeStripHost {
	slice: SliceDays;
	/** A tap or a drag has reached `day`. */
	onTravel: (day: CalendarDay) => void;
}

/**
 * Twelve months down the phone's right edge (`edgeStripWindow`): each month's number, items longer
 * than a day as coloured marks, and a box over the days in view. A tap or a drag travels, with the
 * day named beside the finger. Everything sits at a percentage of the strip's height, so a resize
 * needs no redraw.
 */
export class EdgeStrip {
	/** Takes the touches: wider than what it shows. */
	private el: HTMLElement;
	private monthsEl: HTMLElement;
	/** The day under the finger, during a drag only. */
	private dayEl: HTMLElement;
	private boxEl: HTMLElement | null = null;
	private window: DayWindow | null = null;
	private stale = true;
	/** The months stay put during a drag, or the day under the finger would change. */
	private dragging = false;
	private inView: DaysInView | null = null;

	constructor(parent: HTMLElement, private host: EdgeStripHost) {
		// Hidden from screen readers: the full-screen year offers the same months as real buttons.
		// data-ignore-swipe keeps Obsidian's sidebar swipe off it.
		this.el = parent.createDiv({ cls: "lc-strip", attr: { "aria-hidden": "true", "data-ignore-swipe": "true" } });
		this.monthsEl = this.el.createDiv({ cls: "lc-strip-months" });
		this.dayEl = this.el.createDiv({ cls: "lc-strip-day" });

		this.el.addEventListener("pointerdown", (evt) => {
			this.dragging = true;
			this.el.addClass("lc-strip-dragging");
			this.el.setPointerCapture(evt.pointerId);
			this.travel(evt);
		});
		this.el.addEventListener("pointermove", (evt) => {
			if (this.dragging) this.travel(evt);
		});
		const release = () => {
			this.dragging = false;
			this.el.removeClass("lc-strip-dragging");
			this.follow(this.inView);
		};
		this.el.addEventListener("pointerup", release);
		this.el.addEventListener("pointercancel", release);
		// Obsidian turns a long press into a contextmenu.
		this.el.addEventListener("contextmenu", (evt) => evt.preventDefault());
	}

	/** Items, hues or the filter changed: the next `follow` redraws. */
	invalidate(): void {
		this.stale = true;
	}

	/** Shows where the list is; null while the list has no size. */
	follow(inView: DaysInView | null): void {
		this.inView = inView;
		let { window } = this;
		if (window === null || !this.dragging) window = edgeStripWindow(inView?.first ?? today(), today());
		if (this.stale || window.start !== this.window?.start || window.days !== this.window.days) this.draw(window);
		if (this.boxEl) this.placeBox(this.boxEl, window);
	}

	private draw(window: DayWindow): void {
		this.window = window;
		this.stale = false;
		this.monthsEl.empty();
		const range = resolveRange({ kind: "window", ...window });
		const place = (el: HTMLElement, column: number): void => {
			el.style.top = `${(column / window.days) * 100}%`;
		};

		for (const { date, month, dayOfMonth, column } of range.rows[0].cells) {
			if (dayOfMonth !== 1) continue;
			const monthEl = this.monthsEl.createDiv({ cls: "lc-strip-month", text: String(month + 1) });
			monthEl.toggleClass("lc-strip-january", month === 0);
			place(monthEl, column);
			monthEl.style.height = `${(daysInMonth(yearOf(date), month) / window.days) * 100}%`;
		}

		const { items, hueOf } = this.host.slice(range.first, range.last);
		// One-day items would be confetti over the long ones, which give a year its shape.
		const long = items.filter((item) => item.dateEnd > item.dateStart);
		for (const { segment: { item, startDay, endDay }, lane } of range.layoutBars(long).placementsFor(0)) {
			const mark = this.monthsEl.createDiv({ cls: "lc-strip-mark" });
			place(mark, startDay - 1);
			mark.style.height = `${((endDay - startDay + 1) / window.days) * 100}%`;
			mark.style.setProperty("--lc-lane", String(lane));
			mark.style.setProperty("--lc-hue", hueColour(hueOf(item)));
			mark.toggleClass("lc-strip-reminder", item.kind === "reminder");
		}

		const now = range.locate(today());
		if (now) place(this.monthsEl.createDiv({ cls: "lc-strip-today" }), now.column);
		this.boxEl = this.monthsEl.createDiv({ cls: "lc-strip-view" });
	}

	/** The box covers the days in view that the strip has; it is hidden when it has none. */
	private placeBox(boxEl: HTMLElement, window: DayWindow): void {
		const first = Math.max(this.inView?.first ?? Infinity, window.start);
		const last = Math.min(this.inView?.last ?? -Infinity, windowEnd(window));
		boxEl.toggleClass("lc-strip-view-none", last < first);
		if (last < first) return;
		boxEl.style.setProperty("--lc-view-top", `${((first - window.start) / window.days) * 100}%`);
		boxEl.style.height = `${((last - first + 1) / window.days) * 100}%`;
	}

	private travel({ clientY }: PointerEvent): void {
		const { top, height } = this.el.getBoundingClientRect();
		if (!this.window || height === 0) return;
		const { start, days } = this.window;
		const column = Math.floor(((clientY - top) / height) * days);
		const day = addDays(start, Math.min(Math.max(column, 0), days - 1));
		this.dayEl.setText(formatDayLabel(day));
		this.dayEl.style.setProperty("--lc-day-top", `${((day - start) / days) * 100}%`);
		this.host.onTravel(day);
	}
}
