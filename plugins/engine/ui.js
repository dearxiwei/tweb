/**
 * Vue + Lume mounting helpers for the tweb plugin engine.
 *
 * Lume is an app-level UI kit: its `createLume()` install writes `.lume` and
 * `.dark` onto <html>, and its overlays teleport to <body>. We deliberately
 * never call it. Instead every plugin UI is mounted inside a `.lume` wrapper
 * with `data-theme`, which keeps Lume's `tokens.css` rules scoped to our own
 * layers and never touches tweb's text selection, scroll lock or theme class.
 */
import {createApp, h} from 'vue';

// Supplied by the host: the app build passes Vite's emitted `?url`, the
// standalone preview already links the CSS itself.
let lumeCssUrl = null;

const themeTargets = new Set();
const overlayStack = [];
/** popstate events our own history.back() caused; every overlay ignores them */
let ignorePop = 0;
let currentTheme = 'light';
let cssInjected = false;

const BASE_CSS = `
.lume-plugin-slot{display:inline-flex;align-items:center;gap:6px}

/* floating menu: app < mask < panel, and nothing under the mask is reachable */
.lume-plugin-overlay{position:fixed;inset:0;z-index:950000;pointer-events:none}
.lume-plugin-overlay[hidden]{display:none}
.lume-plugin-overlay__mask{
  position:absolute;inset:0;pointer-events:auto;
  background:var(--lume-mask, rgba(0,0,0,.45));
  opacity:0;transition:opacity var(--lume-dur,220ms) var(--lume-ease,ease);
  -webkit-tap-highlight-color:transparent;
}
.lume-plugin-overlay[data-open="true"] .lume-plugin-overlay__mask{opacity:1}
.lume-plugin-overlay__panel{
  position:absolute;pointer-events:auto;overflow:auto;
  opacity:0;transform:translateY(-6px) scale(.985);
  transform-origin:top left;
  transition:opacity var(--lume-dur,220ms) var(--lume-ease,ease),
             transform var(--lume-dur,220ms) var(--lume-ease,ease);
  border-radius:var(--lume-radius,14px);
  box-shadow:0 18px 50px rgba(0,0,0,.28), 0 2px 8px rgba(0,0,0,.16);
}
.lume-plugin-overlay[data-open="true"] .lume-plugin-overlay__panel{opacity:1;transform:translateY(0) scale(1)}
html.lume-plugin-scroll-lock,
html.lume-plugin-scroll-lock body{overflow:hidden!important}

/* plugin settings pages reuse the floating menu's shell */
.lume-plugin-settings-shell{height:100%;display:flex;flex-direction:column}
.lume-plugin-settings-shell .lume-card{height:100%;display:flex;flex-direction:column;min-height:0}
`;

export function ensureLumeCss(cssUrl) {
  if(cssUrl) lumeCssUrl = cssUrl;
  if(cssInjected) return;
  cssInjected = true;

  if(lumeCssUrl && !document.getElementById('lume-plugin-css')) {
    const link = document.createElement('link');
    link.id = 'lume-plugin-css';
    link.rel = 'stylesheet';
    link.href = lumeCssUrl;
    document.head.append(link);
  }

  const style = document.createElement('style');
  style.id = 'lume-plugin-base';
  style.textContent = BASE_CSS;
  document.head.append(style);
}

export function getTheme() {
  return currentTheme;
}

function yiq(color) {
  const hex = color.trim().replace('#', '');
  const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
  if(!/^[0-9a-fA-F]{6}$/.test(full)) return 255;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000;
}

function readableOn(color) {
  return yiq(color) >= 150 ? '#1a1a1a' : '#ffffff';
}

/**
 * Point Lume's tokens at the CSS variables Telegram Web K's theme controller
 * writes onto <html>. var() references keep following theme changes by
 * themselves; the two foreground colours are recomputed from the accent.
 */
