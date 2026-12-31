import { moment, normalizePath } from "obsidian";
import { toLocalDate, type CalendarDay } from "./calendarDay";

export interface EventNoteConfig {
	/** `newEventFolder`; empty = vault root. */
	folder: string;
	/** `newEventDateFormat` (moment format); empty = `YYYY-MM-DD`. */
	format: string;
}

/** Reads the config off settings (at call time — settings are mutable). */
export function eventNoteConfig(settings: { newEventFolder: string; newEventDateFormat: string }): EventNoteConfig {
	return { folder: settings.newEventFolder, format: settings.newEventDateFormat };
}

const DEFAULT_FORMAT = "YYYY-MM-DD";

/** The date part of an event note's name, per `cfg.format`. */
export function datePrefix(date: CalendarDay, cfg: EventNoteConfig): string {
	return (moment as unknown as (d: Date) => { format(f: string): string })(toLocalDate(date)).format(cfg.format || DEFAULT_FORMAT);
}

/** Event note name without extension: `"{datePrefix} {title}"`. Filename-hostile characters become `-`; a blank title becomes "Untitled". */
export function fileBaseName(date: CalendarDay, title: string | undefined, cfg: EventNoteConfig): string {
	const trimmed = title?.trim();
	const safeTitle = trimmed ? trimmed.replace(/[\\/:*?"<>|]/g, "-") : "Untitled";
	return `${datePrefix(date, cfg)} ${safeTitle}`;
}

/** Whether the note at `filePath` sits directly in the event folder (no subfolders). `""` and `"/"` both mean the vault root. */
export function isEventNotePath(filePath: string, cfg: EventNoteConfig): boolean {
	const slash = filePath.lastIndexOf("/");
	const dirPath = slash < 0 ? "" : filePath.slice(0, slash);
	return normalizePath(dirPath || "/") === normalizePath(cfg.folder || "/");
}

/** Whether `basename` starts with `date`'s prefix followed by a space, as `fileBaseName` writes it. */
export function hasDatePrefix(basename: string, date: CalendarDay, cfg: EventNoteConfig): boolean {
	return basename.startsWith(`${datePrefix(date, cfg)} `);
}

/** `basename` without `date`'s prefix and the space after it; unchanged if it doesn't start with one. */
export function stripDatePrefix(basename: string, date: CalendarDay, cfg: EventNoteConfig): string {
	return hasDatePrefix(basename, date, cfg) ? basename.slice(datePrefix(date, cfg).length + 1) : basename;
}

/** `"{base}.{extension}"`, or the first `"{base} {n}.{extension}"` that `exists` does not report taken. `own` (a path the caller already holds) counts as free. */
export function freePath(base: string, extension: string, exists: (path: string) => boolean, own?: string): string {
	let path = normalizePath(`${base}.${extension}`);
	for (let n = 1; path !== own && exists(path); n++) {
		path = normalizePath(`${base} ${n}.${extension}`);
	}
	return path;
}

/** Where a new event note goes: in the event folder, under the first free name. */
export function newNotePath(date: CalendarDay, title: string | undefined, cfg: EventNoteConfig, exists: (path: string) => boolean): string {
	const name = fileBaseName(date, title, cfg);
	return freePath(cfg.folder ? `${cfg.folder}/${name}` : name, "md", exists);
}
