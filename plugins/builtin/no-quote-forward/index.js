/**
 * Turn the forward buttons into Telegram's official "no quote" forward:
 * `dropAuthor` (Hide sender name). The selection bar and the per-message
 * forward button are intercepted through the engine; no DOM click hacks.
 *
 * The red tint marks both entry points as this mode.
 */
const CSS = `
.bubble-beside-button.forward,
.bubble-beside-button.forward .tgico,
.selection-container-forward,
.selection-container-forward .tgico,
.search-super-selection-forward,
.search-super-selection-forward .tgico {
  color: var(--danger-color, #df3f40) !important;
}
`;

export default {
  id: 'no-quote-forward',
  name: '无引用转发',
  description: '多选悬浮条和消息旁的转发按钮改为无署名转发，并标红',
  setup(ctx) {
    ctx.ui.injectStyle(CSS, 'no-quote-forward');

    ctx.forward.intercept(({peerIdMids, onClose, videoTimestamp}) => {
      // copy alone already sends without any attribution; dropAuthor is for real
      // forwards and would only change the composer bar's wording here
      ctx.forward.open(peerIdMids, {
        copy: true,
        title: '无引用转发',
        onClose,
        videoTimestamp
      });
      return true;
    });
  }
};
