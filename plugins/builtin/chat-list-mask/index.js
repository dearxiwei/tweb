/**
 * Mask the chat list: no names, no last-message text, and photo avatars
 * replaced by a single character on a Morandi colour.
 *
 * Only photo avatars are touched, and the character is put in the avatar's own
 * flow (the photo is hidden), so story rings, unread badges, the group-call
 * icon, mute icons and every other corner marker stay exactly where tweb put
 * them. The colour is the photo's average mapped into a Morandi range
 * (low saturation, high lightness); a title-derived hue is used until the
 * image loads, or when its canvas cannot be read.
 */
import {h, reactive} from 'vue';
import {AppListItem, AppSwitch} from '../../vendor/lume/dist/lume.js';

const CSS_SETTINGS = `
.chat-list-mask-settings{flex:1;display:flex;flex-direction:column;min-height:0}
.chat-list-mask-settings__list{flex:1;min-height:0;overflow:auto}
.chat-list-mask-settings__note{padding:10px 4px 0;font-size:var(--lume-font-sm);color:var(--lume-muted)}
`;

const HAN = /[㐀-鿿豈-﫿]/;
const LATIN = /[A-Za-z]/;
const colorCache = new Map();

/** one character: the first Chinese character or Latin letter of the name */
function firstChar(title) {
  const text = (title || '').trim();
  if(!text) return '';
  for(const char of text) {
    if(HAN.test(char)) return char;
    if(LATIN.test(char)) return char.toUpperCase();
  }
  return Array.from(text)[0] || '';
}

function hashHue(text) {
  let hash = 0;
  for(const char of text) hash = (hash * 31 + char.codePointAt(0)) | 0;
  return Math.abs(hash) % 360;
}

