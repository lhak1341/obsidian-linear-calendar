import { getIcon, getIconIds } from "obsidian";
import lucideTags from "lucide-static/tags.json";

// Search words per icon (e.g. "flask-conical" -> ["lab", "chemistry", ...]), the data lucide.dev's
// own search runs on. Only the words are bundled: every drawing comes from the running Obsidian.
const LUCIDE_TAGS: Readonly<Record<string, readonly string[]>> = lucideTags;

const LUCIDE_PREFIX = "lucide-";

/**
 * The Lucide icons the running Obsidian has, by bare name in Obsidian's spelling. The `getIcon`
 * check drops ids another plugin added under Lucide's prefix: Obsidian lists those but cannot
 * draw them.
 */
export function lucideIconNames(): string[] {
	return getIconIds()
		.filter((id) => id.startsWith(LUCIDE_PREFIX) && getIcon(id))
		.map((id) => id.slice(LUCIDE_PREFIX.length));
}

/** Search words for a bare icon name, or [] if Lucide has none under that spelling. */
export function getLucideIconTags(name: string): readonly string[] {
	return LUCIDE_TAGS[name] ?? [];
}

/**
 * The id to call `setIcon` with for the first of `names` the running Obsidian can draw, or null
 * when it can draw none of them and the caller should draw nothing.
 */
export function resolveLucideIconId(...names: (string | undefined)[]): string | null {
	for (const name of names) {
		if (!name) continue;
		if (getIcon(LUCIDE_PREFIX + name)) return LUCIDE_PREFIX + name;
		if (getIcon(name)) return name;
	}
	return null;
}
