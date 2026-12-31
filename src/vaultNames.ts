import { getAllTags, type App } from "obsidian";

export interface VaultNames {
	/** Calendar tags any note carries (`linear-calendar/...`, no `#`), in any year. */
	calendarTags: Set<string>;
	/** Frontmatter keys any note uses, sorted. */
	properties: string[];
}

/** One pass over the vault's metadata cache: call it only when the names are needed, and keep the result. */
export function readVaultNames(app: App): VaultNames {
	const calendarTags = new Set<string>();
	const properties = new Set<string>();
	for (const file of app.vault.getMarkdownFiles()) {
		const cache = app.metadataCache.getFileCache(file);
		if (!cache) continue;
		for (const key of Object.keys(cache.frontmatter ?? {})) properties.add(key);
		for (const tag of getAllTags(cache) ?? []) {
			if (tag.startsWith("#linear-calendar/")) calendarTags.add(tag.slice(1));
		}
	}
	return { calendarTags, properties: [...properties].sort((a, b) => a.localeCompare(b)) };
}
