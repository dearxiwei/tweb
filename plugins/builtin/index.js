import pluginPanel from './plugin-panel/index.js';
import hideLeaveButton from './hide-leave-button/index.js';
import hideMenuEntries from './hide-menu-entries/index.js';
import noQuoteForward from './no-quote-forward/index.js';
import deleteForEveryone from './delete-for-everyone/index.js';
import hideMutedComposer from './hide-muted-composer/index.js';

/**
 * Built-in, compiled-in plugins. Order is the order shown in the panel.
 * Add a plugin by importing it here; the engine gives it its own switch.
 */
export const builtinPlugins = [
  pluginPanel,
  hideLeaveButton,
  hideMenuEntries,
  noQuoteForward,
  deleteForEveryone,
  hideMutedComposer
];
