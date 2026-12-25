import { App, PluginSettingTab, setIcon, setTooltip, type SettingDefinitionItem, type SettingDefinitionRender } from "obsidian";
import { fontRoleDefinitions } from "@lhak/style/obsidian-helpers";
import type LinearCalendarPlugin from "./main";
import { HUE_ORDER, TAG_HUES, hueColour } from "./constants";
import { buildTagColorMap, rgbToHex } from "./utils/colorUtils";
import { categoryLabel } from "./utils/category";
import { subtagFromInput, tagChips, type TagChip } from "./utils/tagChips";
import type { TagHue } from "./types";
import { IconField } from "./IconField";
import { ListSuggest } from "./ListSuggest";
import { TagPopover } from "./TagPopover";
import { readVaultNames, type VaultNames } from "./vaultNames";
import { resolveLucideIconId } from "./lucide-icons";
import { today, yearOf } from "./utils/calendarDay";
import { datePrefix } from "./utils/eventNotePath";
import { FILENAME_TITLE, FONT_SOURCE_KEYS, PROPERTY_ROWS, readControl, readProperty, writeControl, writeProperty } from "./settingControls";

type AppWithPlugins = App & { plugins?: { enabledPlugins?: Set<string> } };

/**
 * The settings tab, declared as definitions (Obsidian 1.13), so Obsidian renders the rows and
 * finds them in its settings search. `control` rows read and write through `settingControls.ts`;
 * a row with live feedback or its own widgets (tag chips, highlight colour, date format,
 * property fields with a suggester) is a `render` row that saves itself.
 */
export class LinearCalendarSettingTab extends PluginSettingTab {
	plugin: LinearCalendarPlugin;
	/** The open tag editor, closed when the rows rebuild and when the tab hides. */
	private popover: TagPopover | null = null;

