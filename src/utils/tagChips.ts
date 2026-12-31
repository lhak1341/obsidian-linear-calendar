import type { TagHue } from "../types";
import { UNCATEGORIZED } from "./category";

const PREFIX = "linear-calendar/";

export interface TagChip {
	tag: string;
	/** The hue it paints with: the chosen one, else its automatic one; null when it has neither. */
	hue: TagHue | null;
	/** True when the hue is chosen (`colorMap`), false when it is automatic. */
	chosen: boolean;
	/** True when some note uses the tag, and always for uncategorized; Remove is offered only when false. */
	inNotes: boolean;
}

/**
 * The categories in `autoMap`, in its order, then tags that only have settings: one that no note
 * uses must still be listed in the settings tab, or it could not be removed.
 */
export function tagChips(
	autoMap: Map<string, TagHue>,
	colorMap: Record<string, TagHue>,
	iconMap: Record<string, string>,
	vaultTags: ReadonlySet<string>,
): TagChip[] {
	const tags = [...new Set([...autoMap.keys(), ...Object.keys(colorMap), ...Object.keys(iconMap)])];
	return tags.map((tag) => ({
		tag,
		hue: colorMap[tag] ?? autoMap.get(tag) ?? null,
		chosen: tag in colorMap,
		inNotes: tag === UNCATEGORIZED || vaultTags.has(tag),
	}));
}

/**
 * A typed tag name as a full calendar tag: `work`, `#work` and `linear-calendar/work` all give
 * `linear-calendar/work`. Null when nothing is left, or when it holds whitespace (tags cannot).
 */
export function subtagFromInput(input: string): string | null {
	const name = input.trim().replace(/^#/, "");
	const sub = name.startsWith(PREFIX) ? name.slice(PREFIX.length) : name;
	if (!sub || /\s/.test(sub)) return null;
	return PREFIX + sub;
}
