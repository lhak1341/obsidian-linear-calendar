import type { DataSource } from "../data/DataSource";
import type { CalendarItem, PluginSettings, TagHue } from "../types";
import { today } from "../utils/calendarDay";
import { buildTagColorMap } from "../utils/colorUtils";
import { dayListAround, resolveRange } from "../utils/viewRange";

/**
 * Everything the phone draws takes its hues from here, so a category of the day list's normal run
 * looks the same everywhere; one outside it with no chosen hue may differ from view to view.
 */
export function phoneHues(source: DataSource, settings: PluginSettings, items: readonly Pick<CalendarItem, "tags">[] = []): Map<string, TagHue> {
	const { first, last } = resolveRange(dayListAround(today()));
	return buildTagColorMap([...source.items(first, last), ...items], settings.colorMap);
}
