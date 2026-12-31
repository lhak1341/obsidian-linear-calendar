export interface ChangeSource {
	onChange(cb: () => void): () => void;
}

export interface RepaintSources {
	items: ChangeSource;
	dailyNotes: ChangeSource;
	settings: ChangeSource;
}

export interface Repaints {
	full(): void;
	/** At least the bars and chips; the day cells need not change. */
	bars(): void;
}

/** An item change repaints bars only: day cells read daily notes and settings, never items. */
export function subscribeRepaints(sources: RepaintSources, repaint: Repaints): () => void {
	const unsubscribes = [
		sources.items.onChange(() => repaint.bars()),
		sources.dailyNotes.onChange(() => repaint.full()),
		sources.settings.onChange(() => repaint.full()),
	];
	return () => {
		for (const unsubscribe of unsubscribes) unsubscribe();
	};
}
