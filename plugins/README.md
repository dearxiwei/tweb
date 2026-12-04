# tweb 插件引擎（编译期内置）

插件全部编译进 bundle，不需要运行时安装；引擎只负责**注册、启停、生命周期**和一组能力接口。`src/plugins/bridge.ts` 是核心侧唯一入口，其余全部在 `plugins/` 下。

## 目录

```
plugins/
  engine/           引擎：注册表、启停、localStorage、事件、Lume/Vue 挂载
    index.js        initPluginEngine / window.twebPlugins
    ui.js           作用域化的 Lume 样式、固定层、挂点等待
  builtin/
    plugin-panel/  三条杠菜单里的「插件」行 + 面板（它自己也是插件）
    hide-leave-button/  详情页隐藏退出群聊/频道按钮
    hide-menu-entries/  隐藏三条杠菜单条目和右下角悬浮编辑按钮（带设置页）
    no-quote-forward/  转发按钮改为无署名转发并标红
    delete-for-everyone/  删除消息时默认勾选“为所有人删除”
    hide-muted-composer/  静音频道显示“取消静音”时隐藏整个发送栏
    chat-list-mask/  列表隐藏名称/最新消息，头像替换为取色字符头像
    no-forward-tag/  给限制转发的群/频道/机器人加「限制转发」标签
    local-forward/  本地转发：媒体落地 TgData，按任务队列发到指定频道
  vendor/
    lume/          Lume 组件库（Vue 3，MIT）
    vue/           Vue 3.5 runtime ESM（MIT）
  preview/         不依赖 tweb 构建的浏览器预览（mock host）
```

## 一个插件长什么样

```js
import {h} from 'vue';
import {AppCard, AppSwitch} from '../../vendor/lume/dist/lume.js';

export default {
  id: 'my-plugin',
  name: '我的插件',
  description: '一句话说明',
  setup(ctx) {
    const menu = ctx.ui.floatingMenu(MyView, null, {height: '68vh', closeOnMask: false});
    ctx.addDisposable(() => menu.dispose());

    ctx.events.on('theme_changed', () => ctx.log('theme changed'));
  }
};
```

在 `plugins/builtin/index.js` 里 import 并按顺序放进 `builtinPlugins` 即可；面板会自动出现它的开关。

## ctx 能力

| 能力 | 说明 |
|---|---|
| `ctx.id` / `ctx.version` | 插件 id、引擎版本 |
| `ctx.events.on(name, cb)` | 订阅页面 `rootScope` 事件，返回取消函数 |
| `ctx.theme.current` | tweb 当前明暗；变化用 `events.on('theme_changed')` |
| `ctx.plugins.state/list/get/setEnabled` | 插件列表与开关；`state` 是只读 reactive |
| `ctx.settings.define(Component, {title, id})` | 声明设置页（可多页，默认 id `default`）；面板出现「设置」按钮 |
| `ctx.settings.open(pluginId?, pageId?)` | 打开设置页；省略参数开自己的默认页，面板用 `open(插件id)` |
| `ctx.settings.pages()` | 本插件声明了哪些设置页 |
| `ctx.menu.tools.addItem({id, icon, text, onClick})` | 往三条杠菜单加一行，tweb 原生 ButtonMenu 渲染 |
| `ctx.menu.tools.entries()` | 读菜单条目 `{id,label,icon,hideable}` |
| `ctx.menu.tools.hide/show/setHidden(ids)` | 本插件作用域内的菜单隐藏；多插件的集合会合并，不会互相覆盖 |
| `ctx.forward.intercept(handler)` | 接管转发（多选悬浮条、消息旁按钮）；`handler({peerIdMids, onClose})` 返回 true 表示已处理 |
| `ctx.forward.open(peerIdMids, {copy, title, onClose})` | 打开官方转发选择器；带上 `copy` 时，点中聊天即以官方 copy 语义发送（新消息、无原消息链接，相册保持分组），`title` 覆盖顶部标题 |
| `ctx.ui.floatingMenu(Component, props, opts)` | 模态悬浮菜单：遮罩阻断底层、锁滚动、层级独立、主题跟随；返回 `open/close/toggle/setOpen/dispose` |
| `ctx.ui.mountInto(selector, Component, props)` | 等目标 DOM 出现后挂进去（如 `.sidebar-header`） |
| `ctx.ui.hide(selector)` | 通用隐藏：对匹配元素（含后续渲染的）加 `display:none!important`，返回取消函数 |
| `ctx.ui.injectStyle(css, key)` | 注入插件自己的布局样式 |
| `ctx.selection.addButton({id, icon, label, onClick})` | 在长按选择工具条里加按钮，返回注销函数 |
| `ctx.localForward.start()` | 选目标频道、把当前选择（含整组相册）加入本地转发队列 |
| `ctx.localForward.startRunner/stopRunner()` | 启停任务执行器（插件开启时自动启动） |
| `ctx.storage.get/set/remove` | 按插件隔离的 localStorage |
| `ctx.addDisposable(fn)` | 注册卸载清理，插件关闭时逆序执行 |

