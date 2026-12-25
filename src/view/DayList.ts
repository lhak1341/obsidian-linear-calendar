import { hueColour } from "../constants";
import type { CalendarItem, TagHue } from "../types";
import { addDays, formatEndLabel, formatISODate, monthsBetween, today, yearOf, type CalendarDay } from "../utils/calendarDay";
import { categoryLabel, categoryOf, countByCategory, toggleCategory, visibleItems } from "../utils/category";
import { buildTagColorMap, hueOfCategory } from "../utils/colorUtils";
import { dayListAround, dayListOfYear, resolveRange, type RangeCell, type ResolvedRange } from "../utils/viewRange";
import type { CalendarDeps } from "./CalendarRenderer";
import { subscribeRepaints } from "./calendarRepaints";
import { markDailyNote, weekdayLabel } from "./dayMarks";
import { drawItemIcon } from "./itemIcon";
import { TapPanels } from "./TapPanels";

/** One entry of the filter list. */
export interface CategoryState {
	category: string;
	label: string;
	count: number;
	hue: TagHue;
	hidden: boolean;
}

/** Some days' items that pass the category filter, and the hue each is drawn in. */
export interface CalendarSlice {
	items: CalendarItem[];
	hueOf: (item: CalendarItem) => TagHue;
}

/** The first and last day with a line on screen. */
export interface DaysInView {
	first: CalendarDay;
	last: CalendarDay;
}

/** `DayList.slice`, as the edge strip and the full-screen year take it. */
export type SliceDays = (first: CalendarDay, last: CalendarDay) => CalendarSlice;

export interface DayListHost {
	/** The scrolling element the days are drawn into. */
	container: HTMLElement;
	/** The host's set, so it can persist it; `toggle` changes it in place. */
	hiddenCategories: Set<string>;
	/** A tap on a month's name, which stays pinned over its days: the top line's day, or the month's first when that is in another. */
	onMonthTap: (day: CalendarDay) => void;
	/** Runs after every render, before the list is scrolled back into place. */
	afterRender?: () => void;
	/** Runs when other days may be in view: after a scroll, a render, going to a day and a resize. Null while the list has no size. */
	onMove?: (inView: DaysInView | null) => void;
}

/** A line and how far its top sits below the month label pinned over the list. */
interface Anchor {
	day: CalendarDay;
	offset: number;
}

/** How often to look for midnight: a phone keeps the view alive for days. */
const ROLLOVER_CHECK_MS = 60_000;

/**
 * The phone calendar: one line per day, from the first of last month to the end of next year, drawn
 * at once. Going to a day outside that run draws the day's whole calendar year instead, until
 * `goToToday` or a day only the normal run has. An item is named on its first day; one longer than a day also runs down the left as a
 * stripe and is named again on today and at each month start. Taps open `TapPanels`.
 *
 * Like `CalendarRenderer` it keeps itself fresh and its host never subscribes. Lines are as tall as
 * their items, so every change redraws the whole list, holding the line at the top in place.
 */
export class DayList {
	private panels: TapPanels;
	/** The calendar year drawn in place of the normal run, or null. */
	private yearShown: number | null = null;
	private range: ResolvedRange;
	/** One line per row of `range`. */
	private lines: HTMLElement[] = [];
	private items: CalendarItem[] = [];
	private hues = new Map<string, TagHue>();
	private renderedDay = today();
	/** Asked for today while the list had no size: done by `onResize`. */
	private todayPending = false;
	private unsubscribe: () => void;
	private rolloverTimer: number;

	constructor(private deps: CalendarDeps, private host: DayListHost) {
		this.range = this.normalRun();
		this.panels = new TapPanels(deps, {
			hiddenCategories: host.hiddenCategories,
			hueOf: (item) => this.hueOf(categoryOf(item)),
		});
		const render = () => this.render();
		this.unsubscribe = subscribeRepaints(
			{ items: deps.source, dailyNotes: deps.dailyNotes, settings: deps.settingsChanges },
			{ full: render, bars: render },
		);
		host.container.addEventListener("scroll", () => this.moved());
		this.rolloverTimer = window.setInterval(() => {
			if (today() !== this.renderedDay) this.render();
		}, ROLLOVER_CHECK_MS);
	}

	/** Redraws, holding the line at the top in place. */
	render(): void {
		const anchor = this.topLine();
		// A list left on today follows it past midnight; one scrolled elsewhere stays there.
		// A list with no size has no top line: it follows, unless it shows a year the user chose.
		const onToday = anchor === null ? this.yearShown === null : anchor.day === this.renderedDay;
		const followToday = today() !== this.renderedDay && onToday;
		this.draw();
		if (followToday) {
			this.goToToday();
			return;
		}
		if (anchor) this.scrollLineTo(anchor);
		this.moved();
	}

