/**
 * Choose which rows of the top-left tools menu, and the floating compose button
 * at the bottom right, are hidden.
 *
 * Menu rows come from the engine's registry; the compose button is an ordinary
 * `ctx.ui.hide` target. Both are persisted together in this plugin's storage.
 */
import {h, onMounted, reactive} from 'vue';
import {AppButton, AppListItem, AppSwitch} from '../../vendor/lume/dist/lume.js';

const CSS = `
.tweb-plugin-settings{flex:1;display:flex;flex-direction:column;min-height:0}
.tweb-plugin-settings__list{flex:1;min-height:0;overflow:auto}
.tweb-plugin-settings__foot{flex:0 0 auto;display:flex;justify-content:flex-end;padding-top:10px}
.tweb-plugin-settings__empty{padding:16px 4px;color:var(--lume-muted);font-size:var(--lume-font-sm)}
`;

/** Non-menu UI this plugin can hide, with a stable selector in tweb. */
const EXTRA_TARGETS = [{
  id: 'fab-new-menu',
  label: '右下角悬浮编辑按钮',
  selector: '.btn-new-menu'
}];

export default {
  id: 'hide-menu-entries',
  name: '隐藏菜单/按钮',
  description: '选择三条杠菜单条目和右下角悬浮编辑按钮是否隐藏',
  setup(ctx) {
    ctx.ui.injectStyle(CSS, 'settings');

    const KEY = 'hidden';
    let hidden = new Set(ctx.storage.get(KEY, []));
    const extraHandles = new Map();

    const applyExtras = () => {
      for(const target of EXTRA_TARGETS) {
        const shouldHide = hidden.has(target.id);
        const handle = extraHandles.get(target.id);
        if(shouldHide && !handle) {
          extraHandles.set(target.id, ctx.ui.hide(target.selector));
        } else if(!shouldHide && handle) {
          handle();
          extraHandles.delete(target.id);
        }
      }
    };

    const apply = () => {
      ctx.menu.tools.setHidden([...hidden]);
      applyExtras();
    };

    apply();

    // The menu hiding is cleared by the engine when the plugin is disabled;
    // only the extra targets' style elements need their own cleanup.
    ctx.addDisposable(() => {
      for(const off of extraHandles.values()) off();
      extraHandles.clear();
    });

    const state = reactive({entries: []});

    const refresh = () => {
      const menuEntries = ctx.menu.tools.entries()
      .filter((entry) => entry.hideable !== false)
      .map((entry) => ({
        id: entry.id,
        // * say which menu a row belongs to: both menus share this switch list
        label: (entry.menu === 'archive' ? '已归档页 · ' : '主菜单 · ') + (entry.label || entry.id),
        kind: 'menu',
        hidden: hidden.has(entry.id)
      }));
      const extraEntries = EXTRA_TARGETS.map((target) => ({
        id: target.id,
        label: target.label,
        kind: 'extra',
        hidden: hidden.has(target.id)
      }));
      state.entries = [...extraEntries, ...menuEntries];
    };

    const setEntry = (entry, value) => {
      const next = new Set(hidden);
      if(value) next.add(entry.id);
      else next.delete(entry.id);
      hidden = next;
      entry.hidden = value;
      ctx.storage.set(KEY, [...next]);
      apply();
    };

    const SettingsPage = {
      setup() {
        onMounted(refresh);
        return () => h('div', {class: 'tweb-plugin-settings'}, [
          h('div', {class: 'tweb-plugin-settings__list'}, state.entries.length ?
            state.entries.map((entry) => h(AppListItem, {
              title: entry.label || entry.id,
              haptic: 'none'
            }, {
              trailing: () => h(AppSwitch, {
                modelValue: entry.hidden,
                'onUpdate:modelValue': (value) => setEntry(entry, !!value)
              })
            })) :
            h('div', {class: 'tweb-plugin-settings__empty'}, '还没有菜单数据：先打开一次左上角菜单，再回来点「刷新列表」')
          ),
          h('div', {class: 'tweb-plugin-settings__foot'}, [
            h(AppButton, {
              size: 'sm',
              variant: 'ghost',
              haptic: 'none',
              onClick: refresh
            }, () => '刷新列表')
          ])
        ]);
      }
    };

    ctx.settings.define(SettingsPage, {title: '隐藏入口'});
  }
};
