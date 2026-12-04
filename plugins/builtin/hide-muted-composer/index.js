/**
 * Hide the whole composer in a muted channel.
 *
 * A broadcast channel you cannot post in replaces the composer with a plate
 * holding the Unmute action (and gift / direct-messages buttons). When that
 * plate is shown while the channel is muted, tweb marks the composer root with
 * `channel-mute-plate-muted`; the plugin hides the entire bar, so the message
 * list gets the space. Unmuting removes the marker and the bar comes back.
 *
 * While messages are selected (the long-press toolbar is up) the bar is kept:
 * hiding it moves the toolbar/layout out of place, which is where the local
 * forward and other toolbar buttons go missing.
 */
const CSS = `
html:not(.plugin-selection-active) .chat-input.channel-mute-plate-muted:not(.is-selecting) {
  display: none !important;
}
/* keep every toolbar button visible next to the growing selection count */
.search-super-selection-container .search-super-selection-count {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.search-super-selection-container .plugin-selection-button {
  flex: 0 0 auto;
}
`;

export default {
  id: 'hide-muted-composer',
  name: '静音频道隐藏发送栏',
  description: '频道静音并显示「取消静音」时，隐藏整个消息发送栏',
  setup(ctx) {
    ctx.ui.injectStyle(CSS, 'hide');

    const root = document.documentElement;
    const sync = () => {
      root.classList.toggle(
        'plugin-selection-active',
        !!document.querySelector('.search-super-selection-container, .chat-input.is-selecting')
      );
    };

    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.body, {childList: true, subtree: true});

    ctx.addDisposable(() => {
      observer.disconnect();
      root.classList.remove('plugin-selection-active');
    });
  }
};