	private draw(): void {
		this.renderedDay = today();
		const range = this.yearShown === null ? this.normalRun() : resolveRange(dayListOfYear(this.yearShown));
		this.range = range;
		this.items = this.deps.source.items(range.first, range.last);
		this.hues = this.huesWith(this.items);

		const shown = visibleItems(this.items, this.host.hiddenCategories);
		const starting = new Map<CalendarDay, CalendarItem[]>();
		for (const item of shown) {
			const sameDay = starting.get(item.dateStart);
			if (sameDay) sameDay.push(item);
			else starting.set(item.dateStart, [item]);
		}
		const stripes = range.layoutBars(shown);

		const { container } = this.host;
		container.empty();
		this.lines = [];
		let monthEl = container;
		let monthLanes = 0;
		range.rows.forEach(({ label, cells: [cell] }, row) => {
			if (cell.monthStart) {
				monthEl = container.createDiv({ cls: "lc-list-month" });
				const labelEl = monthEl.createEl("button", { cls: "lc-list-month-label", text: label });
				labelEl.addEventListener("click", () => {
					const top = this.topLine()?.day ?? cell.date;
					this.host.onMonthTap(monthsBetween(top, cell.date) === 0 ? top : cell.date);
				});
				monthLanes = 0;
			}
			const lineEl = this.drawLine(monthEl, cell);

			const stripesEl = lineEl.createDiv({ cls: "lc-list-stripes" });
			for (const { segment: { item }, lane } of stripes.placementsFor(row)) {
				const stripe = stripesEl.createDiv({ cls: "lc-list-stripe" });
				stripe.toggleClass("lc-list-stripe-start", item.dateStart === cell.date);
				stripe.toggleClass("lc-list-stripe-end", item.dateEnd === cell.date);
				stripe.style.setProperty("--lc-lane", String(lane));
				this.dress(stripe, item);
				monthLanes = Math.max(monthLanes, lane + 1);
			}
			// Every line of a month keeps the same room for stripes, so its titles line up.
			monthEl.style.setProperty("--lc-lanes", String(monthLanes));

			const itemsEl = lineEl.createDiv({ cls: "lc-list-items" });
			for (const item of starting.get(cell.date) ?? []) this.drawItem(itemsEl, item, cell.date);
			if (cell.monthStart || cell.date === this.renderedDay) {
				for (const item of shown) {
					if (item.dateStart < cell.date && item.dateEnd >= cell.date) this.drawItem(itemsEl, item, cell.date);
				}
			}
		});

		this.host.afterRender?.();
	}

	/** Puts today at the top of the normal run, redrawing first when the date or the run has moved on. */
	goToToday(): void {
		if (today() !== this.renderedDay || this.yearShown !== null) {
			this.yearShown = null;
			this.draw();
		}
		// A tab opened in the background has no size yet, and scrolls nowhere.
		this.todayPending = this.host.container.clientHeight === 0;
		if (!this.todayPending) this.scrollLineTo({ day: this.renderedDay, offset: 0 });
		this.moved();
	}

	/** Puts `day` at the top, in a list of its whole calendar year when neither this run nor the normal one has it. */
	goToDay(day: CalendarDay): void {
		if (!this.range.locate(day)) {
			this.yearShown = this.normalRun().locate(day) ? null : yearOf(day);
			this.draw();
		}
		this.scrollLineTo({ day, offset: 0 });
		this.moved();
	}

	/**
	 * What to draw for `first`..`last`, in or out of the run. A category keeps the hue it has in the
	 * normal run, so it looks the same in the list, the full-screen year and any other year's list.
	 */
	slice(first: CalendarDay, last: CalendarDay): CalendarSlice {
		const items = this.deps.source.items(first, last);
		const hues = this.huesWith(items);
		return {
			items: visibleItems(items, this.host.hiddenCategories),
			hueOf: (item) => hueOfCategory(hues, categoryOf(item)),
		};
	}

	/** Opens the item's details panel, also for an item outside the run. */
	openItem(item: CalendarItem, hue: TagHue): void {
		this.panels.openItem(item, hue);
	}

	/** The host calls it when its size changes, which includes first being shown. */
	onResize(): void {
		if (this.todayPending) this.goToToday();
		else this.moved();
	}

	/** Every category in the run, in first-appearance order, hidden ones included. */
	categories(): CategoryState[] {
		return [...countByCategory(this.items)].map(([category, count]) => ({
			category,
			label: categoryLabel(category),
			count,
			hue: this.hueOf(category),
			hidden: this.host.hiddenCategories.has(category),
		}));
	}

	toggle(category: string): void {
		toggleCategory(this.host.hiddenCategories, category);
		this.render();
	}

