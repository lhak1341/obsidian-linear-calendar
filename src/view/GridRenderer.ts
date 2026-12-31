import { debounce } from "obsidian";
import type { TFile } from "obsidian";
import type { DailyNoteStyle } from "../types";
import type { CalendarDay } from "../utils/calendarDay";
import type { RangeCell, RangeRow, ResolvedRange } from "../utils/viewRange";
import { markDailyNote, weekdayLabel } from "./dayMarks";

export interface RowRef {
	/** Index into the range's rows; matches `DaySpan.row`. */
	row: number;
	barsContainer: HTMLElement;
	weekdayOffset: number;
	totalCols: number;
}

export interface GridRenderCallbacks {
	/** On a touch device: a tap on any day, in place of every other day gesture. */
	onDayTap?: (day: CalendarDay) => void;
	onDayClick: (day: CalendarDay) => void;
	onDayDblClick?: (day: CalendarDay) => void;
	onDayContextMenu?: (day: CalendarDay, event: MouseEvent) => void;
}

export interface GridRenderOptions {
	range: ResolvedRange;
	dailyNoteAt: (day: CalendarDay) => TFile | undefined;
	dailyNoteColor: string | null;
	dailyNoteStyle: DailyNoteStyle;
	japaneseWeekdayLabels: boolean;
	callbacks: GridRenderCallbacks;
}

export class GridRenderer {
	private containerEl: HTMLElement;
	private rowRefs: RowRef[] = [];
	private dayOfCell = new WeakMap<HTMLElement, CalendarDay>();
	private onDayTap?: (day: CalendarDay) => void;
	private onDayClick?: (day: CalendarDay) => void;
	private onDayDblClick?: (day: CalendarDay) => void;
	private onDayContextMenu?: (day: CalendarDay, event: MouseEvent) => void;

	// Set by each `render()`.
	private dailyNoteAt!: (day: CalendarDay) => TFile | undefined;
	private dailyNoteColor!: string | null;
	private dailyNoteStyle!: DailyNoteStyle;
	private japaneseWeekdayLabels!: boolean;

	constructor(parentEl: HTMLElement) {
		this.containerEl = parentEl.createDiv({ cls: "linear-calendar-grid" });
	}

	render(options: GridRenderOptions): RowRef[] {
		const { range, dailyNoteAt, dailyNoteColor, dailyNoteStyle, japaneseWeekdayLabels, callbacks } = options;

		this.dailyNoteAt = dailyNoteAt;
		this.dailyNoteColor = dailyNoteColor;
		this.dailyNoteStyle = dailyNoteStyle;
		this.japaneseWeekdayLabels = japaneseWeekdayLabels;

		this.onDayTap = callbacks.onDayTap;
		this.onDayClick = callbacks.onDayClick;
		this.onDayDblClick = callbacks.onDayDblClick;
		this.onDayContextMenu = callbacks.onDayContextMenu;

		this.rowRefs = this.renderRows(range.rows);
		return this.rowRefs;
	}

	private renderRows(rows: RangeRow[]): RowRef[] {
		this.containerEl.empty();

		return rows.map((range, row) => {
			const rowEl = this.containerEl.createDiv({ cls: "lc-month-row" });
			rowEl.createDiv({ cls: "lc-month-label", text: range.label });

			const daysGrid = rowEl.createDiv({ cls: "lc-days-grid" });
			daysGrid.style.gridTemplateColumns = `repeat(${range.columns}, minmax(var(--lc-col-min, auto), 1fr))`;

			for (const cell of range.cells) {
				const cellEl = daysGrid.createDiv({ cls: "lc-day-cell" });
				cellEl.style.gridColumn = `${cell.column + 1}`;
				this.populateDayCell(cellEl, cell);
				if (cell.tick) cellEl.addClass("lc-day-tick");
				if (cell.column === 0) cellEl.addClass("lc-day-first-column");
				if (cell.column === range.columns - 1) cellEl.addClass("lc-day-last-column");
				this.dayOfCell.set(cellEl, cell.date);
				if (cell.monthStart) {
					cellEl.addClass("lc-day-month-start");
					cellEl.querySelector(".lc-day-num")?.setText(`${cell.month + 1}/1`);
				}
			}
			for (const column of range.emptyColumns) {
				const cellEl = daysGrid.createDiv({ cls: "lc-day-cell" });
				cellEl.style.gridColumn = `${column + 1}`;
				cellEl.addClass("lc-day-empty");
			}

			const barsContainer = daysGrid.createDiv({ cls: "lc-bars-container" });
			return { row, barsContainer, weekdayOffset: range.weekdayOffset, totalCols: range.columns };
		});
	}

	private populateDayCell(cellEl: HTMLElement, { date, dayOfMonth, weekday: dow }: RangeCell): void {
		if (dow === 0 || dow === 6) cellEl.addClass("lc-day-weekend");

		const hasDailyNote = this.dailyNoteAt(date) !== undefined;
		if (hasDailyNote) cellEl.addClass("lc-has-daily-note");

		cellEl.createSpan({ cls: "lc-day-num", text: String(dayOfMonth) });
		cellEl.createSpan({ cls: "lc-day-weekday", text: weekdayLabel(dow, this.japaneseWeekdayLabels) });

		this.attachCellHandlers(cellEl, date, hasDailyNote);
	}

	private attachCellHandlers(cellEl: HTMLElement, day: CalendarDay, hasDailyNote: boolean): void {
		if (hasDailyNote) markDailyNote(cellEl, this.dailyNoteStyle, this.dailyNoteColor);

		const { onDayTap } = this;
		if (onDayTap) {
			cellEl.addEventListener("click", () => onDayTap(day));
			// Obsidian turns a long press into a contextmenu; a touch device has no day menu.
			cellEl.addEventListener("contextmenu", (event) => event.preventDefault());
			return;
		}

		if (hasDailyNote) {
			// A following dblclick cancels this, so the note opens only when 220ms pass without one.
			const singleClickDebounced = debounce(
				() => this.onDayClick?.(day),
				220,
				true,
			);
			cellEl.addEventListener("click", () => singleClickDebounced());
			cellEl.addEventListener("dblclick", () => {
				singleClickDebounced.cancel();
				this.onDayDblClick?.(day);
			});
		} else {
			cellEl.addEventListener("dblclick", () => {
				this.onDayDblClick?.(day);
			});
		}

		cellEl.addEventListener("contextmenu", (event: MouseEvent) => {
			event.preventDefault();
			this.onDayContextMenu?.(day, event);
		});
	}

	getContainer(): HTMLElement {
		return this.containerEl;
	}

	/** The day a `.lc-day-cell` stands for; undefined for a blank cell. */
	dayAt(cellEl: HTMLElement): CalendarDay | undefined {
		return this.dayOfCell.get(cellEl);
	}

	getRowRefs(): RowRef[] {
		return this.rowRefs;
	}
}
