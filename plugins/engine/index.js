/**
 * tweb plugin engine (compiled-in plugins).
 *
 * The host (src/plugins/bridge.ts) supplies events, theme and a version. Every
 * plugin gets a small capability context and can be switched on/off on its own;
 * the switch state lives in localStorage and survives reloads.
 *
 * Escape hatches when a UI plugin disabled itself:
 *   twebPlugins.enable('plugin-panel')   (in the console)
 *   ?plugins=1                            (re-enables everything for one load)
 */
import {h, reactive, readonly} from 'vue';
import {AppButton, AppCard} from '../vendor/lume/dist/lume.js';
import {ensureLumeCss, applyTheme, mountInto, createFloatingMenu} from './ui.js';
import {builtinPlugins} from '../builtin/index.js';

const ENABLED_KEY = 'tweb.plugins.enabled';
// * what is off, not what is on: a plugin added later is on by default. The old key is
// * read once for migrating, then dropped.
const DISABLED_KEY = 'tweb.plugins.disabled';
const OFF_KEY = 'tweb.plugins.off';

const registry = new Map();
const active = new Map();
/** plugin id -> Map(page id, {id, component, title}) */
const settingsPages = new Map();
const settingsMenus = new Map();
/** plugin id -> Set of tools-menu entry ids it hides; merged before applying */
const hiddenByPlugin = new Map();

/** Shared reactive state read by plugin UIs. */
const state = reactive({
  ready: false,
  theme: 'light',
  items: []
});
const publicState = readonly(state);

let host = null;
let started = false;
let desired = null;

function readEnabled() {
  try {
    const raw = localStorage.getItem(ENABLED_KEY);
    return raw == null ? null : new Set(JSON.parse(raw));
  } catch(e) {
    return null;
  }
}

function readDisabled() {
  try {
    const raw = localStorage.getItem(DISABLED_KEY);
    return raw == null ? null : new Set(JSON.parse(raw));
  } catch(e) {
    return null;
  }
}

function persist() {
  if(!desired) return;
  const disabled = [...registry.keys()].filter((id) => !desired.has(id));
  localStorage.setItem(DISABLED_KEY, JSON.stringify(disabled));
  localStorage.removeItem(ENABLED_KEY);
}

function syncItems() {
  state.items = [...registry.values()].map((plugin) => ({
    id: plugin.id,
    name: plugin.name || plugin.id,
    description: plugin.description || '',
    required: !!plugin.required,
    hasSettings: active.has(plugin.id) && (settingsPages.get(plugin.id)?.size ?? 0) > 0,
    enabled: active.has(plugin.id)
  }));
}

function applyHiddenUnion() {
  if(!host?.setHiddenToolMenuIds) return;
  const union = new Set();
  for(const ids of hiddenByPlugin.values()) {
    for(const id of ids) union.add(id);
  }
  host.setHiddenToolMenuIds([...union]);
}

function openPluginSettings(pluginId, pageId) {
  if(!active.has(pluginId)) return false;
  const pages = settingsPages.get(pluginId);
  if(!pages || !pages.size) return false;
  const page = (pageId && pages.get(pageId)) || pages.values().next().value;

  const existing = settingsMenus.get(pluginId);
  if(existing) {
    existing.menu.dispose();
    settingsMenus.delete(pluginId);
  }

  let menu;
  const Shell = {
    setup() {
      return () => h('div', {class: 'lume-plugin-settings-shell'}, [
        h(AppCard, {
          title: page.title,
          subtitle: '插件设置',
          glass: true,
          pad: true
        }, {
          extra: () => h(AppButton, {
            size: 'sm',
            variant: 'ghost',
            haptic: 'none',
            onClick: () => menu?.close()
          }, () => '×'),
          default: () => h(page.component, {close: () => menu?.close()})
        })
      ]);
    }
  };

  try {
    menu = createFloatingMenu(Shell, null, {
      top: '64px',
      left: '8px',
      width: '380px',
      maxWidth: 'calc(100vw - 16px)',
      height: '68vh',
      maxHeight: '560px',
      zIndex: 950100,
      closeOnMask: false
    });
  } catch(e) {
    console.error(`[plugins] ${pluginId} settings page failed to open`, e);
    return false;
  }

  settingsMenus.set(pluginId, {menu, page});
  menu.open();
  return true;
}