	cleanup(): void {
		window.clearInterval(this.rolloverTimer);
		this.unsubscribe();
	}

	private normalRun(): ResolvedRange {
		return resolveRange(dayListAround(today()));
	}

	/** Hues for the normal run's categories, then for those only `items` have. */
	private huesWith(items: CalendarItem[]): Map<string, TagHue> {
		const { first, last } = this.normalRun();
		return buildTagColorMap([...this.deps.source.items(first, last), ...items], this.deps.getSettings().colorMap);
	}

	private drawLine(parent: HTMLElement, { date, dayOfMonth, weekday }: RangeCell): HTMLElement {
		const { dailyNoteColor, dailyNoteStyle, japaneseWeekdayLabels } = this.deps.getSettings();
		const lineEl = parent.createDiv({ cls: "lc-list-day", attr: { "data-day": formatISODate(date) } });
		lineEl.toggleClass("lc-list-weekend", weekday === 0 || weekday === 6);
		lineEl.toggleClass("lc-list-today", date === this.renderedDay);
		lineEl.addEventListener("click", () => this.panels.openDay(date));
		this.lines.push(lineEl);

		const dateEl = lineEl.createDiv({ cls: "lc-list-date" });
		if (this.deps.dailyNotes.get(date)) markDailyNote(dateEl, dailyNoteStyle, dailyNoteColor);
		dateEl.createSpan({ cls: "lc-list-num", text: String(dayOfMonth) });
		dateEl.createSpan({ cls: "lc-list-weekday", text: weekdayLabel(weekday, japaneseWeekdayLabels) });
		return lineEl;
	}

	/** Names `item` on `day`: filled on its first day, plain where it is only carried on. */
	private drawItem(parent: HTMLElement, item: CalendarItem, day: CalendarDay): void {
		const starts = item.dateStart === day;
		const itemEl = parent.createEl("button", { cls: starts ? "lc-list-item" : "lc-list-item lc-list-ongoing" });
		this.dress(itemEl, item);
		drawItemIcon(itemEl, item, this.deps.getSettings().iconMap, "lc-list-item-icon");
		itemEl.createSpan({ cls: "lc-item-title", text: item.title });
		if (item.dateEnd > item.dateStart) {
			itemEl.createSpan({ cls: "lc-list-item-end", text: `${starts ? "→" : "until"} ${formatEndLabel(item.dateEnd, day)}` });
		}
		itemEl.addEventListener("click", (evt) => {
			evt.stopPropagation();
			this.panels.openItem(item);
		});
	}

	private dress(el: HTMLElement, item: CalendarItem): void {
		el.style.setProperty("--lc-hue", hueColour(this.hueOf(categoryOf(item))));
		el.toggleClass("lc-list-recurrence", item.kind === "recurrence");
		el.toggleClass("lc-list-reminder", item.kind === "reminder");
	}

	private hueOf(category: string): TagHue {
		return hueOfCategory(this.hues, category);
	}

	private topLine(): Anchor | null {
		const { container } = this.host;
		if (container.clientHeight === 0) return null;
		const top = this.visibleTop();
		// Lines land on fractions of a pixel: a sliver of the one before is not the top line.
		const row = this.firstRowWhere((rect) => rect.bottom > top + 1);
		const lineEl = this.lines[row];
		return lineEl ? { day: addDays(this.range.first, row), offset: lineEl.getBoundingClientRect().top - top } : null;
	}

	private moved(): void {
		this.host.onMove?.(this.daysInView());
	}

	private daysInView(): DaysInView | null {
		const top = this.topLine();
		if (!top) return null;
		const { bottom } = this.host.container.getBoundingClientRect();
		const below = this.firstRowWhere((rect) => rect.top >= bottom);
		return { first: top.day, last: addDays(this.range.first, below - 1) };
	}

	/** The first row whose line passes `test`, which every line below it passes too; the row count when none does. */
	private firstRowWhere(test: (rect: DOMRect) => boolean): number {
		let low = 0;
		let high = this.lines.length;
		while (low < high) {
			const middle = (low + high) >> 1;
			if (test(this.lines[middle].getBoundingClientRect())) high = middle;
			else low = middle + 1;
		}
		return low;
	}

	private scrollLineTo({ day, offset }: Anchor): void {
		const position = this.range.locate(day);
		if (!position) return;
		const lineEl = this.lines[position.row];
		this.host.container.scrollTop += lineEl.getBoundingClientRect().top - this.visibleTop() - offset;
	}

	/** Where lines start to show: the pinned month label covers the container's own top. */
	private visibleTop(): number {
		const { container } = this.host;
		const label = container.querySelector<HTMLElement>(".lc-list-month-label");
		return container.getBoundingClientRect().top + (label?.offsetHeight ?? 0);
	}
}
