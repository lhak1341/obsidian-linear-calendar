import { Platform, type App } from "obsidian";
import type { SettingsChanges } from "../SettingsChanges";
import type { PluginSettings, TagHue } from "../types";
import type { DataSource } from "../data/DataSource";
import type { DailyNotes } from "../DailyNotes";
import type { EventNotes } from "../EventNotes";
import type { CalendarDay } from "../utils/calendarDay";
import { buildTagColorMap, hueOfCategory } from "../utils/colorUtils";
import { categoryOf, toggleCategory, visibleItems } from "../utils/category";
import { resolveRange, type ResolvedRange, type ViewRange } from "../utils/viewRange";
import { GridRenderer } from "./GridRenderer";
import type { RowRef } from "./GridRenderer";
import { BarRenderer } from "./BarRenderer";
import { createInteractions, type CalendarInteractions } from "./calendarInteractions";
import { subscribeRepaints } from "./calendarRepaints";
import { TapPanels } from "./TapPanels";
import { NowIndicator } from "./NowIndicator";
import { Tooltip } from "./Tooltip";
import { CategoryChips } from "./CategoryChips";

/** What a host shows; `CalendarHost.config` is read on every full render. */
export interface RenderConfig {
	range: ViewRange;
	/** Density slider value; see `updateRowHeight`. */
	rowHeight: number;
}

/** The plugin's shared collaborators: the same for every host. */
export interface CalendarDeps {
	app: App;
	source: DataSource;
	dailyNotes: DailyNotes;
	eventNotes: EventNotes;
	/** Read at call time — settings are mutable. */
	getSettings: () => PluginSettings;
	settingsChanges: SettingsChanges;
}

/** What one host supplies: where to draw, what to show, and its own extras. */
export interface CalendarHost {
	container: HTMLElement;
	categoriesEl: HTMLElement | null;
	config: () => RenderConfig;
	/** The host's set, so it can persist it; a chip click toggles it in place and repaints bars. */
	hiddenCategories: Set<string>;
	/** Runs after each full render, never after a bars-only repaint. */
	afterRender?: () => void;
	onDayDblClick?: (day: CalendarDay) => void;
	onDayContextMenu?: (day: CalendarDay, event: MouseEvent) => void;
}

interface CalendarRendererCallbacks extends CalendarInteractions {
	onDayDblClick?: (day: CalendarDay) => void;
	onDayContextMenu?: (day: CalendarDay, event: MouseEvent) => void;
}

/**
 * One calendar in one host. It keeps itself fresh: it subscribes to items, daily notes and settings
 * (`subscribeRepaints` decides how much each repaints), owns the category filter and the
 * note-mutating callbacks. A host calls `render()` after its own state changes (navigation,
 * paging, resize) and `cleanup()` when it closes. Construction and resize policy stay
 * with each host (ADR-0001).
 */
export class CalendarRenderer {
	private gridRenderer: GridRenderer;
	private barRenderer: BarRenderer;
	private nowIndicator: NowIndicator;
	private tooltip: Tooltip;
	private categoryChips: CategoryChips | null;
	/** A touch device's taps open these; null with a mouse. */
	private panels: TapPanels | null;
	private tagColorMap = new Map<string, TagHue>();
	private current: ResolvedRange | null = null;
	private app: App;
	private source: DataSource;
	private dailyNotes: DailyNotes;
	private getSettings: () => PluginSettings;
	private callbacks: CalendarRendererCallbacks;
	private unsubscribe: () => void;