function applyWebkTokens(el) {
  const set = (name, value) => el.style.setProperty(name, value);
  set('--lume-bg', 'var(--background-color, #f4f4f5)');
  set('--lume-surface', 'var(--surface-color, #ffffff)');
  set('--lume-surface-2', 'var(--input-search-background-color, var(--background-color, #f4f4f5))');
  set('--lume-surface-3', 'var(--surface-color, #ffffff)');
  set('--lume-border', 'var(--border-color, #dfe1e5)');
  set('--lume-text', 'var(--primary-text-color, #000000)');
  set('--lume-muted', 'var(--secondary-text-color, #707579)');
  set('--lume-primary', 'var(--primary-color, #3390ec)');
  set('--lume-danger', 'var(--danger-color, #df3f40)');

  const root = document.documentElement;
  const computed = getComputedStyle(root);
  const primary = (computed.getPropertyValue('--primary-color') || root.style.getPropertyValue('--primary-color')).trim();
  if(primary) el.style.setProperty('--lume-on-primary', readableOn(primary));
  const danger = (computed.getPropertyValue('--danger-color') || root.style.getPropertyValue('--danger-color')).trim();
  if(danger) el.style.setProperty('--lume-on-danger', readableOn(danger));
}

export function applyTheme(theme) {
  currentTheme = theme;
  for(const el of themeTargets) {
    el.dataset.theme = theme;
    applyWebkTokens(el);
  }
}

function track(el) {
  ensureLumeCss();
  el.classList.add('lume');
  el.dataset.theme = currentTheme;
  applyWebkTokens(el);
  themeTargets.add(el);
}

function untrack(el) {
  themeTargets.delete(el);
  el.remove();
}

let scrollLocks = 0;

function lockPageScroll() {
  if(scrollLocks++ === 0) document.documentElement.classList.add('lume-plugin-scroll-lock');
}

function unlockPageScroll() {
  if(scrollLocks > 0) scrollLocks--;
  if(scrollLocks === 0) document.documentElement.classList.remove('lume-plugin-scroll-lock');
}

/**
 * A modal-style floating menu: full-viewport mask under a floating panel.
 * While open the mask takes every touch/click and page scrolling is locked, so
 * the app beneath is unreachable; theme and layering stay the engine's job.
 */
export function createFloatingMenu(component, props, options = {}) {
  ensureLumeCss();

  const root = document.createElement('div');
  root.className = 'lume-plugin-overlay';
  root.hidden = true;
  root.dataset.open = 'false';
  track(root);
  root.style.zIndex = String(options.zIndex ?? 950000);

  const mask = document.createElement('div');
  mask.className = 'lume-plugin-overlay__mask';

  const panel = document.createElement('div');
  panel.className = 'lume-plugin-overlay__panel';
  const panelStyle = {
    top: options.top ?? '64px',
    left: options.left ?? '8px',
    width: options.width ?? '380px',
    maxWidth: options.maxWidth ?? 'calc(100vw - 16px)'
  };
  if(options.height) panelStyle.height = options.height;
  panelStyle.maxHeight = options.maxHeight ?? (options.height ? 'none' : '70vh');
  Object.assign(panel.style, panelStyle, options.style || {});

  root.append(mask, panel);
  document.body.append(root);

  const app = createApp({render: () => h(component, props)});
  app.mount(panel);

  let open = false;
  let hideTimer = null;
  let backPushed = false;
  let openedAt = 0;
  const token = {};

  const onKey = (event) => {
    if(event.key !== 'Escape' || options.closeOnEscape === false) return;
    // only the topmost overlay answers Escape; a settings page above the
    // panel must close without also closing the panel
    if(overlayStack[overlayStack.length - 1] !== token) return;
    event.stopPropagation();
    setOpen(false);
  };

  const onPop = (event) => {
    // * our own history.back() to drop the guard state
    if(ignorePop > 0) return;
    if(!open || !backPushed) return;
    // * a popstate queued by the app just before the open must not close it
    if(Date.now() - openedAt < 400) return;
    // * only the topmost overlay answers the phone's back button
    if(overlayStack[overlayStack.length - 1] !== token) return;
    if(event) {
      event.stopImmediatePropagation();
      event.preventDefault?.();
    }
    backPushed = false;
    setOpen(false, true);
  };

  const pushBackGuard = () => {
    if(backPushed) return;
    try {
      history.pushState({lumePluginOverlay: true}, '');
      backPushed = true;
      openedAt = Date.now();
      window.addEventListener('popstate', onPop, true);
    } catch(e) {
      // * no guard state: the overlay still opens, it just cannot take the
      // * back button (the browser refused the history entry)
      backPushed = false;
    }
  };

  const popBackGuard = () => {
    window.removeEventListener('popstate', onPop, true);
    if(!backPushed) return;
    backPushed = false;
    ++ignorePop;
    const clear = () => {
      ignorePop = Math.max(0, ignorePop - 1);
      window.removeEventListener('popstate', clear, true);
    };
    window.addEventListener('popstate', clear, true);
    // * only step back over our own guard; tweb may have pushed states since
    if(!history.state || !history.state.lumePluginOverlay) {
      window.removeEventListener('popstate', clear, true);
      ignorePop = Math.max(0, ignorePop - 1);
      return;
    }
    try {
      history.back();
    } catch(e) {
      window.removeEventListener('popstate', clear, true);
      ignorePop = Math.max(0, ignorePop - 1);
    }
  };

  function setOpen(next, fromPop = false) {
    next = !!next;
    if(open === next) return;
    open = next;

    if(open) {
      if(hideTimer) {
        clearTimeout(hideTimer);
        hideTimer = null;
      }
      if(!overlayStack.includes(token)) overlayStack.push(token);
      root.hidden = false;
      lockPageScroll();
      pushBackGuard();
      document.addEventListener('keydown', onKey, true);
      requestAnimationFrame(() => {
        if(open) root.dataset.open = 'true';
      });
    } else {
      root.dataset.open = 'false';
      const index = overlayStack.indexOf(token);
      if(index >= 0) overlayStack.splice(index, 1);
      document.removeEventListener('keydown', onKey, true);
      if(!fromPop) popBackGuard();
      else window.removeEventListener('popstate', onPop, true);
      unlockPageScroll();
      hideTimer = setTimeout(() => {
        hideTimer = null;
        if(!open) root.hidden = true;
      }, 240);
    }
  }

  if(options.closeOnMask !== false) {
    mask.addEventListener('click', () => setOpen(false));
  }

  return {
    el: root,
    mask,
    panel,
    open: () => setOpen(true),
    close: () => setOpen(false),
    toggle: () => setOpen(!open),
    setOpen,
    isOpen: () => open,
    dispose() {
      if(open) {
        popBackGuard();
        unlockPageScroll();
      }
      open = false;
      const index = overlayStack.indexOf(token);
      if(index >= 0) overlayStack.splice(index, 1);
      if(hideTimer) clearTimeout(hideTimer);
      document.removeEventListener('keydown', onKey, true);
      try {
        app.unmount();
      } catch(e) {
        console.error('[plugins] floating menu unmount failed', e);
      }
      untrack(root);
    }
  };
}

