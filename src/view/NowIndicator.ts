import type { RowRef } from "./GridRenderer";
import type { ResolvedRange } from "../utils/viewRange";
import { today, type CalendarDay } from "../utils/calendarDay";

/** How often to look for midnight. */
const ROLLOVER_CHECK_MS = 60_000;

export class NowIndicator {
	private markedElements: HTMLElement[] = [];
	private createdElements: HTMLElement[] = [];
	private intervalId: number | null = null;
	private rafId: number | null = null;
	private rowRefs: RowRef[] = [];
	private range: ResolvedRange | null = null;
	private lastDay: CalendarDay | null = null;

	render(rowRefs: RowRef[], range: ResolvedRange): void {
		this.rowRefs = rowRefs;
		this.range = range;

		// The DOM was rebuilt: drop marks on orphaned nodes and any paint still pending.
		if (this.rafId !== null) {
			cancelAnimationFrame(this.rafId);
			this.rafId = null;
		}
		this.clearMarks();

		// Runs even when the range lacks today: midnight can bring it in, as New Year does to a
		// calendar already showing the new year.
		this.intervalId ??= window.setInterval(() => {
			const now = today();
			if (now === this.lastDay) return;
			this.lastDay = now;
			this.clearMarks();
			this.markToday(now);
		}, ROLLOVER_CHECK_MS);

		this.lastDay = today();
		this.rafId = window.requestAnimationFrame(() => {
			this.rafId = null;
			this.clearMarks();
			this.markToday(today());
		});
	}

	private markToday(date: CalendarDay): void {
		const position = this.range?.locate(date);
		if (!position) return;
		const rowRef = this.rowRefs[position.row];
		if (!rowRef) return;

		const { column } = position;
		const daysGrid = rowRef.barsContainer.parentElement;
		if (!daysGrid) return;

		const cell = [...daysGrid.querySelectorAll<HTMLElement>(".lc-day-cell")]
			.find((el) => el.style.gridColumn === String(column + 1));
		if (!cell) return;

		const numSpan = cell.querySelector<HTMLElement>(".lc-day-num");
		if (numSpan) {
			numSpan.addClass("lc-today-circle");
			this.markedElements.push(numSpan);
		}

		const outline = daysGrid.createDiv({ cls: "lc-today-column" });
		// Percentages reflow with the grid on resize. Right while columns are equal: wide or narrow,
		// not just above the narrow point (view/CLAUDE.md).
		outline.style.left = `${(column / rowRef.totalCols) * 100}%`;
		outline.style.width = `${100 / rowRef.totalCols}%`;
		this.createdElements.push(outline);
	}

	private clearMarks(): void {
		for (const el of this.markedElements) {
			el.removeClass("lc-today-circle");
		}
		this.markedElements = [];

		for (const el of this.createdElements) {
			el.remove();
		}
		this.createdElements = [];
	}

	cleanup(): void {
		if (this.rafId !== null) {
			cancelAnimationFrame(this.rafId);
			this.rafId = null;
		}
		if (this.intervalId !== null) {
			window.clearInterval(this.intervalId);
			this.intervalId = null;
		}
		this.clearMarks();
		this.range = null;
	}
}
