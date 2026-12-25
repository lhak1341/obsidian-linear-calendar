import { vi } from "vitest";
import type { EventNotes } from "../src/EventNotes";

/** An `EventNotes` that writes nothing, succeeds, and records what it was asked. */
export function fakeEventNotes() {
	return {
		create: vi.fn<EventNotes["create"]>(async () => true),
		update: vi.fn<EventNotes["update"]>(async () => true),
		move: vi.fn<EventNotes["move"]>(async () => true),
		promoteReminder: vi.fn<EventNotes["promoteReminder"]>(async () => true),
	};
}
