/**
 * Local forward: download a message's media to TgData, then upload it again to
 * the chosen chat. The button joins the long-press selection toolbar; the work
 * itself (album snapshot, lowest video quality, queue, downloads, re-upload)
 * lives in the host's local-forward pipeline, and the queue/history dashboard is
 * a separate Go page at /local-forward/ui/.
 */
import {h, reactive} from 'vue';
import {AppButton, AppListItem, AppSwitch} from '../../vendor/lume/dist/lume.js';

const CSS = `
/* the chat selection plate keeps Forward and the plugin buttons in one right slot */
.selection-container-right{display:flex;align-items:center;gap:.5rem;flex:0 0 auto}
.selection-container-right .btn-icon{flex:0 0 auto}
.local-forward-settings{flex:1;display:flex;flex-direction:column;min-height:0}
.local-forward-settings__list{flex:1;min-height:0;overflow:auto}
.local-forward-settings__foot{padding-top:10px}
.local-forward-settings__note{padding:10px 4px 0;font-size:var(--lume-font-sm);color:var(--lume-muted);line-height:1.5}
`;

export default {
  id: 'local-forward',
  name: '本地转发',
  description: '把消息媒体先缓存到本机，再原样发送到指定频道；任务进后台队列',
  defaultOn: true,
  setup(ctx) {
    ctx.ui.injectStyle(CSS, 'settings');

    let showButton = ctx.storage.get('showButton', true);
    let offButton = null;

    const registerButton = () => {
      offButton?.();
      offButton = null;
      if(!showButton) return;
      offButton = ctx.selection.addButton({
        id: 'local-forward',
        icon: 'download',
        label: '本地转发',
        onClick: () => {
          void ctx.localForward.start().catch((err) => {
            console.error('[local-forward] start failed', err);
          });
        }
      });
    };

    registerButton();
    void Promise.resolve(ctx.localForward.startRunner()).catch((err) => console.error('[local-forward] runner', err));

    // * the dashboard lives in its own tab: it asks this tab to jump to a sent
    // * message, so the client switches chats instead of loading a second copy
    let openChannel = null;
    try {
      openChannel = new BroadcastChannel('tweb-local-forward');
      // * Node's BroadcastChannel keeps the process alive; browsers have no
      // * unref, and a page's lifetime does not depend on it anyway
      openChannel.unref?.();
      openChannel.onmessage = (event) => {
        const data = event.data || {};
        if(data.type !== 'open-message' || !data.peerId || !data.mid) return;
        const reply = (ok, error) => {
          try {
            openChannel.postMessage({type: 'ack', token: data.token, ok, error});
          } catch(e) {}
        };
        void Promise.resolve(ctx.localForward.openMessage(String(data.peerId), +data.mid))
        .then(() => reply(true), (error) => reply(false, String(error?.message || error)));
      };
    } catch(e) {
      openChannel = null;
    }
    ctx.addDisposable(() => {
      try {
        openChannel?.close();
      } catch(e) {}
    });

    ctx.addDisposable(() => {
      offButton?.();
      void Promise.resolve(ctx.localForward.stopRunner()).catch(() => {});
    });

    const state = reactive({showButton});

    const setShowButton = (value) => {
      showButton = !!value;
      state.showButton = showButton;
      ctx.storage.set('showButton', showButton);
      registerButton();
    };

    const openDashboard = () => {
      window.open('/local-forward/ui/', '_blank', 'noopener');
    };

    // * a row in the tools menus (the top-left one and the Archived Chats page)
    const offDashboardItem = ctx.menu.tools.addItem({
      id: 'local-forward-dashboard',
      icon: 'download',
      text: '本地转发后台',
      onClick: openDashboard
    });
    if(offDashboardItem) ctx.addDisposable(offDashboardItem);

    const SettingsPage = {
      setup() {
        return () => h('div', {class: 'local-forward-settings'}, [
          h('div', {class: 'local-forward-settings__list'}, [
            h(AppListItem, {title: '在长按工具条显示“本地转发”', haptic: 'none'}, {
              trailing: () => h(AppSwitch, {
                modelValue: state.showButton,
                'onUpdate:modelValue': (value) => setShowButton(!!value)
              })
            }),
            h(AppListItem, {title: '任务后台', description: '队列、历史、缓存、数据目录', haptic: 'none'}, {
              trailing: () => h(AppButton, {
                size: 'sm',
                variant: 'ghost',
                haptic: 'none',
                onClick: openDashboard
              }, () => '打开')
            })
          ]),
          h('div', {class: 'local-forward-settings__foot'}, [
            h(AppButton, {size: 'sm', onClick: openDashboard}, () => '打开任务后台')
          ]),
          h('div', {class: 'local-forward-settings__note'},
            '点“本地转发”会先打开正常转发选择窗口选目标频道，然后把整条消息（含相册）加入队列。' +
            '视频取 Telegram 现成的最低画质；发送成功后是否删缓存，在任务后台的设置里改。')
        ]);
      }
    };

    ctx.settings.define(SettingsPage, {title: '本地转发'});
  }
};
