/**
 * Hide the "leave channel / group" action in a peer's details page.
 *
 * `profile-action-leave` is a stable marker tweb puts on both the action tile
 * and the same action when it overflows into the "more" menu, so one generic
 * hide rule covers either layout.
 */
export default {
  id: 'hide-leave-button',
  name: '隐藏退出按钮',
  description: '群聊/频道详情页不显示退出按钮（含 more 菜单里的那一项）',
  setup(ctx) {
    ctx.ui.hide('.profile-action-leave');
  }
};
