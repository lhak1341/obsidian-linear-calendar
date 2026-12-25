import { setIcon } from "obsidian";
import { applyFontRoles } from "@lhak/style/obsidian-helpers/font-roles";
import { hueColour } from "../constants";
import { moveAnniversarySwitch, remindShortcutOf, unreadableMessage, type EventFormState } from "../eventForm";
import type { UnreadableValues } from "../eventFields";
import { isTitleFixed, openFormState, submitForm } from "../eventFormNote";
import { resolveLucideIconId } from "../lucide-icons";
import type { EventFormDeps } from "../openEventForm";
import type { PluginSettings, TagHue } from "../types";
import { today, type CalendarDay } from "../utils/calendarDay";
import { UNCATEGORIZED, categoryLabel } from "../utils/category";
import { hueOfCategory } from "../utils/colorUtils";
import { tagChips } from "../utils/tagChips";
import { readVaultNames } from "../vaultNames";
import { categoryPicker, dateText, datePicker, descriptionPicker, iconPicker, remindPicker, type Picker, type PickerHost } from "./capturePickers";
import { phoneHues } from "./phoneHues";

/** One chip under the title. */
interface Chip {
	/** What it sets: its text while unset, and always the start of its accessible name. */
	name: string;
	/** The value it shows, or "" while unset. */
	value: () => string;
	icon: () => string;
	/** Absent on a chip that is a switch. */
	picker?: Picker;
	el: HTMLElement;
	iconEl: HTMLElement;
	textEl: HTMLElement;
}

/** The fields that may hold what the form can't show, in the chips' order after the title. */
const UNREADABLE_FIELDS: readonly (keyof UnreadableValues)[] = ["title", "icon", "description", "dateEnd", "remindOn", "anniversary"];

/**
 * The create and edit form on a phone: a bar on top of the keyboard, with the title and
 * Create/Save on one line and a row of chips under it, over the calendar. A chip swaps the keyboard
 * for its field's picker (`capturePickers.ts`); the title brings the keyboard back. Open it with
 * `openEventForm`.
 *
 * It hangs off the body, not an Obsidian `Modal`: a modal closes on any tap outside, and this one
 * must not drop what was typed.
 */
export class CaptureBar {
	private form: EventFormState;
	private readonly runHues: Map<string, TagHue>;
	private readVault: { tags: Set<string>; hues: Map<string, TagHue> } | null = null;
	private rootEl!: HTMLElement;
	private messagesEl!: HTMLElement;
	private pickerEl!: HTMLElement;
	private chips: Chip[] = [];
	/** The chip whose picker is open. */
	private picking: Chip | null = null;
	private readonly pickerHost: PickerHost;

	constructor(private deps: EventFormDeps, day: CalendarDay = today(), private editFilePath?: string) {
		this.form = openFormState(deps.app, this.settings, day, editFilePath);
		this.runHues = phoneHues(deps.source, this.settings);

		this.pickerHost = {
			source: deps.source,
			getSettings: deps.getSettings,
			categories: () => this.categories(),
			colourOf: (tag) => this.colourOf(tag),
			form: () => this.form,
			change: (form) => this.change(form),
			close: () => this.closePicker(),
		};
	}

	private get settings(): PluginSettings {
		return this.deps.getSettings();
	}

	/** Every calendar tag in the vault, and the hues with those tags' joined. A pass over the vault: read once, when first needed. */
	private vault(): { tags: Set<string>; hues: Map<string, TagHue> } {
		if (!this.readVault) {
			const tags = readVaultNames(this.deps.app).calendarTags;
			this.readVault = { tags, hues: phoneHues(this.deps.source, this.settings, [...tags].sort().map((tag) => ({ tags: [tag] }))) };
		}
		return this.readVault;
	}

	/** Every category, also one only another year's notes use. */
	private categories(): string[] {
		const { colorMap, iconMap } = this.settings;
		const { tags, hues } = this.vault();
		return tagChips(hues, colorMap, iconMap, tags)
			.map(({ tag }) => tag)
			.filter((tag) => tag !== UNCATEGORIZED);
	}