	constructor(app: App, plugin: LinearCalendarPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	override getControlValue(key: string): unknown {
		return readControl(this.plugin.settings, key);
	}

	/** Saves through `saveSettings`, which repaints open calendars; the default write would not. */
	override async setControlValue(key: string, value: unknown): Promise<void> {
		writeControl(this.plugin.settings, key, value);
		await this.plugin.saveSettings();
		// The label property field shows the reset value, so it is rebuilt, not just shown.
		if (key === "barLabel") this.rebuild();
		else if (FONT_SOURCE_KEYS.includes(key)) this.refreshDomState();
	}

	hide(): void {
		this.popover?.close();
	}

	/**
	 * Rebuilds the rows where the user is. Rebuilding empties the tab first, which collapses its
	 * scroll container and clamps its scroll to the top, so the position is read before and
	 * restored after. Never from a text field's keystroke: the rebuilt field comes back empty.
	 */
	private rebuild(): void {
		const scroller = scrollingAncestor(this.containerEl);
		const top = scroller?.scrollTop ?? 0;
		this.update();
		if (scroller) scroller.scrollTop = top;
	}

	private async save(): Promise<void> {
		await this.plugin.saveSettings();
	}

	/** Sections in the order they are used: tags most, then looks, then once-set options. */
	override getSettingDefinitions(): SettingDefinitionItem[] {
		const settings = () => this.plugin.settings;
		// One metadata-cache pass, on the first row that needs it: never when Obsidian builds
		// these definitions at load to index them for search.
		let names: VaultNames | null = null;
		const vaultNames = () => (names ??= readVaultNames(this.app));
		const font = (role: "heading" | "body" | "mono", name: string, desc: string) =>
			fontRoleDefinitions({ role, name, desc, defaultLabel: "Calendar default (theme fonts)", settings });

		return [
			{ type: "group", heading: "Tag hues", items: [this.tagRow(vaultNames)] },
			{
				type: "group",
				heading: "Appearance",
				items: [
					{
						name: "Column alignment",
						desc: "Line months up by date (day 1 under day 1) or by weekday.",
						control: { type: "dropdown", key: "alignMode", options: { date: "Date (1–31)", weekday: "Weekday" } },
					},
					...font("heading", "Heading font", "The toolbar, event names on bars and the tooltip title."),
					...font("body", "Body font", "Tooltip descriptions."),
					...font("mono", "Monospace font", "Not used by the calendar yet."),
					{
						name: "Japanese weekday labels",
						desc: "Show weekdays as single kanji (日 月 火 水 木 金 土).",
						aliases: ["kanji"],
						control: { type: "toggle", key: "japaneseWeekdayLabels" },
					},
				],
			},
			{
				type: "group",
				heading: "Daily notes",
				items: [
					this.highlightRow(),
					{
						name: "Indicator style",
						desc: "How a day with a daily note is marked.",
						control: { type: "dropdown", key: "dailyNoteStyle", options: { tint: "Background tint", "border-top": "Top edge line" } },
					},
				],
			},
			{
				type: "group",
				heading: "New event",
				items: [
					{
						name: "Folder",
						desc: "Where right-click creates new event notes. Empty means the vault root.",
						control: { type: "folder", key: "newEventFolder", placeholder: "Vault root" },
					},
					this.dateFormatRow(),
					{
						name: "Template",
						desc: this.templateDesc(),
						aliases: ["templater"],
						control: { type: "file", key: "newEventTemplate", placeholder: "No template", filter: (file) => file.extension === "md" },
					},
				],
			},
			{
				type: "group",
				heading: "Frontmatter properties",
				items: [
					{
						name: "Bar label",
						desc: "The note's file name, or a property of the note. An empty property field below reads the default shown in grey.",
						aliases: ["title"],
						control: { type: "dropdown", key: "barLabel", options: { file: "File name", property: "Property" } },
					},
					...PROPERTY_ROWS.map((row) => this.propertyRow(row, vaultNames)),
				],
			},
		];
	}

	// ---- Tag hues ----

	/** The tag chips. Search finds the row by any tag that has a chosen hue or icon. */
	private tagRow(vaultNames: () => VaultNames): SettingDefinitionRender {
		const { colorMap, iconMap } = this.plugin.settings;
		const configured = new Set([...Object.keys(colorMap), ...Object.keys(iconMap)]);
		return {
			name: "Hue and icon by tag",
			desc: "Click a tag to choose its hue and icon. Outlined tags take the next hue in order.",
			aliases: ["tag hues", "colour", "color", "icon", ...[...configured].map(categoryLabel)],
			render: (setting) => {
				setting.settingEl.addClass("lc-tag-setting");
				this.renderTagChips(setting.settingEl.createDiv("lc-tag-chips"), vaultNames());
				return () => this.popover?.close();
			},
		};
	}

	private renderTagChips(wrap: HTMLElement, names: VaultNames): void {
		const { colorMap, iconMap } = this.plugin.settings;
		const { items } = this.plugin.getCalendarData(yearOf(today()));
		const chips = tagChips(buildTagColorMap(items, colorMap), colorMap, iconMap, names.calendarTags);
		for (const chip of chips) {
			const button = this.tagChipButton(wrap, chip);
			button.addEventListener("click", () => this.openTagEditor(chip, button));
		}
		const add = wrap.createEl("button", { cls: "lc-tag-chip-add", attr: { "aria-haspopup": "dialog", "aria-expanded": "false" } });
		setIcon(add.createSpan("lc-tag-chip-icon"), "plus");
		add.createSpan({ text: "Add tag" });
		add.addEventListener("click", () => this.openAddTag(add, names));
	}

	/** A tag drawn as its bar: filled with a chosen hue, outlined in its automatic one. */
	private tagChipButton(parent: HTMLElement, chip: TagChip): HTMLButtonElement {
		const label = categoryLabel(chip.tag);
		const button = parent.createEl("button", {
			cls: chip.chosen ? "lc-tag-chip lk-root" : "lc-tag-chip lk-root is-auto",
			attr: {
				"aria-haspopup": "dialog",
				"aria-expanded": "false",
				"aria-label": `${label}: ${chip.chosen ? `${chip.hue}` : "automatic hue"}`,
			},
		});
		if (chip.hue) button.style.setProperty("--lc-hue", hueColour(chip.hue));
		const iconId = resolveLucideIconId(this.plugin.settings.iconMap[chip.tag]);
		if (iconId) setIcon(button.createSpan("lc-tag-chip-icon"), iconId);
		button.createSpan({ text: label });
		return button;
	}

	/** Opens an editor under `anchor`; null when `anchor`'s editor was open, which it closes. */
	private openPopover(anchor: HTMLElement, label: string): TagPopover | null {
		const reopened = this.popover?.isFor(anchor) ?? false;
		this.popover?.close();
		if (reopened) return null;
		const popover = new TagPopover(anchor, label, () => {
			if (this.popover === popover) this.popover = null;
		});
		this.popover = popover;
		return popover;
	}

	/** One tag's editor: Auto or one of the 9 hues, its icon, and Remove when no note uses it. */
	private openTagEditor(chip: TagChip, anchor: HTMLElement): void {
		const { colorMap, iconMap } = this.plugin.settings;
		const label = categoryLabel(chip.tag);
		const popover = this.openPopover(anchor, `${label}: hue and icon`);
		if (!popover) return;
		popover.el.createDiv({ cls: "lc-tag-popover-title", text: label });

		addHueRow(popover.el, chip.chosen ? chip.hue : null, true, (hue) => {
			if (hue) colorMap[chip.tag] = hue;
			else delete colorMap[chip.tag];
			void this.save().then(() => this.rebuild());
		});

		new IconField(this.app, popover.el, {
			initialValue: iconMap[chip.tag],
			placeholder: "Icon",
			onCommit: (value) => {
				if (value) iconMap[chip.tag] = value;
				else delete iconMap[chip.tag];
				void this.save().then(() => this.rebuild());
			},
		});

		if (!chip.inNotes) {
			popover.el.createDiv({ cls: "setting-item-description", text: "No note uses this tag, so removing its hue and icon removes it from this list." });
			const remove = popover.el.createEl("button", { cls: "mod-warning", text: "Remove" });
			remove.addEventListener("click", () => {
				delete colorMap[chip.tag];
				delete iconMap[chip.tag];
				void this.save().then(() => this.rebuild());
			});
		}
		popover.focusFirst();
	}

	/** The add editor: a subtag name, warned when no note uses it, and its first hue. */
	private openAddTag(anchor: HTMLElement, names: VaultNames): void {
		const { colorMap } = this.plugin.settings;
		const popover = this.openPopover(anchor, "Add tag");
		if (!popover) return;
		const input = popover.el.createEl("input", { type: "text", attr: { placeholder: "Subtag, such as work", "aria-label": "Subtag" } });
		const warning = popover.el.createDiv("setting-item-description lc-setting-warning");
		const used = new Set(Object.values(colorMap));
		let hue: TagHue = HUE_ORDER.find((h) => !used.has(h)) ?? HUE_ORDER[0];
		addHueRow(popover.el, hue, false, (picked) => { if (picked) hue = picked; });
		const add = popover.el.createEl("button", { cls: "mod-cta", text: "Add" });

		input.addEventListener("input", () => {
			const tag = subtagFromInput(input.value);
			warning.setText(tag && !names.calendarTags.has(tag) ? `No note uses #${tag} yet.` : "");
		});
		const submit = () => {
			if (!input.value.trim()) return;
			const tag = subtagFromInput(input.value);
			if (!tag) {
				warning.setText("A tag name cannot contain spaces.");
				return;
			}
			colorMap[tag] = hue;
			void this.save().then(() => this.rebuild());
		};
		add.addEventListener("click", submit);
		input.addEventListener("keydown", (evt) => {
			if (evt.key === "Enter") submit();
		});
		popover.focusFirst();
	}

	// ---- Daily notes ----

	/** A colour picker; `null` follows the accent, so a reset button shows only for a custom colour. */
	private highlightRow(): SettingDefinitionRender {
		return {
			name: "Highlight colour",
			desc: "Marks days that have a daily note.",
			aliases: ["color", "daily note colour"],
			render: (setting) => {
				const settings = this.plugin.settings;
				const custom = settings.dailyNoteColor;
				setting.setDesc(custom ? "Marks days that have a daily note. Custom colour." : "Marks days that have a daily note. Follows the accent colour.");
				if (custom) {
					setting.addExtraButton((btn) =>
						btn.setIcon("rotate-ccw").setTooltip("Use the accent colour").onClick(async () => {
							settings.dailyNoteColor = null;
							await this.save();
							this.rebuild();
						}),
					);
				}
				setting.addColorPicker((picker) =>
					picker.setValue(custom ?? this.accentHex() ?? "#7f6df2").onChange(async (value) => {
						const wasAccent = settings.dailyNoteColor === null;
						settings.dailyNoteColor = value;
						await this.save();
						if (wasAccent) this.rebuild();
					}),
				);
			},
		};
	}

	/** The theme's accent as `#rrggbb`, so the colour picker can start from it. */
	private accentHex(): string | null {
		const probe = this.containerEl.createDiv();
		probe.setCssProps({ color: "var(--interactive-accent)" });
		const rgb = getComputedStyle(probe).color;
		probe.remove();
		return rgbToHex(rgb);
	}

	// ---- New event ----

	/** The format with a live preview, updated in place on each keystroke. */
	private dateFormatRow(): SettingDefinitionRender {
		return {
			name: "Filename date format",
			desc: "Moment.js format for the date prefix.",
			aliases: ["moment", "date prefix", "file name"],
			render: (setting) => {
				const settings = this.plugin.settings;
				const line = setting.descEl.createDiv({ text: "New notes start with " });
				const preview = line.createSpan({ cls: "lc-format-preview" });
				const show = (format: string) => preview.setText(datePrefix(today(), { folder: "", format }));
				show(settings.newEventDateFormat);
				setting.addText((text) =>
					text
						.setPlaceholder("YYYY-MM-DD")
						.setValue(settings.newEventDateFormat)
						.onChange(async (value) => {
							settings.newEventDateFormat = value.trim() || "YYYY-MM-DD";
							show(value.trim());
							await this.save();
						}),
				);
			},
		};
	}

	private templateDesc(): string {
		const desc = "Applied with Templater when a new event note is created. Empty means plain frontmatter.";
		const templater = (this.app as AppWithPlugins).plugins?.enabledPlugins?.has("templater-obsidian") ?? false;
		return templater ? desc : `${desc} Templater is off, so new notes skip the template.`;
	}

	// ---- Frontmatter properties ----

	/** A property-name field that suggests the vault's keys. The label's shows only for a property. */
	private propertyRow(row: (typeof PROPERTY_ROWS)[number], vaultNames: () => VaultNames): SettingDefinitionRender {
		return {
			name: row.name,
			desc: row.desc,
			aliases: ["frontmatter", "property"],
			visible: row.key === "titleProp" ? () => this.plugin.settings.defaultMapping.titleProp !== FILENAME_TITLE : true,
			render: (setting) => {
				setting.addText((text) => {
					text
						.setPlaceholder(row.fallback || "none")
						.setValue(readProperty(this.plugin.settings, row.key))
						.onChange(async (typed) => {
							writeProperty(this.plugin.settings, row.key, typed);
							await this.save();
						});
					new ListSuggest(this.app, text.inputEl, () => vaultNames().properties);
				});
			},
		};
	}
}

/**
 * A hue choice: optionally Auto (no chosen hue), then one swatch per tag hue, the chosen one
 * pressed. `onPick` gets null for Auto.
 */
function addHueRow(parent: HTMLElement, chosen: TagHue | null, withAuto: boolean, onPick: (hue: TagHue | null) => void): void {
	const row = parent.createDiv({ cls: "lc-hue-row", attr: { role: "group", "aria-label": "Hue" } });
	const buttons: HTMLButtonElement[] = [];
	const press = (pressed: HTMLButtonElement) => {
		for (const b of buttons) b.setAttr("aria-pressed", String(b === pressed));
	};
	if (withAuto) {
		const auto = row.createEl("button", { cls: "lc-hue-auto", text: "Auto", attr: { type: "button", "aria-pressed": String(chosen === null) } });
		setTooltip(auto, "The next hue in order");
		auto.addEventListener("click", () => { press(auto); onPick(null); });
		buttons.push(auto);
	}
	for (const hue of TAG_HUES) {
		const swatch = row.createEl("button", { cls: "lc-hue-swatch", attr: { type: "button", "aria-label": hue, "aria-pressed": String(hue === chosen) } });
		swatch.style.setProperty("--lc-hue", hueColour(hue));
		setTooltip(swatch, hue);
		swatch.addEventListener("click", () => { press(swatch); onPick(hue); });
		buttons.push(swatch);
	}
}

/** The element that scrolls `el` (itself or its nearest ancestor with scrolled content), if any. */
function scrollingAncestor(el: HTMLElement): HTMLElement | null {
	for (let node: HTMLElement | null = el; node; node = node.parentElement) {
		if (node.scrollTop > 0) return node;
	}
	return null;
}