function createContext(plugin) {
  let disposed = false;
  const disposables = [];

  const addDisposable = (fn) => {
    if(typeof(fn) !== 'function') return;
    if(disposed) {
      try {
        fn();
      } catch(e) {
        console.error('[plugins] late dispose failed', e);
      }
      return;
    }
    disposables.push(fn);
  };

  const injectStyle = (css, key = 'style') => {
    const el = document.createElement('style');
    el.dataset.plugin = plugin.id;
    el.dataset.key = key;
    el.textContent = css;
    document.head.append(el);
    const off = () => el.remove();
    addDisposable(off);
    return off;
  };

  const ctx = {
    id: plugin.id,
    version: host.version,
    storage: {
      get(key, fallback) {
        try {
          const raw = localStorage.getItem(`tweb.plugins.${plugin.id}.${key}`);
          return raw == null ? fallback : JSON.parse(raw);
        } catch(e) {
          return fallback;
        }
      },
      set(key, value) {
        localStorage.setItem(`tweb.plugins.${plugin.id}.${key}`, JSON.stringify(value));
      },
      remove(key) {
        localStorage.removeItem(`tweb.plugins.${plugin.id}.${key}`);
      }
    },
    peers: {
      /** forwarding restricted for this bot, group or channel; resolves to false without a host */
      isNoForwards(peerId) {
        return host.isNoForwards ? host.isNoForwards(peerId) : Promise.resolve(false);
      }
    },
    selection: {
      /** add a button to the long-press selection toolbar; returns an unregister function */
      addButton(button) {
        return host.addSelectionButton ? host.addSelectionButton(button) : () => {};
      }
    },
    localForward: {
      start: () => host.localForward?.start?.(),
      startRunner: () => host.localForward?.startRunner?.(),
      stopRunner: () => host.localForward?.stopRunner?.(),
      /** jump to a message this pipeline sent, from the dashboard */
      openMessage: (peerId, messageId) => host.localForward?.openMessage?.(peerId, messageId)
    },
    events: {
      on(name, cb) {
        const off = host.onEvent(name, (...args) => {
          try {
            cb(...args);
          } catch(e) {
            console.error(`[plugin:${plugin.id}] event ${name} failed`, e);
          }
        });
        addDisposable(off);
        return off;
      }
    },
    theme: {
      get current() {
        return state.theme;
      }
    },
    plugins: {
      state: publicState,
      list: () => [...state.items],
      get: (id) => state.items.find((item) => item.id === id),
      setEnabled: (id, enabled) => setEnabled(id, enabled)
    },
    settings: {
      /** Give this plugin a settings page shown from the panel. */
      define(component, options = {}) {
        const pageId = options.id || 'default';
        if(!settingsPages.has(plugin.id)) settingsPages.set(plugin.id, new Map());
        settingsPages.get(plugin.id).set(pageId, {
          id: pageId,
          component,
          title: options.title || plugin.name || plugin.id
        });
        syncItems();
      },
      /** open(pluginId?, pageId?) — omit pluginId to open this plugin's default page. */
      open(pluginId, pageId) {
        return openPluginSettings(pluginId || plugin.id, pageId);
      },
      pages() {
        const pages = settingsPages.get(plugin.id);
        return pages ? [...pages.values()].map(({id, title}) => ({id, title})) : [];
      }
    },
    menu: {
      tools: {
        addItem(options) {
          if(!host.addToolsMenuItem) return null;
          const off = host.addToolsMenuItem({
            id: options.id || `plugin-${plugin.id}`,
            icon: options.icon,
            regularText: options.text,
            hideable: !plugin.required,
            onClick: options.onClick,
            verify: options.verify,
            separator: options.separator
          });
          addDisposable(off);
          return off;
        },
        entries: () => (host.getToolMenuEntries ? host.getToolMenuEntries() : []),
        hide(id) {
          const ids = hiddenByPlugin.get(plugin.id) || new Set();
          ids.add(id);
          hiddenByPlugin.set(plugin.id, ids);
          applyHiddenUnion();
        },
        show(id) {
          const ids = hiddenByPlugin.get(plugin.id);
          if(!ids) return;
          ids.delete(id);
          if(!ids.size) hiddenByPlugin.delete(plugin.id);
          applyHiddenUnion();
        },
        setHidden(ids) {
          hiddenByPlugin.set(plugin.id, new Set(ids));
          applyHiddenUnion();
        }
      }
    },
    forward: {
      /** Take over forward actions (selection bar, message forward button). */
      intercept(handler) {
        if(!host.addForwardInterceptor) return null;
        const off = host.addForwardInterceptor((context) => handler(context));
        addDisposable(off);
        return off;
      },
      /** Open the official forward picker; `dropAuthor` gives the no-quote forward. */
      open(peerIdMids, options) {
        return host.openForwardPopup?.(peerIdMids, options);
      }
    },
    ui: {
      mountInto: (selector, component, props, options) => mountInto(selector, component, props, options),
      /** Modal floating menu: mask blocks the app beneath, theme comes from the engine. */
      floatingMenu: (component, props, options) => createFloatingMenu(component, props, options),
      /** Hide every element matching a CSS selector, including ones rendered later. */
      hide(selector) {
        const selectors = Array.isArray(selector) ? selector : [selector];
        if(!selectors.length) return () => {};
        return injectStyle(selectors.join(',') + '{display:none!important}', 'hide');
      },
      injectStyle
    },
    addDisposable,
    log: (...args) => console.log(`[plugin:${plugin.id}]`, ...args)
  };

  ctx.dispose = () => {
    if(disposed) return;
    disposed = true;
    for(const fn of disposables.reverse()) {
      try {
        fn();
      } catch(e) {
        console.error(`[plugin:${plugin.id}] dispose failed`, e);
      }
    }
  };

  return ctx;
}