引擎初始化时，宿主还要传 `lumeCssUrl`：tweb 里 `src/plugins/bridge.ts` 用 Vite 的 `?url` 导入 Lume CSS；独立预览页自己 `<link>` 了样式，不需要传。

## 开关与持久化

- 每个插件独立开关，状态存在 `localStorage['tweb.plugins.disabled']`（存关闭的，不存开启的）：**后来新增的插件默认开启**。旧版的 `tweb.plugins.enabled` 会在首次启动时迁移并删除；迁移时不在旧列表里、但标了 `defaultOn` 的新插件仍保持开启。
- 清单里加 `required: true` 的插件是内置必开项：引擎启动时强制启用，`setEnabled(id, false)` 返回 `false` 并拒绝关闭；面板里显示「内置」标签而不是开关。插件面板本身就是这样。
- 悬浮菜单由引擎的 `ctx.ui.floatingMenu` 创建：遮罩层在应用内容之上、面板在遮罩之上，打开时页面滚动被锁。`closeOnMask` 默认 `true`；插件面板传 `false`，点外部只挡操作、不关闭，用 × 或 `Escape` 关。
- 悬浮菜单给的是固定尺寸（插件面板：宽 380px、高 68vh 上限 560px），不会因为内容少而缩短；列表在面板内部滚动。
- Lume 的 token 由引擎映射到 tweb 的主题变量（`--surface-color`、`--background-color`、`--primary-text-color`、`--secondary-text-color`、`--border-color`、`--primary-color`、`--danger-color`），因此面板的颜色、强调色和明暗都跟随 Telegram Web K 的主题；`--lume-on-primary` 按强调色自动算对比色，并在 `theme_changed` 时重算。
- 三条杠菜单的每个原生条目都有稳定 id（`archive`、`saved`、`contacts`、`settings`…；账号/机器人是 `account-N`/`bot-…`）；插件注册的条目 id 默认是 `plugin-<插件id>`。required 插件自己的入口标为 `hideable: false`，防止把插件面板锁在菜单外。
- `ctx.menu.tools` 的隐藏按插件分开存，多个插件的选择取并集；插件被禁用时引擎清掉它的隐藏，重新启用由插件自己从 storage 恢复。
- 设置页可以声明多页（`define` 的 `id`）；面板的「设置」打开默认页，插件也可 `ctx.settings.open(undefined, 'page')` 打开指定页。
- 设置页标签取自菜单项时，会去掉 `tgico` 图标字符和私有区字符，避免出现缺字方框。
- 隐藏菜单项插件还提供右下角 `.btn-new-menu` 悬浮编辑按钮的开关。
- 无引用转发插件拦截多选悬浮条、消息旁、媒体查看器和右键转发；用 **复制成新消息**（`copyMessagesToPeer`）发送，消息没有 `fwd_from`，不显示“转发自…”，也不会跳回原群。
- 操作保持官方选择器：在「无引用转发」里**点中一个聊天就直接按官方 copy 语义发出**，不跳转、不需要再按一次发送；同一 `grouped_id` 的图片/视频用 `messages.sendMultiMedia` 一次发出，保持相册分组。
- 文本、图片、视频、文件、通讯录走复制；富文本尽量保留格式，失败时退为同文本的复制；轮询、位置等没有输入对应的类型会明确报错。**不会退化成普通转发**——插件开着时只有无引用复制或错误提示。选择器顶部标题显示「无引用转发」，按钮红色标记；插件关闭后拦截、标题和红色样式一起消失。
- 删除默认所有人：删除消息的确认弹窗一出现，就把其中的勾选项（群/频道的「为所有人删除」、私聊的「同时为对方删除」）自动勾上；普通聊天里其它共用同一个弹窗壳的确认（置顶通知等）不受影响。
- 静音频道隐藏发送栏：广播频道不能发言、且处于静音时，底部会出现带「取消静音」的控制板；插件把整个 `.chat-input` 发送栏隐藏，把空间让给消息列表。点「取消静音」后控制板消失，标记类 `channel-mute-plate-muted` 被移除，发送栏自动恢复。
- 聊天列表伪装：列表里的名称和/或最新消息文本用 CSS 隐藏（不改变行高），头像用一个绝对定位的圆形块覆盖：底色取原头像图片 16×16 采样的平均色（跨域读不到时按名称生成色相），文字规则是中文取一个字、英文取两个字母、中英混合各取一个。三个开关都在设置页里。
- 限制转发标签：列表行的 `data-peer-id` 交给 `appPeersManager.noForwards` 判断（频道/群组的保护内容、机器人的禁止转发），为真的行在名字后面加一个跟随主题的「限制转发」小标签；结果按 peer 缓存，列表变更每帧批量处理一次。
- 设置页由引擎用同一个悬浮菜单壳打开，层级在插件面板之上；`Escape` 只关最上面一层，遮罩同样阻断底层操作。
- 本地转发：长按工具条的按钮打开正常转发选择窗口选目标，把整条消息（文本/图片/视频/文件，含整组相册）入 Go 任务队列；视频取 `alt_documents` 现成最低画质；任务页在 `/local-forward/ui/`（独立 Go 页面），队列串行、可暂停/继续/取消/重试，历史可筛选。数据根默认 `TgData`，缓存文件统一 `.bin`。
- 面板本身也是插件；关掉它之后入口就消失了，用控制台恢复：

