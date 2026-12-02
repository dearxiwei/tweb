# tweb（Telegram Web K）架构分析与插件化改造方案

> 基于 `/root/tweb`（master `2e4bbb5`，layer 233）实读代码整理。
> 运行现状：Node 24.22.3 + Vite 8.3.4(rolldown)，`vite build` 58s → `dist/` 83MB，静态服务于 `:8090`。

## 1. 一句话架构

**页面线程只做 UI + 状态镜像；真正的 Telegram 协议栈跑在 SharedWorker 里，按账号（1~4）各养一套 manager；页面通过 Proxy→RPC 调 worker，worker 通过 mirror 把状态推回页面。**

```
index.html
  └─ src/index.ts                     ← 唯一模块图根
       ├─ rootScope                   ← 全局事件总线 + managers 持有者
       ├─ apiManagerProxy             ← 与 SharedWorker 的 RPC/镜像通道
       ├─ Solid stores (appState/appSettings)
       └─ 命令式 UI 单例：appImManager / appSidebarLeft / appSidebarRight / ChatBubbles
                    ▲ manager RPC + mirror
                    │
     SharedWorker: src/lib/mainWorker/index.worker.ts
       ├─ ApiManager (MTProto: networker/transports/authorizer/PFS)
       ├─ ~60 个 appXxxManager × 账号槽位 1..4（各自一个 RootScope）
       └─ appStateManager → IndexedDB / cacheStorage / encryptedStorage
     ServiceWorker: src/lib/serviceWorker/index.service.ts（媒体、缓存、推送、分享）
     Threaded Workers: crypto / lottie
```

关键文件：

| 职责 | 文件 |
|---|---|
| 启动链 | `src/index.ts:436` → `src/pages/bootstrapIm.ts:22` → `src/lib/appDialogsManager.ts:279` → `src/lib/appImManager.ts:384` |
| 依赖注入 | `src/lib/getProxiedManagers.ts:124-191`（Proxy），`src/lib/appManagers/createManagers.ts:68` |
| 事件总线 | `src/helpers/eventListenerBase.ts:64`，`src/lib/rootScope.ts:302`（事件名 `:34-296`） |
| 网络 | `src/lib/mtproto/networker.ts:419`，`src/lib/appManagers/apiManager.ts:693` |
| updates | `src/lib/appManagers/apiUpdatesManager.ts:205 / 634 / 818` |
| 存储 | `src/lib/storage.ts`，`src/lib/files/idb.ts`，`src/lib/encryptedStorageLayer.ts` |
| 生成物 | `src/layer.d.ts`（schema → TS），`src/lib/settingsSearch/generated.ts` |

规模：`src` 下 4,113 个 ts/tsx/scss、848k 行；剔除 tests/vendor/生成物约 607k 行；`components` 36 万行，`appManagers` 5.9 万行，单个 `bubbles.ts` 1.6 万行。

## 2. 现有架构的三个特征

1. **双层状态**：worker 侧 manager 是唯一真相（AGENTS.md 明确 "Managers are the source of truth"），页面侧只有 Solid store 镜像，禁止 UI 直接 `invokeApi`。
2. **命令式 UI 为主**：真正的大界面（聊天、气泡、输入框、侧栏）是类 + DOM 操作；Solid 只覆盖局部（tab、popup、设置页、富文本）。
3. **没有插件系统**：全仓无 manifest/loader/hook API。外部代码只有 `widget-sandbox`（mini-app 隔离），不是宿主扩展。

但已经有一批"注册表"式的接缝，可以直接复用：

| 接缝 | 位置 | 能用它干什么 |
|---|---|---|
| tab 注册表 | `src/components/solidJsTabs/tabs.ts` + `scaffoldSolidJSTab` | 新增左栏/右栏/设置 tab |
| 设置子页数组 | `src/components/sidebarLeft/tabs/settings.tsx:250` | 设置页加一级入口 |
| 设置搜索 registry | `src/lib/settingsSearch/registry.ts` | 新设置项被搜索到（需生成器重建） |
| 内部链接映射 | `src/lib/internalLink.ts:5` + `internalLinkProcessor.ts:2074` | 自定义 `tg://` 协议 |
| 弹窗 | `src/components/popups/indexTsx.tsx:920`（`createPopup`） | 新增 popup |
| 右键菜单 | `src/components/chat/contextMenu.ts:822` | 消息右键项 |
| 顶栏 plate | `src/components/chat/topbarPlates.ts:24` | 顶栏提示条 |
| 附件菜单 | `src/components/chat/input.ts:1470` | 输入框附件项 |
| 消息旁按钮 | `bubbles.ts:10718`（`.bubble-beside-button`） | 消息角标/按钮 |
| 消息后处理 | `bubbles.ts:8436` `safeRenderMessage({processResult})` | 改写/追加渲染结果 |
| 管理器生命周期 | `createManagers.ts:168-190` 的 `after()` | 新 manager 或包装现有 manager |
| 全局事件 | `rootScope`（`settings_updated`/`message_*` 等） | 被动监听 |
| 构建期插件 | `vite.config.ts:261` plugins 数组 | overlay / 虚拟模块 |

## 3. 插件化的三条路线

### A. 轻量运行时插件（推荐）

新增目录 + 单一钩子，主干只改 1~2 个文件：

```
src/plugins/
  types.ts        ← 插件契约
  runtime.ts      ← 加载、启停、错误隔离、样式注入
  api.ts          ← 对外能力门面（事件/managers/UI 槽位）
  hello/index.ts  ← 示例插件
```

加载点：`src/pages/bootstrapIm.ts` 的 `appDialogsManager.start()` 之后（此时 managers/UI 都就绪），或 `src/index.ts:478` 之后做早期钩子。