	private colourOf(category: string): string {
		const hue = this.settings.colorMap[category] ?? this.runHues.get(category);
		return hueColour(hue ?? hueOfCategory(this.vault().hues, category));
	}

	open(): void {
		const { settings, editFilePath } = this;
		// lk-root: the hues resolve only under it, and the body has none.
		// data-ignore-swipe keeps Obsidian's sidebar swipe off the row of chips.
		const root = activeDocument.body.createDiv({
			cls: "lc-capture lk-root",
			attr: { role: "dialog", "aria-modal": "true", "aria-label": editFilePath ? "Edit event" : "Create event", "data-ignore-swipe": "true" },
		});
		this.rootEl = root;
		applyFontRoles(root, settings);
		root.createDiv({ cls: "lc-capture-outside" }).addEventListener("click", () => this.tapOutside());

		const card = root.createDiv({ cls: "lc-capture-card" });
		// A press on a button must not take focus from a field: the keyboard would drop, the bar
		// would move with it, and the tap would land beside the button.
		card.addEventListener("mousedown", (evt) => {
			if (!(evt.target instanceof HTMLInputElement || evt.target instanceof HTMLTextAreaElement)) evt.preventDefault();
		});
		root.addEventListener("keydown", (evt) => this.onKey(evt));

		const line = card.createDiv({ cls: "lc-capture-line" });
		const closeBtn = line.createEl("button", { cls: "lc-capture-close clickable-icon", attr: { "aria-label": "Close" } });
		setIcon(closeBtn, "x");
		closeBtn.addEventListener("click", () => this.close());
		const titleEl = isTitleFixed(settings, editFilePath) ? null : this.addTitleField(line);
		if (!titleEl) line.createEl("h2", { cls: "lc-capture-title", text: this.form.title });
		const submitBtn = line.createEl("button", { cls: "lc-capture-submit", text: editFilePath ? "Save" : "Create" });
		submitBtn.addEventListener("click", () => this.submit());

		this.addChips(card.createDiv({ cls: "lc-capture-chips" }));
		this.messagesEl = card.createDiv({ cls: "lc-capture-messages" });
		this.pickerEl = card.createDiv({ cls: "lc-capture-picker lc-hidden" });
		this.refresh();

		// Now, not in a timeout: iOS raises the keyboard only for a focus made inside the tap.
		if (!editFilePath) titleEl?.focus({ preventScroll: true });
	}

	private close(): void {
		// Blurred first, so the keyboard goes with the bar.
		const { activeElement } = activeDocument;
		if (activeElement instanceof HTMLElement && this.rootEl.contains(activeElement)) activeElement.blur();
		this.rootEl.remove();
	}

	private submit(): void {
		if (submitForm(this.form, this.deps.eventNotes, this.settings, this.editFilePath)) this.close();
	}

	/** Never drops a title or an edit: only × does that. */
	private tapOutside(): void {
		if (this.picking) this.closePicker();
		else if (!this.editFilePath && !this.form.title.trim()) this.close();
	}

	private onKey(evt: KeyboardEvent): void {
		if (evt.isComposing) return;
		if (evt.key === "Escape") {
			evt.stopPropagation();
			this.tapOutside();
		} else if (evt.key === "Enter" && evt.target instanceof HTMLInputElement) {
			evt.preventDefault();
			// Enter in the icon search is the keyboard's "search" key.
			if (!evt.target.hasClass("lc-capture-search")) this.submit();
		}
	}

	private addTitleField(parent: HTMLElement): HTMLInputElement {
		const input = parent.createEl("input", {
			cls: "lc-capture-title",
			attr: { type: "text", placeholder: "Title", "aria-label": "Title", enterkeyhint: "done", autocapitalize: "sentences", autocomplete: "off" },
		});
		input.value = this.form.title;
		input.addEventListener("input", () => this.change({ ...this.form, title: input.value }));
		input.addEventListener("focus", () => this.closePicker());
		return input;
	}

