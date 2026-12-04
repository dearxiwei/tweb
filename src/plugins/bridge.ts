import rootScope from '@lib/rootScope';
import {bindManagersToSession} from '@lib/accounts/bindManagersToAccount';
import {addPluginMenuItem, getToolMenuEntries, setHiddenToolMenuIds} from './menu';
import {addSelectionButton} from './selection';

/**
 * The only core-side piece of the plugin system: it hands the page's rootScope
 * and theme to the plugin engine, then gets out of the way. Everything visible
 * (including the entry button) is a plugin.
 *
 * The engine lives outside `src` on purpose: it is plain JS + Vue, excluded
 * from tsc/oxlint, and is loaded as a separate chunk so the main bundle stays
 * free of Vue and Lume.
 */

export type PluginTheme = 'light' | 'dark';
export type ForwardInterceptor = (
  context: {peerIdMids: any, onClose?: () => void, videoTimestamp?: number}
) => boolean | void;

const forwardInterceptors = new Set<ForwardInterceptor>();
let started = false;

/** Plugins may take over a forward action; the first to return true wins. */
export function addForwardInterceptor(fn: ForwardInterceptor): () => void {
  forwardInterceptors.add(fn);
  return () => forwardInterceptors.delete(fn);
}

export function runForwardAction(
  peerIdMids: any,
  fallback: () => void,
  options: {onClose?: () => void, videoTimestamp?: number} = {}
): void {
  for(const fn of forwardInterceptors) {
    try {
      if(fn({peerIdMids, ...options})) return;
    } catch(e) {
      console.error('[plugins] forward interceptor failed', e);
    }
  }

  fallback();
}

export async function initPlugins(): Promise<void> {
  if(started) return;
  started = true;

  const host = {
    version: '0.1.0',
    getTheme: (): PluginTheme => document.documentElement.classList.contains('night') ? 'dark' : 'light',
    onEvent(name: string, callback: (...args: any[]) => void) {
      rootScope.addEventListener(name as any, callback as any);
      return () => rootScope.removeEventListener(name as any, callback as any);
    },
    onThemeChange(callback: (theme: PluginTheme) => void) {
      const listener = () => callback(host.getTheme());
      rootScope.addEventListener('theme_changed' as any, listener as any);
      return () => rootScope.removeEventListener('theme_changed' as any, listener as any);
    },
    addToolsMenuItem(item: Parameters<typeof addPluginMenuItem>[0]) {
      return addPluginMenuItem(item);
    },
    getToolMenuEntries() {
      return getToolMenuEntries();
    },
    setHiddenToolMenuIds(ids: string[]) {
      setHiddenToolMenuIds(ids);
    },
    isNoForwards(peerId: number) {
      const managers = bindManagersToSession(rootScope.managers);
      return managers.appPeersManager.noForwards(peerId as PeerId);
    },
    addSelectionButton(button: Parameters<typeof addSelectionButton>[0]) {
      return addSelectionButton(button);
    },
    localForward: {
      start: () => import('@/localForward').then((m) => m.start()),
      startRunner: () => import('@/localForward').then((m) => m.startRunner()),
      stopRunner: () => import('@/localForward').then((m) => m.stopRunner()),
      openMessage: (peerId: string, messageId: number) => import('@/localForward').then((m) => m.openMessage(peerId, messageId))
    },
    addForwardInterceptor(fn: ForwardInterceptor) {
      return addForwardInterceptor(fn);
    },
    openForwardPopup(peerIdMids: any, options?: {
      copy?: boolean,
      title?: string,
      onClose?: () => void,
      videoTimestamp?: number
    }) {
      return import('@components/popups/forward').then(({default: showForwardPopup}) => {
        return showForwardPopup(
          peerIdMids,
          undefined,
          undefined,
          options?.onClose,
          undefined,
          options?.videoTimestamp,
          options
        );
      });
    }
  };

  try {
    // @ts-ignore the plugin bundle lives outside tsconfig
    const {initPluginEngine} = await import('../../plugins/engine/index.js');
    // @ts-ignore Vite resolves the `?url` import to an emitted asset URL
    const {default: lumeCssUrl} = await import('../../plugins/engine/css-url.js');
    await initPluginEngine({...host, lumeCssUrl});
  } catch(e) {
    console.error('[plugins] failed to start', e);
  }
}