	constructor(deps: CalendarDeps, private host: CalendarHost) {
		this.app = deps.app;
		this.source = deps.source;
		this.dailyNotes = deps.dailyNotes;
		this.getSettings = deps.getSettings;
		this.callbacks = {
			onDayDblClick: host.onDayDblClick,
			onDayContextMenu: host.onDayContextMenu,
			...createInteractions({
				app: deps.app,
				eventNotes: deps.eventNotes,
				getSettings: deps.getSettings,
			}),
		};
		const { container, categoriesEl } = host;
		this.gridRenderer = new GridRenderer(container);
		const panels = Platform.isMobile
			? new TapPanels(deps, {
				hiddenCategories: host.hiddenCategories,
				hueOf: (item) => hueOfCategory(this.tagColorMap, categoryOf(item)),
			})
			: null;
		this.panels = panels;
		this.barRenderer = new BarRenderer(deps.app, this.callbacks, panels ? (item) => panels.openItem(item) : undefined);
		this.nowIndicator = new NowIndicator();
		// Anchor tooltip to container's parent to avoid overflow-x clipping
		this.tooltip = new Tooltip(container.parentElement ?? container);
		this.categoryChips = categoriesEl
			? new CategoryChips(categoriesEl, this.tooltip, (tag) => {
				toggleCategory(host.hiddenCategories, tag);
				this.renderBars();
			})
			: null;
		this.unsubscribe = subscribeRepaints(
			{ items: deps.source, dailyNotes: deps.dailyNotes, settings: deps.settingsChanges },
			{ full: () => this.render(), bars: () => this.renderBars() },
		);
	}

	/** Full render from the host's current `config()`, then `afterRender`. */
	render(): void {
		const config = this.host.config();
		const range = resolveRange(config.range);
		this.current = range;
		const { dailyNoteColor, dailyNoteStyle, japaneseWeekdayLabels } = this.getSettings();
		const { panels } = this;
		// The hovered cell or bar is about to be replaced, so no mouseleave will come from it.
		this.tooltip.hide();

		const rowRefs = this.gridRenderer.render({
			range,
			dailyNoteAt: (day) => this.dailyNotes.get(day), dailyNoteColor, dailyNoteStyle, japaneseWeekdayLabels,
			callbacks: {
				onDayTap: panels ? (day) => panels.openDay(day) : undefined,
				onDayClick: (day) => {
					const file = this.dailyNotes.get(day);
					if (file) void this.app.workspace.openLinkText(file.path, "", false);
				},
				onDayDblClick: this.callbacks.onDayDblClick,
				onDayContextMenu: this.callbacks.onDayContextMenu,
			},
		});

		this.updateRowHeight(config.rowHeight);

		this.renderVisibleBars(rowRefs);

		this.nowIndicator.render(rowRefs, range);

		// A tap also fires mouseenter, so a tooltip would open under the panel.
		if (!panels) {
			this.tooltip.attach(this.gridRenderer.getContainer(), {
				bar: (el) => this.barRenderer.getBarInfo(el),
				day: (el) => this.gridRenderer.dayAt(el),
			});
		}

		this.host.afterRender?.();
	}

	/** Rebuild only bars and category chips for the last render()'s range; preserves the day-cell grid DOM. */
	private renderBars(): void {
		const rowRefs = this.gridRenderer.getRowRefs();
		if (!this.current || rowRefs.length === 0) return;

		for (const rowRef of rowRefs) rowRef.barsContainer.empty();

		this.renderVisibleBars(rowRefs);
	}

	/**
	 * Scan the range's items, refresh category chips (they count everything the range covers),
	 * and (re)paint the visible bars into rowRefs — shared tail of render() and renderBars().
	 */
	private renderVisibleBars(rowRefs: RowRef[]): void {
		if (!this.current) return;
		const range = this.current;
		const { hiddenCategories } = this.host;
		const { colorMap, iconMap } = this.getSettings();

		const allItems = this.source.items(range.first, range.last);
		const tagColorMap = buildTagColorMap(allItems, colorMap);
		this.tagColorMap = tagColorMap;
		this.categoryChips?.update(allItems, tagColorMap, hiddenCategories);

		const barLayout = range.layoutBars(visibleItems(allItems, hiddenCategories));
		this.barRenderer.render(rowRefs, barLayout, tagColorMap, iconMap);
	}

	/**
	 * Applies a row height by setting one CSS variable, with no rebuild. The density slider
	 * calls this on every input event, so folding it into render() would rebuild every day cell per tick.
	 */
	updateRowHeight(rowHeight: number): void {
		this.gridRenderer.getContainer().style.setProperty("--lc-row-min", `${rowHeight * 3}px`);
	}

	cleanup(): void {
		this.unsubscribe();
		this.barRenderer.cleanup();
		this.nowIndicator.cleanup();
		this.tooltip.cleanup();
	}
}
