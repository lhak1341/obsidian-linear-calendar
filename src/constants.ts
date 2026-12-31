import { DEFAULT_FONT_ROLE_SETTINGS } from "@lhak/style/obsidian-helpers/font-roles";
import type { Hue } from "@lhak/style";
import type { ColumnMapping, PluginSettings, TagHue } from "./types";

export const VIEW_TYPE_LINEAR_CALENDAR = "linear-calendar-view";

export const DEFAULT_MAPPING: ColumnMapping = {
	titleProp: "__filename__",
	startDateProp: "datestart",
	endDateProp: "dateend",
	iconProp: "icon",
	anniversaryProp: "anniversary",
	descriptionProp: "description",
	remindProp: "remindon",
};

export const DEFAULT_SETTINGS: PluginSettings = {
	defaultMapping: { ...DEFAULT_MAPPING },
	colorMap: {},
	iconMap: {},
	alignMode: "date",
	dailyNoteColor: null,
	dailyNoteStyle: "tint",
	newEventFolder: "",
	newEventDateFormat: "YYYY-MM-DD",
	newEventTemplate: "",
	...DEFAULT_FONT_ROLE_SETTINGS,
	japaneseWeekdayLabels: false,
};

/**
 * A copy of `HUES` in @lhak/style's token contract, which the package root does not export.
 * Automatic hues repeat past 8; names and icons tell repeats apart.
 */
export const HUE_ORDER = ["blue", "orange", "green", "purple", "cyan", "pink", "yellow", "red"] as const satisfies readonly Hue[];

// Every hue appears in HUE_ORDER: a hue the contract adds fails this line.
const _everyHue: Exclude<Hue, (typeof HUE_ORDER)[number]> extends never ? true : never = true;
void _everyHue;

/** The picker's choices. Only HUE_ORDER is assigned automatically. */
export const TAG_HUES = [...HUE_ORDER, "grey"] as const satisfies readonly TagHue[];

/** Resolves only under `.lk-root`. `--lc-grey` is defined, and explained, in `styles.src.css`. */
export function hueColour(hue: TagHue): string {
	return hue === "grey" ? "var(--lc-grey)" : `var(--lk-${hue})`;
}

export const MAX_WATERFALL_ROWS = 8;
