import type {ButtonMenuItemOptionsVerifiable} from '@components/buttonMenu';

/**
 * Entries plugins add to the top-left tools menu. The menu reads this on every
 * open and renders the items through its own ButtonMenu, so they match the
 * native rows exactly (icon, text, ripple, separators, keyboard semantics).
 */
export type PluginMenuItem = ButtonMenuItemOptionsVerifiable & {
  /** Required plugins' rows stay visible: hiding them would lock the panel out. */
  hideable?: boolean;
};

/** What the engine shows a plugin's settings page: a stable id and a label. */
export type ToolMenuEntry = {
  id: string,
  label: string,
  icon?: string,
  hideable: boolean
};

const items = new Set<PluginMenuItem>();
const hiddenIds = new Set<string>();
let toolMenuEntries: ToolMenuEntry[] = [];

export function addPluginMenuItem(item: PluginMenuItem): () => void {
  items.add(item);
  return () => {
    items.delete(item);
  };
}

export function getPluginMenuItems(): PluginMenuItem[] {
  return [...items];
}

/** Called by the tools menu after it builds its rows, before hidden ones are removed. */
export function reportToolMenuEntries(entries: ToolMenuEntry[]): void {
  toolMenuEntries = entries;
}

export function getToolMenuEntries(): ToolMenuEntry[] {
  return toolMenuEntries.map((entry) => ({...entry}));
}

export function setHiddenToolMenuIds(ids: string[]): void {
  hiddenIds.clear();
  for(const id of ids) hiddenIds.add(id);
}

export function isToolMenuEntryHidden(id: string): boolean {
  return hiddenIds.has(id);
}
