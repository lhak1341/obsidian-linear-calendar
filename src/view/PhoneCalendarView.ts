import { ItemView, setIcon, type WorkspaceLeaf } from "obsidian";
import { applyFontRoles } from "@lhak/style/obsidian-helpers/font-roles";
import { VIEW_TYPE_LINEAR_CALENDAR, hueColour } from "../constants";
import { CreateEventModal } from "../CreateEventModal";
import { today, yearOf } from "../utils/calendarDay";
import { restoreViewState, type ViewState } from "../utils/viewState";
import type { CalendarDeps } from "./CalendarRenderer";
import { DayList } from "./DayList";
import { EdgeStrip } from "./EdgeStrip";
import { Panel } from "./TapPanels";
import { openYearOverview } from "./YearOverview";

/**
 * The calendar view on a phone: a top row (Today, Create event, the category filter) over a
 * `DayList` with an `EdgeStrip` beside it. A month's name opens the full-screen year. `main.ts` registers it in `LinearCalendarView`'s place, under the same view type, so it
 * keeps that view's saved year and row height although it uses neither.
 */
export class PhoneCalendarView extends ItemView {
	private saved: ViewState = { year: yearOf(today()), hiddenCategories: [], rowHeight: 0 };
	/** Refilled in place by setState: DayList holds this same set. */
	private readonly hiddenCategories = new Set<string>();
	private list: DayList | null = null;
	private filterBtn!: HTMLElement;

	constructor(leaf: WorkspaceLeaf, private deps: CalendarDeps) {
		super(leaf);
	}

	getViewType(): string {
		return VIEW_TYPE_LINEAR_CALENDAR;
	}

	getDisplayText(): string {
		return "Linear calendar";
	}

	getIcon(): string {
		return "calendar-range";
	}

	async onOpen(): Promise<void> {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("lc-phone", "lk-root");

		const topRow = contentEl.createDiv({ cls: "lc-phone-top" });
		const body = contentEl.createDiv({ cls: "lc-phone-body" });
		const container = body.createDiv({ cls: "lc-list" });
		const strip = new EdgeStrip(body, {
			slice: (first, last) => list.slice(first, last),
			onTravel: (day) => list.goToDay(day),
		});
		const list: DayList = new DayList(this.deps, {
			container,
			hiddenCategories: this.hiddenCategories,
			onMonthTap: (top) => openYearOverview(this.deps.app, top, {
				slice: (first, last) => list.slice(first, last),
				iconMap: () => this.deps.getSettings().iconMap,
				onGoTo: (day) => list.goToDay(day),
				onItemTap: (item, hue) => list.openItem(item, hue),
			}),
			afterRender: () => {
				applyFontRoles(contentEl, this.deps.getSettings());
				this.markFilter();
				strip.invalidate();
			},
			onMove: (inView) => strip.follow(inView),
		});
		this.list = list;
		this.buildTopRow(topRow, list);
		list.render();
		list.goToToday();
	}

	async onClose(): Promise<void> {
		this.list?.cleanup();
	}

	onResize(): void {
		this.list?.onResize();
	}

	getState(): ViewState {
		return { ...this.saved, hiddenCategories: [...this.hiddenCategories] };
	}

	async setState(state: unknown, result: unknown): Promise<void> {
		this.saved = restoreViewState(state, this.getState());
		this.hiddenCategories.clear();
		for (const category of this.saved.hiddenCategories) this.hiddenCategories.add(category);
		this.list?.render();
		await super.setState(state, result as { history: boolean });
	}

	private buildTopRow(topRow: HTMLElement, list: DayList): void {
		const todayBtn = topRow.createEl("button", { cls: "lc-phone-today", text: "Today" });
		this.registerDomEvent(todayBtn, "click", () => list.goToToday());

		const createBtn = topRow.createEl("button", { cls: "lc-phone-btn clickable-icon", attr: { "aria-label": "Create event" } });
		setIcon(createBtn, "calendar-plus");
		this.registerDomEvent(createBtn, "click", () => {
			const { app, eventNotes, getSettings } = this.deps;
			new CreateEventModal(app, eventNotes, getSettings()).open();
		});

		this.filterBtn = topRow.createEl("button", { cls: "lc-phone-btn lc-phone-filter clickable-icon" });
		setIcon(this.filterBtn, "list-filter");
		this.registerDomEvent(this.filterBtn, "click", () => this.openFilter(list));
	}

	/** Marked while the filter hides something the list would show. */
	private markFilter(): void {
		const hiding = this.list?.categories().some((c) => c.hidden) ?? false;
		this.filterBtn.toggleClass("lc-phone-filtering", hiding);
		this.filterBtn.setAttr("aria-label", hiding ? "Filter categories, some hidden" : "Filter categories");
	}

	private openFilter(list: DayList): void {
		const draw = (panel: Panel): void => {
			panel.contentEl.empty();
			const categories = list.categories();
			if (categories.length === 0) panel.contentEl.createDiv({ cls: "lc-panel-empty", text: "Nothing to filter." });
			for (const { category, label, count, hue, hidden } of categories) {
				const row = panel.contentEl.createEl("button", { cls: "lc-panel-row", attr: { "aria-pressed": String(!hidden) } });
				row.toggleClass("lc-panel-row-off", hidden);
				row.createSpan({ cls: "lc-panel-dot" }).style.setProperty("--lc-hue", hueColour(hue));
				row.createSpan({ cls: "lc-item-title", text: label });
				row.createSpan({ cls: "lc-panel-note", text: String(count) });
				setIcon(row.createSpan({ cls: "lc-panel-eye" }), hidden ? "eye-off" : "eye");
				row.addEventListener("click", () => {
					list.toggle(category);
					draw(panel);
				});
			}
		};
		new Panel(this.deps.app, "Categories", draw).open();
	}
}