```js
twebPlugins.list()                    // 看状态
twebPlugins.enable('plugin-panel')    // 重新打开面板
twebPlugins.disable('plugin-panel')
twebPlugins.reset()                   // 清空开关记录，全部恢复默认
twebPlugins.off()                     // 整引擎停止（刷新后生效）
```

- `?plugins=1` 会忽略已保存状态，本次加载全部启用。
- 整引擎关闭标记：`localStorage['tweb.plugins.off'] = '1'`。

## UI 规则

- 插件 UI **只用 Lume 组件**（`AppButton`/`AppCard`/`AppSwitch`/`AppListItem`/`AppTag`…），不 import tweb 组件，也不另造组件库。
- 不要调用 Lume 的 `createLume()`：它会把 `.lume`、`.dark` 写到 `<html>`，影响 tweb 的文本选择。引擎挂载器只给插件容器加 `.lume` + `data-theme`，样式天然作用域化。
- 弹层类组件（`AppSheet`/`AppDialog`/`AppDrawer`）会 Teleport 到 `body`，v1 先别用；需要浮层时用 `ctx.ui.floatingMenu` + Lume 组件。
- 复杂气泡内微 UI 不要每个气泡开一个 Vue app；用 Lume 的 token/类名做轻量 DOM。

## 核心侧改动（升级 tweb 时只需重放这些）

1. `src/index.ts`：`rootScope.managers = getProxiedManagers()` 后调用 `initPlugins()`。
2. `src/plugins/bridge.ts`：传入 rootScope 事件、主题、版本、`addToolsMenuItem`。
3. `src/plugins/menu.ts` + `src/components/sidebarLeft/index.ts`：插件菜单项在每次打开三条杠菜单前同步进原生按钮数组。
4. `vite.config.ts`：`'vue'` alias 指到 `plugins/vendor/vue/...`。
5. `tsconfig.json` / `.oxlintrc.json`：排除 `plugins`（引擎是纯 JS，类型检查不进来）。

## 预览

不构建 tweb 也能看引擎 UI：

```sh
cd plugins && python3 -m http.server 8091 --bind 0.0.0.0
# http://<手机IP>:8091/preview/
```

预览用 mock host 提供主题和空事件，挂点是一个假的 `.sidebar-header`；引擎、面板、开关、持久化都是真实代码。

## 本机构建

`/sdcard` 不能 `pnpm install`。构建副本放在应用私有目录：

```sh
tar -C <项目> -cf - --exclude=.git --exclude=public --exclude=dist --exclude=node_modules . | tar -C <私有目录> -xf -
cd <私有目录>
pnpm --config.pm-on-fail=ignore install --frozen-lockfile
pnpm exec vite build          # 产物在 dist/
```

`vite build` 只做打包；`pnpm run build` 还会跑测试、typecheck、changelog，时间更长。
