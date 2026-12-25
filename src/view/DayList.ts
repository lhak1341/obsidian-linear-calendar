import { hueColour } from "../constants";
import type { CalendarItem, TagHue } from "../types";
import { formatEndLabel, formatISODate, today, type CalendarDay } from "../utils/calendarDay";
import { categoryLabel, categoryOf, countByCategory, toggleCategory, visibleItems } from "../utils/category";
import { buildTagColorMap, hueOfCategory } from "../utils/colorUtils";
import { dayListAround, resolveRange, type RangeCell } from "../utils/viewRange";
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

export interface DayListHost {
	/** The scrolling element the days are drawn into. */
	container: HTMLElement;
	/** The host's set, so it can persist it; `toggle` changes it in place. */
	hiddenCategories: Set<string>;
	/** Runs after every render. */
	afterRender?: () => void;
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
 * at once. An item is named on its first day; one longer than a day also runs down the left as a
 * stripe and is named again on today and at each month start. Taps open `TapPanels`.
 *
 * Like `CalendarRenderer` it keeps itself fresh and its host never subscribes. Lines are as tall as
 * their items, so every change redraws the whole list, holding the line at the top in place.
 */
export class DayList {
	private panels: TapPanels;
	private lines = new Map<CalendarDay, HTMLElement>();
	private items: CalendarItem[] = [];
	private hues = new Map<string, TagHue>();
	private renderedDay = today();
	/** Asked for today while the list had no size: done by `onResize`. */
	private todayPending = false;
	private unsubscribe: () => void;
	private rolloverTimer: number;

	constructor(private deps: CalendarDeps, private host: DayListHost) {
		this.panels = new TapPanels(deps, {
			hiddenCategories: host.hiddenCategories,
			hueOf: (item) => this.hueOf(categoryOf(item)),
		});
		const render = () => this.render();
		this.unsubscribe = subscribeRepaints(
			{ items: deps.source, dailyNotes: deps.dailyNotes, settings: deps.settingsChanges },
			{ full: render, bars: render },
		);
		this.rolloverTimer = window.setInterval(() => {
			if (today() !== this.renderedDay) this.render();
		}, ROLLOVER_CHECK_MS);
	}

	render(): void {
		const anchor = this.topLine();
		// A list left on today follows it past midnight; one scrolled elsewhere stays there.
		const followToday = today() !== this.renderedDay && (anchor === null || anchor.day === this.renderedDay);
		const { colorMap } = this.deps.getSettings();
		this.renderedDay = today();
		const range = resolveRange(dayListAround(this.renderedDay));
		this.items = this.deps.source.items(range.first, range.last);
		this.hues = buildTagColorMap(this.items, colorMap);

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
		this.lines.clear();
		let monthEl = container;
		let monthLanes = 0;
		range.rows.forEach(({ label, cells: [cell] }, row) => {
			if (cell.monthStart) {
				monthEl = container.createDiv({ cls: "lc-list-month" });
				monthEl.createDiv({ cls: "lc-list-month-label", text: label });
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

		if (followToday) this.goToToday();
		else if (anchor) this.scrollLineTo(anchor);
		this.host.afterRender?.();
	}

	/** Puts today at the top, redrawing first when the date has moved on. */
	goToToday(): void {
		if (today() !== this.renderedDay) this.render();
		// A tab opened in the background has no size yet, and scrolls nowhere.
		this.todayPending = this.host.container.clientHeight === 0;
		if (this.todayPending) return;
		this.scrollLineTo({ day: this.renderedDay, offset: 0 });
	}

	/** The host calls it when its size changes, which includes first being shown. */
	onResize(): void {
		if (this.todayPending) this.goToToday();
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

	private drawLine(parent: HTMLElement, { date, dayOfMonth, weekday }: RangeCell): HTMLElement {
		const { dailyNoteColor, dailyNoteStyle, japaneseWeekdayLabels } = this.deps.getSettings();
		const lineEl = parent.createDiv({ cls: "lc-list-day", attr: { "data-day": formatISODate(date) } });
		lineEl.toggleClass("lc-list-weekend", weekday === 0 || weekday === 6);
		lineEl.toggleClass("lc-list-today", date === this.renderedDay);
		lineEl.addEventListener("click", () => this.panels.openDay(date));
		this.lines.set(date, lineEl);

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
		for (const [day, el] of this.lines) {
			const rect = el.getBoundingClientRect();
			if (rect.bottom > top) return { day, offset: rect.top - top };
		}
		return null;
	}

	private scrollLineTo({ day, offset }: Anchor): void {
		const lineEl = this.lines.get(day);
		if (!lineEl) return;
		this.host.container.scrollTop += lineEl.getBoundingClientRect().top - this.visibleTop() - offset;
	}

	/** Where lines start to show: the pinned month label covers the container's own top. */
	private visibleTop(): number {
		const { container } = this.host;
		const label = container.querySelector<HTMLElement>(".lc-list-month-label");
		return container.getBoundingClientRect().top + (label?.offsetHeight ?? 0);
	}
}