async function enable(id) {
  if(active.has(id)) return true;
  const plugin = registry.get(id);
  if(!plugin) return false;

  const ctx = createContext(plugin);
  try {
    await plugin.setup(ctx);
  } catch(e) {
    console.error(`[plugins] ${id} failed to start`, e);
    try {
      ctx.dispose();
    } catch {}
    return false;
  }

  active.set(id, {plugin, ctx});
  syncItems();
  return true;
}

function disable(id) {
  const record = active.get(id);
  if(!record) return;
  active.delete(id);
  const settingsMenu = settingsMenus.get(id);
  if(settingsMenu) {
    settingsMenu.menu.dispose();
    settingsMenus.delete(id);
  }
  try {
    record.ctx.dispose();
  } catch(e) {
    console.error(`[plugins] ${id} dispose failed`, e);
  }
  try {
    record.plugin.dispose?.();
  } catch(e) {
    console.error(`[plugins] ${id} plugin.dispose failed`, e);
  }
  // a disabled plugin's menu hiding goes away with it; the plugin's saved
  // choice stays in its own storage for the next enable
  hiddenByPlugin.delete(id);
  applyHiddenUnion();
  syncItems();
}

async function setEnabled(id, enabled) {
  const plugin = registry.get(id);
  if(!plugin) return false;
  if(!enabled && plugin.required) {
    console.warn(`[plugins] ${id} is required and cannot be disabled`);
    return false;
  }
  if(enabled) {
    desired.add(id);
    const ok = await enable(id);
    if(!ok) desired.delete(id);
  } else {
    desired.delete(id);
    disable(id);
  }
  persist();
  syncItems();
  return true;
}

export async function initPluginEngine(pluginHost) {
  if(started) return;
  started = true;
  host = pluginHost;

  const params = new URLSearchParams(location.search);
  if(localStorage.getItem(OFF_KEY) === '1' && params.get('plugins') !== '1') {
    console.warn('[plugins] engine disabled; open ?plugins=1 or clear ', OFF_KEY);
    return;
  }

  ensureLumeCss(host.lumeCssUrl);
  state.theme = host.getTheme();
  applyTheme(state.theme);
  host.onThemeChange((theme) => {
    state.theme = theme;
    applyTheme(theme);
  });

  for(const plugin of builtinPlugins) {
    registry.set(plugin.id, plugin);
  }

  const storedDisabled = readDisabled();
  const legacyEnabled = readEnabled();
  let disabled;
  if(storedDisabled) {
    disabled = storedDisabled;
  } else if(legacyEnabled) {
    // * migrating the old "enabled ids" list: anything missing was off, except a plugin
    // * that says it is on by default (added after that list was written)
    disabled = new Set([...registry.keys()].filter((id) => {
      return !legacyEnabled.has(id) && !registry.get(id).defaultOn;
    }));
  } else {
    disabled = new Set();
  }

  desired = params.get('plugins') === '1' ?
    new Set(registry.keys()) :
    new Set([...registry.keys()].filter((id) => !disabled.has(id)));

  // Required plugins are always on, whatever the saved switch state says.
  for(const plugin of registry.values()) {
    if(plugin.required) desired.add(plugin.id);
  }

  for(const id of [...desired]) {
    if(registry.has(id)) await enable(id);
  }

  state.ready = true;
  syncItems();

  window.twebPlugins = {
    list: () => state.items.map((item) => ({...item})),
    enable: (id) => setEnabled(id, true),
    disable: (id) => setEnabled(id, false),
    toggle: (id) => setEnabled(id, !active.has(id)),
    reset: () => {
      localStorage.removeItem(ENABLED_KEY);
      localStorage.removeItem(DISABLED_KEY);
      location.reload();
    },
    off: () => {
      localStorage.setItem(OFF_KEY, '1');
      location.reload();
    },
    on: () => {
      localStorage.removeItem(OFF_KEY);
      location.reload();
    }
  };

  console.log('[plugins] engine ready', state.items.map((item) => `${item.id}:${item.enabled ? 'on' : 'off'}`).join(', '));
}
