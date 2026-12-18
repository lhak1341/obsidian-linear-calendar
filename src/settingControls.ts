import type { AlignMode, ColumnMapping, DailyNoteStyle, PluginSettings } from "./types";

/** `titleProp`'s value when the bar label is the note's file name, not a property. */
export const FILENAME_TITLE = "__filename__";

/**
 * The keys of the settings tab's `control` rows, which Obsidian passes to
 * `getControlValue`/`setControlValue`. Most name a top-level setting; `barLabel` is
 * `defaultMapping.titleProp` read as `"file"` or `"property"`.
 */
const CONTROL_KEYS = [
	"alignMode",
	"japaneseWeekdayLabels",
	"dailyNoteStyle",
	"newEventFolder",
	"newEventTemplate",
	"barLabel",
	"fontHeading",
	"fontHeadingCustom",
	"fontBody",
	"fontBodyCustom",
	"fontMono",
	"fontMonoCustom",
] as const;
export type ControlKey = (typeof CONTROL_KEYS)[number];

/** Font source keys: a change shows or hides the matching custom family row. */
export const FONT_SOURCE_KEYS: readonly string[] = ["fontHeading", "fontBody", "fontMono"];

function controlKey(key: string): ControlKey {
	const known = CONTROL_KEYS.find((k) => k === key);
	// A typo in a definition would otherwise read undefined and write a stray key.
	if (!known) throw new Error(`Linear Calendar: unknown settings control "${key}"`);
	return known;
}

/** The value a control row shows. Throws on a key no row has. */
export function readControl(settings: PluginSettings, key: string): unknown {
	const k = controlKey(key);
	if (k === "barLabel") return settings.defaultMapping.titleProp === FILENAME_TITLE ? "file" : "property";
	return settings[k];
}

/** Writes a control row's new value into `settings`; text is stored trimmed. Throws on a key no row has. */
export function writeControl(settings: PluginSettings, key: string, value: unknown): void {
	const k = controlKey(key);
	switch (k) {
		case "barLabel":
			// Back to "title" on every switch to a property, as the dropdown always did.
			settings.defaultMapping.titleProp = value === "file" ? FILENAME_TITLE : "title";
			return;
		case "alignMode":
			settings.alignMode = value as AlignMode;
			return;
		case "dailyNoteStyle":
			settings.dailyNoteStyle = value as DailyNoteStyle;
			return;
		case "japaneseWeekdayLabels":
			settings.japaneseWeekdayLabels = value === true;
			return;
		case "fontHeading":
		case "fontBody":
		case "fontMono":
			settings[k] = value as PluginSettings[typeof k];
			return;
		default:
			settings[k] = typeof value === "string" ? value.trim() : "";
	}
}

type PropertyKey = Exclude<keyof ColumnMapping, "titleProp"> | "titleProp";

/**
 * The frontmatter-property rows, in order. Each saves the typed key, or `fallback` when the
 * field is emptied (the description's is empty: no description line).
 */
export const PROPERTY_ROWS: { key: PropertyKey; name: string; desc: string; fallback: string }[] = [
	{ key: "titleProp", name: "Label property", desc: "The property whose value labels the bar.", fallback: "title" },
	{ key: "startDateProp", name: "Start date", desc: "The day an event starts.", fallback: "datestart" },
	{ key: "endDateProp", name: "End date", desc: "The day it ends. Events without one last a single day.", fallback: "dateend" },
	{ key: "iconProp", name: "Icon", desc: "A Lucide icon name, drawn on the bar.", fallback: "icon" },
	{ key: "anniversaryProp", name: "Anniversary", desc: "When true, the event repeats on its date every year, drawn with a dashed border.", fallback: "anniversary" },
	{ key: "remindProp", name: "Reminder", desc: "A later date. The note shows a ghost bar there; click it to start a new note on that day.", fallback: "remindon" },
	{ key: "descriptionProp", name: "Description", desc: "The tooltip's third line. Empty hides it.", fallback: "" },
];

/** What a property field shows: the saved key, blank for the label while it is the file name. */
export function readProperty(settings: PluginSettings, key: PropertyKey): string {
	const value = settings.defaultMapping[key];
	return key === "titleProp" && value === FILENAME_TITLE ? "" : value;
}

/** Saves a typed property key, trimmed, or the row's fallback when it is empty. */
export function writeProperty(settings: PluginSettings, key: PropertyKey, typed: string): void {
	const row = PROPERTY_ROWS.find((r) => r.key === key);
	if (!row) throw new Error(`Linear Calendar: unknown property row "${key}"`);
	settings.defaultMapping[key] = typed.trim() || row.fallback;
}
