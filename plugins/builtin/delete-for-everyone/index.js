/**
 * "Delete for everyone" checked by default.
 *
 * The delete-messages confirmation (`popup-delete-chat`) renders its options as
 * `.popup-peer-checkbox-row` rows, and the revoke option ("Delete for all
 * members", "Also delete for X", "Unsend my messages") starts unchecked. The
 * plugin checks every unchecked option in that popup as soon as it is rendered.
 *
 * The popup class is shared by a few confirmations, but none of the others that
 * have checkboxes is affected: "pin notify" is already checked, and delete-chat /
 * send-now have no checkboxes at all.
 */
export default {
  id: 'delete-for-everyone',
  name: '删除默认所有人',
  description: '删除消息时自动勾选“为所有人删除”（群聊/频道；私聊为“同时为对方删除”）',
  // * on when added, even for someone whose saved switch list predates this plugin
  defaultOn: true,
  setup(ctx) {
    const POPUP_CLASS = 'popup-delete-chat';
    const MARK = 'pluginDeleteAll';

    const checkPopup = (popup) => {
      if(!popup || popup.dataset[MARK]) return;
      const inputs = popup.querySelectorAll('.popup-peer-checkbox-row input[type="checkbox"]');
      if(!inputs.length) return;
      for(const input of inputs) {
        // * click, not `.checked = true`: the checkbox keeps its state in a signal
        // * whose change handler is what the confirm callback reads
        if(!input.checked) input.click();
      }
      popup.dataset[MARK] = '1';
    };

    const checkNode = (node) => {
      if(!(node instanceof Element)) {
        node = node && node.parentElement;
      }
      if(!(node instanceof Element)) return;
      checkPopup(node.closest('.' + POPUP_CLASS));
    };

    const observer = new MutationObserver((records) => {
      for(const record of records) {
        if(record.type === 'childList') {
          for(const node of record.addedNodes) checkNode(node);
        } else {
          // the row's label can be filled after the row itself is attached
          checkNode(record.target);
        }
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });

    ctx.addDisposable(() => observer.disconnect());
  }
};