function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if(max === min) return {h: 0, s: 0, l};
  const d = max - min;
  const s = l > .5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if(max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if(max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return {h: h * 60, s, l};
}

/** average colour -> muted, dusty, light-on-dark-safe Morandi tone */
function morandi(color) {
  const hsl = rgbToHsl(color.r, color.g, color.b);
  const s = Math.min(34, Math.max(14, hsl.s * 100 * .45));
  const l = Math.min(76, Math.max(58, 50 + (hsl.l * 100 - 50) * .4));
  return `hsl(${Math.round(hsl.h)} ${Math.round(s)}% ${Math.round(l)}%)`;
}

function fallbackColor(seed) {
  return `hsl(${hashHue(seed)} 22% 66%)`;
}

function paintHolder(holder, background) {
  holder.style.setProperty('--plugin-avatar-bg', background);
  holder.style.setProperty('--plugin-avatar-fg', '#3f3f46');
}

async function sampleColor(image) {
  const src = image.currentSrc || image.src;
  if(!src) return;
  if(colorCache.has(src)) return colorCache.get(src);

  try {
    const size = 16;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d', {willReadFrequently: true});
    if(!context) return;
    context.drawImage(image, 0, 0, size, size);
    const data = context.getImageData(0, 0, size, size).data;

    let r = 0, g = 0, b = 0, count = 0;
    for(let i = 0; i < data.length; i += 4) {
      if(data[i + 3] < 128) continue;
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      ++count;
    }
    if(!count) return;

    const color = {r: Math.round(r / count), g: Math.round(g / count), b: Math.round(b / count)};
    colorCache.set(src, color);
    return color;
  } catch(e) {
    // * a cross-origin photo taints the canvas: the fallback hue stays
    return;
  }
}

export default {
  id: 'chat-list-mask',
  name: '聊天列表伪装',
  description: '隐藏列表名称/最新消息，照片头像换成莫兰迪色单字头像',
  defaultOn: true,
  setup(ctx) {
    const DEFAULTS = {hideTitles: true, hideSubtitles: true, fakeAvatars: true};
    let settings = {...DEFAULTS, ...(ctx.storage.get('settings', {}) || {})};

    ctx.ui.injectStyle(CSS_SETTINGS, 'settings');

    let styleOff = null;
    const applyCss = () => {
      styleOff?.();
      const rules = [];
      // * name and avatar: every row except Telegram's service chat and Saved
      // * Messages; the Archived Chats entry is not a dialog row and has none
      // * of these parts
      const titledRow = '.chatlist-chat:not([data-peer-id="777000"])' +
        ':not(:has(.avatar-icon-saved_filled)):not(:has(.avatar-icon-mynotes))';
      // * the latest message is hidden for Saved Messages too, just not for
      // * Telegram's service chat
      const subtitledRow = '.chatlist-chat:not([data-peer-id="777000"])';
      // * only the main chat list and the archive list: the forward target
      // * picker draws the same rows inside its popup and must stay readable
      const inLists = (rowSelector, suffix) => {
        return `#chatlist-container ${rowSelector} ${suffix}, #chats-archived-container ${rowSelector} ${suffix}`;
      };
      if(settings.hideTitles) {
        rules.push(
          inLists(titledRow, '.dialog-title .user-title .peer-title') + '{visibility:hidden!important}',
          // * the mute glyph sits after the title, a lone marker once the name
          // * is gone, so it goes with the name
          inLists(titledRow, '.dialog-title .user-title .dialog-muted-icon') + '{display:none!important}'
        );
      }
      if(settings.hideSubtitles) {
        rules.push(
          inLists(subtitledRow, '.dialog-subtitle .dialog-subtitle-span') + '{visibility:hidden!important}',
          // * the Archived Chats entry draws its own subtitle row
          '#chatlist-container archive-dialog .row-subtitle-row{visibility:hidden!important}'
        );
      }
      if(settings.fakeAvatars) {
        rules.push(
          '.plugin-fake-on{background:var(--plugin-avatar-bg)!important;' +
          'box-shadow:inset 0 0 0 1px rgba(0,0,0,.045)}',
          '.plugin-fake-on img.avatar-photo,.plugin-fake-on video.avatar-video{display:none!important}',
          '.plugin-fake-avatar{font-weight:600;letter-spacing:0;line-height:1;' +
          'color:var(--plugin-avatar-fg,#3f3f46);text-shadow:0 1px 0 rgba(255,255,255,.32)}'
        );
      }
      styleOff = rules.length ? ctx.ui.injectStyle(rules.join('\n'), 'mask') : null;
    };

    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver((entries) => {
      for(const entry of entries) {
        const holder = entry.target;
        const overlay = holder.querySelector(':scope > .plugin-fake-avatar');
        if(overlay) sizeOverlay(holder, overlay);
      }
    }) : null;

    const sizeOverlay = (holder, overlay) => {
      const width = holder.clientWidth || holder.getBoundingClientRect().width || 54;
      overlay.style.fontSize = Math.max(11, Math.round(width * 0.44)) + 'px';
    };

    const clearRow = (row) => {
      row.querySelectorAll('.plugin-fake-on').forEach((holder) => holder.classList.remove('plugin-fake-on'));
      row.querySelectorAll('.plugin-fake-avatar').forEach((overlay) => overlay.remove());
    };

    const skipRow = (row, avatar) => {
      // * the Archived Chats entry is a custom element with a stacked avatar;
      // * the chats inside the archive are ordinary rows and are processed
      if(row.tagName === 'ARCHIVE-DIALOG') return true;
      // * Telegram's own service chat (verification codes)
      if(row.dataset.peerId === '777000') return true;
      // * Saved Messages / My Notes
      return !!avatar.querySelector('.avatar-icon-saved_filled, .avatar-icon-mynotes');
    };

    const processRow = (row) => {
      if(!settings.fakeAvatars || !row.isConnected) return;
      // * pickers and other lists reuse .chatlist-chat; only the chat list
      // * itself (and the archive list) gets the mask
      if(!row.closest('#chatlist-container') && !row.closest('#chats-archived-container')) {
        clearRow(row);
        return;
      }

      const avatar = row.querySelector('.dialog-avatar');
      if(!avatar || skipRow(row, avatar)) {
        clearRow(row);
        return;
      }

      // * only photo avatars: an initials-only avatar already shows a letter
      const image = avatar.querySelector('img.avatar-photo');
      if(!image) {
        clearRow(row);
        return;
      }

      const holder = image.closest('.avatar') || avatar;
      holder.classList.add('plugin-fake-on');

      let overlay = holder.querySelector(':scope > .plugin-fake-avatar');
      if(!overlay) {
        overlay = document.createElement('span');
        overlay.className = 'plugin-fake-avatar';
        overlay.setAttribute('aria-hidden', 'true');
        holder.append(overlay);
        // * measuring reflows: only when the avatar is new, the observer keeps
        // * the size right on later layout changes
        resizeObserver?.observe(holder);
        sizeOverlay(holder, overlay);
      }

      const title = row.querySelector('.dialog-title .peer-title')?.textContent?.trim() || '';
      // * only write when it changes: assigning the same text still replaces the
      // * text node, and the observer would call this again forever
      const char = firstChar(title);
      if(overlay.textContent !== char) overlay.textContent = char;

      const src = image.currentSrc || image.src;
      if(image.complete && image.naturalWidth) {
        if(holder.dataset.painted === src) return;
        holder.dataset.pending = src;
        void sampleColor(image).then((color) => {
          if(!holder.isConnected || holder.dataset.pending !== src) return;
          delete holder.dataset.pending;
          paintHolder(holder, color ? morandi(color) : fallbackColor(row.dataset.peerId || title));
          holder.dataset.painted = src;
        });
        return;
      }

      paintHolder(holder, fallbackColor(row.dataset.peerId || title));
      if(!image.dataset.pluginMaskLoad) {
        image.dataset.pluginMaskLoad = '1';
        image.addEventListener('load', () => processRow(row));
      }
    };

    const collectRows = (node, rows) => {
      const element = node && node.nodeType === 1 ? node : node && node.parentElement;
      if(!element) return;
      const fromElement = element.closest('.chatlist-chat');
      if(fromElement) rows.add(fromElement);
      if(element.matches?.('.chatlist-chat')) rows.add(element);
      element.querySelectorAll?.('.chatlist-chat').forEach((row) => rows.add(row));
    };

    // * one pass per frame: a busy list changes constantly, and nothing here is
    // * worth a reflow per mutation
    const pendingRows = new Set();
    let frame = 0;
    const raf = typeof requestAnimationFrame === 'function' ?
      requestAnimationFrame : ((fn) => setTimeout(fn, 16));
    const caf = typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame : clearTimeout;
    const scheduleRow = (row) => {
      pendingRows.add(row);
      if(frame) return;
      frame = raf(() => {
        frame = 0;
        const batch = [...pendingRows];
        pendingRows.clear();
        batch.forEach(processRow);
      });
    };

    const observer = new MutationObserver((records) => {
      if(!settings.fakeAvatars) return;
      const rows = new Set();
      for(const record of records) {
        // * never react to our own writes (the overlay's text)
        const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
        if(target?.closest?.('.plugin-fake-avatar')) continue;
        collectRows(record.target, rows);
        if(record.type === 'childList') {
          for(const node of record.addedNodes) collectRows(node, rows);
        }
      }
      rows.forEach(scheduleRow);
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['src', 'data-peer-id']
    });

    const clearAll = () => {
      document.querySelectorAll('.chatlist-chat').forEach(clearRow);
      resizeObserver?.disconnect();
    };

    const apply = () => {
      applyCss();
      if(settings.fakeAvatars) {
        document.querySelectorAll('.chatlist-chat').forEach(processRow);
      } else {
        clearAll();
      }
    };

    apply();

    ctx.addDisposable(() => {
      observer.disconnect();
      if(frame) caf(frame);
      pendingRows.clear();
      resizeObserver?.disconnect();
      styleOff?.();
      clearAll();
    });

    const state = reactive({
      hideTitles: settings.hideTitles,
      hideSubtitles: settings.hideSubtitles,
      fakeAvatars: settings.fakeAvatars
    });

    const setSetting = (key, value) => {
      settings = {...settings, [key]: value};
      state[key] = value;
      ctx.storage.set('settings', settings);
      apply();
    };

    const row = (key, title) => h(AppListItem, {title, haptic: 'none'}, {
      trailing: () => h(AppSwitch, {
        modelValue: state[key],
        'onUpdate:modelValue': (value) => setSetting(key, !!value)
      })
    });

    const SettingsPage = {
      setup() {
        return () => h('div', {class: 'chat-list-mask-settings'}, [
          h('div', {class: 'chat-list-mask-settings__list'}, [
            row('hideTitles', '隐藏名称'),
            row('hideSubtitles', '隐藏最新消息'),
            row('fakeAvatars', '替换显示文本头像')
          ]),
          h('div', {class: 'chat-list-mask-settings__note'},
            '只处理个人、群组、频道的照片头像；归档入口、Telegram 服务号、我的收藏，以及没有照片的头像保持原样。字符取名称里第一个汉字或英文字母，颜色取自照片并压到莫兰迪色系。')
        ]);
      }
    };

    ctx.settings.define(SettingsPage, {title: '列表伪装'});
  }
};
