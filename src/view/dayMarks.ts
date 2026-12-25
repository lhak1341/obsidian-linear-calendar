import type { DailyNoteStyle } from "../types";

const WEEKDAY_ABBR = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const WEEKDAY_KANJI = ["日", "月", "火", "水", "木", "金", "土"];

/** `weekday` 0 = Sunday. */
export function weekdayLabel(weekday: number, japanese: boolean): string {
	return (japanese ? WEEKDAY_KANJI : WEEKDAY_ABBR)[weekday];
}

function computeTint(color: string | null, hover: boolean): string {
	const pct = hover ? 22 : 12;
	if (!color) return `color-mix(in srgb, var(--lk-accent) ${pct}%, transparent)`;
	const r = parseInt(color.slice(1, 3), 16);
	const g = parseInt(color.slice(3, 5), 16);
	const b = parseInt(color.slice(5, 7), 16);
	return `rgba(${r}, ${g}, ${b}, ${hover ? 0.25 : 0.15})`;
}

/** Marks a day's element as having a daily note, in the settings' style; `color` null = the accent. */
export function markDailyNote(el: HTMLElement, style: DailyNoteStyle, color: string | null): void {
	if (style === "tint") {
		el.addClass("lc-daily-tint");
		el.style.setProperty("--lc-daily-tint", computeTint(color, false));
		el.style.setProperty("--lc-daily-tint-hover", computeTint(color, true));
	} else {
		el.addClass("lc-daily-border-top");
		el.style.setProperty("--lc-daily-color", color ?? "var(--lk-accent)");
	}
}
