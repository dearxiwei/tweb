/**
 * Hide the whole composer in a muted channel.
 *
 * A broadcast channel you cannot post in replaces the composer with a plate
 * holding the Unmute action (and gift / direct-messages buttons). When that
 * plate is shown while the channel is muted, tweb marks the composer root with
 * `channel-mute-plate-muted`; the plugin hides the entire bar, so the message
 * list gets the space. Unmuting removes the marker and the bar comes back.
 */
export default {
  id: 'hide-muted-composer',
  name: '静音频道隐藏发送栏',
  description: '频道静音并显示「取消静音」时，隐藏整个消息发送栏',
  setup(ctx) {
    ctx.ui.hide('.chat-input.channel-mute-plate-muted');
  }
};