	private addChips(row: HTMLElement): void {
		const { defaultMapping, iconMap } = this.settings;
		const add = (chip: Pick<Chip, "name" | "value" | "icon" | "picker">, onTap?: () => void): void => {
			const el = row.createEl("button", { cls: "lc-capture-chip" });
			const added: Chip = { ...chip, el, iconEl: el.createSpan({ cls: "lc-capture-icon" }), textEl: el.createSpan({ cls: "lc-capture-chip-text" }) };
			el.addEventListener("click", onTap ?? (() => this.togglePicker(added)));
			this.chips.push(added);
		};

		add({ name: "Date", value: () => this.spanText(), icon: () => "calendar", picker: datePicker });
		add({
			name: "Category",
			value: () => (this.form.tag ? categoryLabel(this.form.tag) : ""),
			icon: () => resolveLucideIconId(iconMap[this.form.tag]) ?? "tag",
			picker: categoryPicker,
		});
		add({ name: "Icon", value: () => this.form.icon.replace(/^lucide-/, ""), icon: () => resolveLucideIconId(this.form.icon) ?? "smile", picker: iconPicker });
		if (defaultMapping.descriptionProp) {
			add({ name: "Description", value: () => this.form.description.trim(), icon: () => "text", picker: descriptionPicker });
		}
		if (defaultMapping.remindProp) {
			add({ name: "Remind me", value: () => this.remindText(), icon: () => "bell", picker: remindPicker });
		}
		if (defaultMapping.anniversaryProp) {
			add(
				{ name: "Repeat yearly", value: () => (this.form.anniversary ? "Every year" : ""), icon: () => "repeat" },
				() => this.change(moveAnniversarySwitch(this.form, !this.form.anniversary)),
			);
		}
	}

	private spanText(): string {
		const { dateStr, dateEndStr } = this.form;
		return dateEndStr && dateEndStr !== dateStr ? `${dateText(dateStr)} → ${dateText(dateEndStr)}` : dateText(dateStr);
	}

	private remindText(): string {
		const { remindEnabled, remindStr } = this.form;
		if (!remindEnabled) return "";
		// Without a date the chip stays unset: nothing would be saved.
		return remindShortcutOf(this.form)?.label ?? dateText(remindStr);
	}

	private change(form: EventFormState): void {
		this.form = form;
		this.refresh();
	}

	private togglePicker(chip: Chip): void {
		if (this.picking === chip) {
			this.closePicker();
			return;
		}
		const { activeElement } = activeDocument;
		if (activeElement instanceof HTMLElement) activeElement.blur();
		this.picking = chip;
		this.pickerEl.empty();
		this.pickerEl.removeClass("lc-hidden");
		this.refresh();
		chip.picker?.(this.pickerEl, this.pickerHost);
	}

	private closePicker(): void {
		if (!this.picking) return;
		this.picking = null;
		this.pickerEl.empty();
		this.pickerEl.addClass("lc-hidden");
		this.refresh();
	}

	/** Brings the chips and the messages in line with the form. An open picker redraws itself. */
	private refresh(): void {
		for (const chip of this.chips) {
			const { name, el, iconEl, textEl, picker } = chip;
			const value = chip.value();
			setIcon(iconEl, chip.icon());
			textEl.setText(value || name);
			el.toggleClass("lc-capture-chip-set", value !== "");
			if (picker) {
				el.setAttr("aria-label", value ? `${name}: ${value}` : name);
				el.setAttr("aria-expanded", String(chip === this.picking));
			} else {
				el.setAttr("aria-label", name);
				el.setAttr("role", "switch");
				el.setAttr("aria-checked", String(value !== ""));
			}
			if (picker === categoryPicker) {
				el.toggleClass("lc-capture-chip-hued", value !== "");
				if (value) el.style.setProperty("--lc-hue", this.colourOf(this.form.tag));
			}
		}

		this.messagesEl.empty();
		for (const field of UNREADABLE_FIELDS) {
			const message = unreadableMessage(this.form, field);
			if (message !== null) this.messagesEl.createEl("p", { text: message });
		}
	}
}