```ts
// src/plugins/runtime.ts
const modules = import.meta.glob('/src/plugins/*/index.ts');

export async function loadPlugins() {
  const enabled = new Set(JSON.parse(localStorage.getItem('tweb_plugins') ?? '[]'));
  for (const [path, load] of Object.entries(modules)) {
    const plugin = (await load() as any).default as TwebPlugin;
    if(!enabled.has(plugin.id)) continue;
    try {
      await plugin.setup(createContext(plugin.id));
    } catch(e) {
      console.error('[plugin]', plugin.id, e);
    }
  }
}
```

插件契约（按需扩展，不要一次做大）：

```ts
export interface TwebPlugin {
  id: string;
  setup(ctx: PluginContext): void | Promise<void>;
  dispose?(): void;
}

export interface PluginContext {
  onEvent: <K extends keyof BroadcastEvents>(name: K, cb: (...a: any[]) => void) => void;
  managers: TabManagers;                       // 只读代理
  addSettingsTab(cfg: SubTabConfig): void;
  addSidebarMenuButton(btn: MenuButton): void;
  addContextMenuButton(make: (msg: Message) => ChatContextMenuButton | void): void;
  onMessageRendered(cb: (ctx: BubbleContext) => void): void;
  addStrings(strings: Record<string, string>): void;
  injectStyle(css: string): void;
}
```

优点：单个 diff 点、插件独立目录、可运行时开关、可后续做外部 URL 插件。
代价：需要在 `api.ts` 里为每个槽位写适配代码；若要做消息级钩子，得在一两处核心文件加 `hook.invoke(...)`。

### B. 事件总线型（零主干改动，能力最弱）

只加一个 `src/lib/plugins/loader.ts`，插件完全靠 `rootScope.addEventListener` + 手动插 DOM。适合纯监听（统计、通知、自动回复草稿），不适合正式 UI。

### C. 构建期 overlay（无运行时开销）

`plugins/` overlay + 自写 Vite 插件（alias / 虚拟模块 / 自动收集入口），在 `vite.config.ts` 注册。产物是定制 bundle，不能线上开关，但零运行时成本、可 tree-shake。适合"长期分叉定制"，不适合"装/卸插件"。

### D. 沙箱插件（不可信第三方）

复用 `src/vendor/widget-sandbox` + QuickJS，宿主只暴露 postMessage 能力面。安全但 API 面窄、调试成本高，建议等 A 稳定后再做。

## 4. 建议的落地顺序

1. **先做门面，不加钩子**：`runtime.ts` + `api.ts`，只用现有注册表（tab/settings/popup/右键菜单/事件），验证 1 个示例插件。
2. **补 3 个高价值钩子**（每个只需几行）：
   - worker 侧包 `apiManager.invokeApi`（请求/响应/错误）——在 `createManagers.ts` 的 `after()` 里；
   - 包 `apiUpdatesManager.processUpdateMessage`（所有 updates）；
   - 页面侧 `safeRenderMessage({processResult})`（消息渲染后）。
3. **加开关与隔离**：`?plugins=1`（`src/config/debug.ts`）+ `localStorage` 清单 + 单插件 try/catch；插件禁用不影响启动。
4. 需要外部插件时再开 `import(/* @vite-ignore */ url)` 与 CSP 调整（`index.html:9` 的 `style-src`）。

## 5. 必须注意的约束（否则很快痛苦）

- **fork 只有 1 个 squash commit，无法和上游合并**：所有改动尽量"加文件 + 单点调用"，避免散改核心文件；否则下次拉新版本只能整目录替换。
- **生成物禁止手改**：`src/layer.d.ts`、`lang.ts`('s strings)、`settingsSearch/generated.ts`、`*.module.d.scss.ts`。插件新增设置项后需跑 `src/scripts/generate_settings_search.js`。
- **ratchet 测试会拦人**：`importGraphBudget.test.ts`（导入图）、`popupSandboxCoverage.test.ts`（popup 必须有 story）、`settingsSearchIndex.test.ts`。
- **lint 规则**：oxlint 的 `tweb/managers-before-await` 要求跨 `await` 前 `bindManagersToSession`；UI 禁止直接 `apiManager.invokeApi`。
- **顶层单例导入禁令**：组件不能顶层 import `appImManager`/`appSidebarLeft`/`tabs`，必须走 `hotReloadGuard`。
- **新增代码风格**：2 空格、单引号、`if(cond)` 无空格、别名 `@lib` `@components`；样式用 `.module.scss` + CSS 变量，不硬编码颜色。
- **服务端/协议相关**：自定义 API 方法要先进 `src/scripts/in/schema.json` 再跑 `schema.js`，否则序列化层没有 method id。

## 6. 最小示例：插件加一个"消息角标 + 设置入口"

```ts
// src/plugins/msg-badge/index.ts
export default {
  id: 'msg-badge',
  setup(ctx) {
    ctx.onMessageRendered(({bubbleContainer, message}) => {
      if(!message.rawText?.includes('TODO')) return;
      const div = document.createElement('div');
      div.className = 'bubble-beside-button with-hover';
      div.textContent = '★';
      bubbleContainer.append(div);
    });
  }
} satisfies TwebPlugin;
```

对应的设置入口、样式注入、i18n 字符串都可以通过 `ctx` 完成，插件目录之外零改动（前提是第 2 步的 3 个钩子已就位）。

## 7. 现状结论

- 架构成熟、边界清晰（worker/manager/UI 三层），适合加法式扩展，不适合大改。
- 真正缺的不是"扩展点"（接缝很多），而是**统一的注册入口 + 稳定事件面 + 生命周期管理**。
- 插件化的正确姿势：**一个 loader + 一个能力门面 + 少量核心钩子**，而不是重写 UI 或引入第三方插件框架。
