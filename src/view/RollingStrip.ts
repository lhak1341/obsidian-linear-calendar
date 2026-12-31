import { addDays, toLocalDate, today, type CalendarDay } from "../utils/calendarDay";
import { windowEnd, type DayWindow } from "../utils/viewRange";
import { CalendarRenderer, type CalendarDeps, type RenderConfig } from "./CalendarRenderer";

export interface RollingStripHandle {
	next(): void;
	prev(): void;
	today(): void;
	destroy(): void;
}

const WINDOW_DAYS = 30;
/** How often to look for midnight. A host can stay open for days, and nothing else repaints an idle strip. */
const ROLLOVER_CHECK_MS = 60_000;

/**
 * A calendar for cross-plugin embeds (`obsidian-lhak-dashboard`), with its own resize policy
 * (ADR-0001). Paging keeps its distance from today, so a paged window still moves on at midnight.
 */
export class RollingStrip implements RollingStripHandle {
	private pageOffset = 0;
	private renderedDay: CalendarDay | null = null;
	private shown!: DayWindow;
	private renderer: CalendarRenderer;
	private resizeObserver: ResizeObserver;
	private rolloverTimer: number;

	/**
	 * `onRangeChange` fires after every full render (mount, paging, midnight, resize, a daily-note
	 * or settings change), not after an item change or a category toggle: those repaint bars only
	 * and cannot move the window. It passes local-midnight `Date`s, not `CalendarDay`s, because that
	 * is what the dashboard expects.
	 */
	constructor(
		deps: CalendarDeps,
		private container: HTMLElement,
		categoriesEl: HTMLElement,
		private onRangeChange?: (start: Date, end: Date) => void,
	) {
		// Embedded mode: styles.src.css lays the strip out to the host's width under this class.
		container.addClass("lc-embedded");
		this.renderer = new CalendarRenderer(deps, {
			container,
			categoriesEl,
			config: () => this.renderConfig(),
			hiddenCategories: new Set<string>(),
			afterRender: () => this.onRangeChange?.(toLocalDate(this.shown.start), toLocalDate(windowEnd(this.shown))),
		});

		this.render();

		let lastWidth = container.offsetWidth;
		this.resizeObserver = new ResizeObserver(() => {
			const w = container.offsetWidth;
			if (w !== lastWidth && w > 0) {
				lastWidth = w;
				this.render();
			}
		});
		this.resizeObserver.observe(container);

		this.rolloverTimer = window.setInterval(() => {
			if (today() !== this.renderedDay) this.render();
		}, ROLLOVER_CHECK_MS);
	}

	next(): void {
		this.pageOffset += WINDOW_DAYS;
		this.render();
	}

	prev(): void {
		this.pageOffset -= WINDOW_DAYS;
		this.render();
	}

	today(): void {
		this.pageOffset = 0;
		this.render();
	}

	destroy(): void {
		window.clearInterval(this.rolloverTimer);
		this.renderer.cleanup();
		this.resizeObserver.disconnect();
		this.container.removeClass("lc-embedded");
	}

	private render(): void {
		this.renderer.render();
	}

	/** Records the window it drew, for `afterRender` and the midnight check. */
	private renderConfig(): RenderConfig {
		this.renderedDay = today();
		this.shown = { start: addDays(this.renderedDay, this.pageOffset), days: WINDOW_DAYS };
		return { range: { kind: "window", ...this.shown }, rowHeight: 0 };
	}
}
