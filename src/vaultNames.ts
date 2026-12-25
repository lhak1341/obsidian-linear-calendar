import { getAllTags, type App } from "obsidian";

/** Names the vault already uses, for the settings tab's suggestions and warnings and the capture bar's categories. */
export interface VaultNames {
	/** Calendar tags any note carries (`linear-calendar/...`, no `#`), in any year. */
	calendarTags: Set<string>;
	/** Frontmatter keys any note uses, sorted. */
	properties: string[];
}

/** One pass over the vault's metadata cache. The settings tab reads it at most once per render, the capture bar when its category picker opens. */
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