/** Mount a component next to an existing host element, waiting for it to appear. */
export function mountInto(selector, component, props, options = {}) {
  const selectors = Array.isArray(selector) ? selector : [selector];
  const timeout = options.timeout ?? 0;
  const el = document.createElement('div');
  el.className = 'lume-plugin-slot';
  track(el);

  return new Promise((resolve) => {
    let disposed = false;
    let app = null;
    let observer = null;
    let timer = null;

    const dispose = () => {
      disposed = true;
      if(observer) observer.disconnect();
      if(timer) clearTimeout(timer);
      try {
        app?.unmount();
      } catch(e) {
        console.error('[plugins] unmount failed', e);
      }
      untrack(el);
    };

    const mount = (target) => {
      if(disposed) {
        untrack(el);
        resolve(null);
        return;
      }
      try {
        if(options.prepend) target.prepend(el);
        else target.append(el);
        app = createApp({render: () => h(component, props)});
        app.mount(el);
        resolve({el, dispose});
      } catch(e) {
        console.error('[plugins] mounting into the host failed', e);
        try {
          app?.unmount();
        } catch {}
        untrack(el);
        resolve(null);
      }
    };

    const find = () => {
      for(const s of selectors) {
        const found = document.querySelector(s);
        if(found) return found;
      }
      return null;
    };

    const found = find();
    if(found) {
      mount(found);
      return;
    }

    observer = new MutationObserver(() => {
      const target = find();
      if(target) {
        observer.disconnect();
        observer = null;
        if(timer) clearTimeout(timer);
        mount(target);
      }
    });
    observer.observe(document.documentElement, {childList: true, subtree: true});

    if(timeout > 0) {
      timer = setTimeout(() => {
        observer?.disconnect();
        observer = null;
        if(!el.isConnected) {
          untrack(el);
          resolve(null);
        }
      }, timeout);
    }
  });
}
