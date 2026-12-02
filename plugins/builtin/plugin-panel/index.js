/**
 * The plugin panel itself is a plugin — and it is required: it cannot be
 * switched off, because it is the entry point for every other plugin.
 *
 * The menu is opened from the top-left tools menu and is a modal floating menu
 * from the engine: a full-viewport mask blocks the app beneath, the panel sits
 * on a higher layer, and both follow tweb's light/dark theme.
 */
import {h} from 'vue';
import {AppButton, AppCard, AppListItem, AppSwitch, AppTag} from '../../vendor/lume/dist/lume.js';

const CSS = `
.tweb-plugin-trigger{display:inline-flex;align-items:center;margin-left:6px}
.tweb-plugin-panel{width:100%;height:100%;display:flex;flex-direction:column}
.tweb-plugin-panel .lume-card{height:100%;display:flex;flex-direction:column;min-height:0}
.tweb-plugin-list{flex:1;min-height:0;overflow:auto}
.tweb-plugin-row-actions{display:flex;align-items:center;gap:8px}
.tweb-plugin-panel__foot{flex:0 0 auto;display:flex;align-items:center;gap:8px;padding-top:10px}
.tweb-plugin-panel__hint{font-size:11px;color:var(--lume-muted)}
`;

export default {
  id: 'plugin-panel',
  name: '插件面板',
  description: '三条杠菜单入口；内置插件，不可关闭',
  required: true,
  setup(ctx) {
    ctx.ui.injectStyle(CSS, 'panel');

    const state = ctx.plugins.state;
    let menu;

    const Panel = {
      setup() {
        return () => h('div', {class: 'tweb-plugin-panel'}, [
          h(AppCard, {
            title: '插件',
            subtitle: '通过插件引擎接口加载',
            glass: true,
            pad: true
          }, {
            extra: () => h(AppButton, {
              size: 'sm',
              variant: 'ghost',
              haptic: 'none',
              onClick: () => menu?.close()
            }, () => '×'),
            default: () => [
              h('div', {class: 'tweb-plugin-list'}, state.items.map((item) => h(AppListItem, {
                title: item.name,
                subtitle: item.description,
                haptic: 'none'
              }, {
                trailing: () => h('div', {class: 'tweb-plugin-row-actions'}, [
                  item.hasSettings ? h(AppButton, {
                    size: 'sm',
                    variant: 'ghost',
                    haptic: 'none',
                    onClick: () => ctx.settings.open(item.id)
                  }, () => '设置') : null,
                  item.required ?
                    h(AppTag, {variant: 'primary'}, () => '内置') :
                    h(AppSwitch, {
                      modelValue: item.enabled,
                      'onUpdate:modelValue': (value) => ctx.plugins.setEnabled(item.id, !!value)
                    })
                ])
              }))),
              h('div', {class: 'tweb-plugin-panel__foot'}, [
                h(AppTag, {variant: 'default'}, () => `engine v${ctx.version}`),
                h('span', {class: 'tweb-plugin-panel__hint'}, '控制台：twebPlugins.list()')
              ])
            ]
          })
        ]);
      }
    };

    menu = ctx.ui.floatingMenu(Panel, null, {
      top: '64px',
      left: '8px',
      width: '380px',
      maxWidth: 'calc(100vw - 16px)',
      height: '68vh',
      maxHeight: '560px',
      zIndex: 950000,
      // The mask still blocks the app beneath, but clicking it must not close
      // the menu: close with × or Escape only.
      closeOnMask: false
    });
    ctx.addDisposable(() => menu.dispose());

    // One row in tweb's top-left tools menu, rendered natively by ButtonMenu.
    const menuRemover = ctx.menu.tools.addItem({
      icon: 'tools',
      text: '插件',
      onClick: () => menu.open()
    });

    // Hosts without a native tools menu (the standalone preview) get a small
    // header button instead, so the panel can still be exercised there.
    if(!menuRemover) {
      const Trigger = {
        setup() {
          return () => h('div', {class: 'tweb-plugin-trigger'}, [
            h(AppButton, {
              size: 'sm',
              variant: 'primary',
              glass: false,
              haptic: 'tap',
              onClick: () => menu.open()
            }, () => '插件')
          ]);
        }
      };
      ctx.ui.mountInto(
        ['#column-left .item-main .sidebar-header', '.sidebar-header'],
        Trigger,
        null,
        {prepend: true}
      ).then((handle) => ctx.addDisposable(() => handle?.dispose()));
    }
  }
};
