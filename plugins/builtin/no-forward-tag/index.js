/**
 * "Restricted forwarding" tag on chats whose messages cannot be forwarded.
 *
 * The chat list rows carry `data-peer-id`; the host asks the peer manager's
 * own `noForwards` (protected content on a channel/group, or a bot whose
 * privacy forbids forwarding) and the plugin puts a small pill after the name.
 * The answer is cached per peer for the session, and rows are processed once a
 * frame, since the list changes constantly.
 */
const CSS = `
.plugin-no-forward-tag {
  display: inline-flex;
  align-items: center;
  flex: 0 0 auto;
  height: 17px;
  /* the title row is a flex box: take the free space on the leading side, so
     the pill sits at the right end of the name area, before the time */
  margin-inline-start: auto;
  padding: 0 6px;
  border-radius: 9px;
  font-size: 11px;
  font-weight: 500;
  line-height: 1;
  letter-spacing: .01em;
  white-space: nowrap;
  vertical-align: middle;
  color: var(--secondary-text-color);
  background: color-mix(in srgb, var(--secondary-text-color) 12%, transparent);
  box-shadow: inset 0 0 0 .5px color-mix(in srgb, var(--secondary-text-color) 20%, transparent);
  pointer-events: none;
}
`;

export default {
  id: 'no-forward-tag',
  name: '限制转发标签',
  description: '给禁止转发的群组、频道和机器人加上「限制转发」标签',
  setup(ctx) {
    ctx.ui.injectStyle(CSS, 'tag');

    const cache = new Map();
    const pendingRows = new Set();
    let frame = 0;
    const raf = typeof requestAnimationFrame === 'function' ?
      requestAnimationFrame : ((fn) => setTimeout(fn, 16));
    const caf = typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame : clearTimeout;

    const tagOf = (row) => row.querySelector('.plugin-no-forward-tag');

    const addTag = (row, peerId) => {
      if(tagOf(row)) return;
      const title = row.querySelector('.dialog-title .user-title') || row.querySelector('.dialog-title');
      if(!title) return;
      const tag = document.createElement('span');
      tag.className = 'plugin-no-forward-tag';
      tag.dataset.peerId = peerId;
      tag.textContent = '限制转发';
      title.append(tag);
    };

    const processRow = (row) => {
      if(!row.isConnected) return;
      const title = row.querySelector('.dialog-title .user-title') || row.querySelector('.dialog-title');
      if(!title) return; // the Archived Chats entry and other non-dialog rows

      const peerId = row.dataset.peerId;
      if(!peerId) {
        tagOf(row)?.remove();
        return;
      }

      const existing = tagOf(row);
      if(existing && existing.dataset.peerId === peerId) return;
      existing?.remove();

      if(cache.get(peerId) === true) {
        addTag(row, peerId);
        return;
      }
      if(cache.has(peerId)) return; // false, or a request already in flight

      cache.set(peerId, 'pending');
      let answer;
      try {
        answer = ctx.peers.isNoForwards(+peerId);
      } catch(e) {
        answer = Promise.resolve(false);
      }

      Promise.resolve(answer).then((restricted) => {
        cache.set(peerId, !!restricted);
        if(restricted && row.isConnected && row.dataset.peerId === peerId && !tagOf(row)) {
          addTag(row, peerId);
        }
      }, () => {
        cache.set(peerId, false);
      });
    };

    const collect = (node, rows) => {
      const element = node && node.nodeType === 1 ? node : node && node.parentElement;
      if(!element) return;
      const row = element.closest('.chatlist-chat');
      if(row) rows.add(row);
      if(element.matches?.('.chatlist-chat')) rows.add(element);
      element.querySelectorAll?.('.chatlist-chat').forEach((el) => rows.add(el));
    };

    const schedule = (row) => {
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
      const rows = new Set();
      for(const record of records) {
        const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
        if(target?.closest?.('.plugin-no-forward-tag')) continue;
        collect(record.target, rows);
        if(record.type === 'childList') {
          for(const node of record.addedNodes) collect(node, rows);
        }
      }
      rows.forEach(schedule);
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-peer-id']
    });

    document.querySelectorAll('.chatlist-chat').forEach(processRow);

    ctx.addDisposable(() => {
      observer.disconnect();
      if(frame) caf(frame);
      pendingRows.clear();
      document.querySelectorAll('.plugin-no-forward-tag').forEach((tag) => tag.remove());
    });
  }
};
