import { setIcon } from "obsidian";
import type { CalendarItem } from "../types";
import { resolveLucideIconId } from "../lucide-icons";
import { categoryOf } from "../utils/category";

/** Draws the item's icon, else its tag's, in a new span; nothing when Obsidian can draw neither. */
export function drawItemIcon(parent: HTMLElement, item: CalendarItem, iconMap: Record<string, string>, cls: string): void {
	const iconId = resolveLucideIconId(item.icon, iconMap[categoryOf(item)]);
	if (iconId) setIcon(parent.createSpan({ cls }), iconId);
}
