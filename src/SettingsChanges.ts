/**
 * Settings are mutated in place, so a save has to be announced: `LinearCalendarPlugin.saveSettings`
 * calls `notify()`, and the calendars repaint from `onChange`. Not debounced: saves are user-paced.
 */
export class SettingsChanges {
	private subscribers = new Set<() => void>();

	/** Calls `cb` after every settings save. Returns the unsubscribe. */
	onChange(cb: () => void): () => void {
		this.subscribers.add(cb);
		return () => { this.subscribers.delete(cb); };
	}

	notify(): void {
		for (const cb of [...this.subscribers]) cb();
	}
}
