# 本地转发与任务队列设计方案 v3（按你的选择定稿）

> 目标：在 tweb 长按工具条新增“本地转发”。一条消息（文本、图片、视频、文件，含整组相册）算一个任务，进入 Go 持久化队列，严格按顺序执行；本地数据落到可配置的 TgData 根目录；视频取现成最低画质，不做转码；任务页面是独立的 Go 页面，新标签页打开；所有删除/修改都要确认弹窗。

## 0. 已确认的决策

| 项目 | 决定 |
|---|---|
| 部署平台 | Android / Linux / Windows 都要支持 |
| 默认目录 | 编译时参数可覆盖；运行时设置优先 |
| Android 文件选择器初始位置 | `/storage/emulated/0/`，`0/10/...` 自动探测可用的用户目录 |
| Linux 文件选择器初始位置 | `/` |
| Windows 文件选择器初始位置 | 盘符列表（默认 `C:\`） |
| 选择器能力 | 可输入路径/链接跳转，校验目录是否存在、是否可写 |
| Android 数据根默认 | `/storage/emulated/0/Documents/AppData/TgData/` |
| Linux 数据根默认 | `/opt/tgwebk/TgData/` |
| Windows 数据根默认 | `%APPDATA%\TgWebK\TgData\` |
| TgData 的创建 | 选择父目录后自动创建/使用 `<父目录>/TgData`；若选中的目录本身叫 TgData 则直接使用 |
| 任务页面 | 独立的 Go 页面，新标签页打开；插件只放入口，不在插件面板内嵌 |
| 目标频道 | 打开官方转发选择窗口选聊天（支持搜索、最近、话题），可记住上次目标 |
| 视频画质 | Telegram `alt_documents` 里现成的最低画质；没有多版本用原文件；**不做 ffmpeg 转码** |
| 发送成功后删缓存 | 设置项，默认关 |
| 并发 | 严格 1：一条消息全部发送完成，才处理下一条 |
| 队列 | 持久化、暂停/继续/取消/重试/置顶、历史留痕、筛选 |
| 确认策略 | 删除/修改/清空/改目录/取消任务都要弹窗确认 |

## 1. 目录布局（数据根 = TgData）

```
<TgData>/
  settings.json                 服务设置（数据根、缓存上限、删除策略等）
  local-forward/
    cache/<sha256>.bin          媒体缓存，统一 .bin
    cache/<sha256>.json         同 id 的元数据 sidecar
  tasks/
    queue.json                  当前队列
    history.json                完成/失败/取消的历史
    logs/<taskId>.jsonl         每任务的步骤留痕
  exports/                      预留给其它功能的导出
```

- 媒体缓存文件统一 `.bin`；未来导出功能可以按自己的格式放 `exports/`。
- 所有写入：`*.tmp` → `rename`；sha256 去重；容量上限按最久未用清理。

## 2. 架构

```
tweb 页面 (https://<ip>:8443)
  ├─ 长按工具条「本地转发」→ 生成任务快照 → POST /local-forward/tasks
  ├─ 页面内 runner：claim → 下载 → 缓存 → 回读 → 上传发送 → 回报状态
  └─ 打开任务后台（/local-forward/ui/，Go 页面，新标签页）

Node 静态服务器 :8443
  └─ /local-forward/* 反向代理（注入令牌）──▶ Go 服务 127.0.0.1:8787
                                               ├─ 数据根/缓存/队列/历史
                                               ├─ 文件选择器（Go 实现）
                                               └─ 任务后台页面
```

- 执行器必须在页面：下载和发送复用 tweb 的 Telegram 会话与 managers；Go 不实现 MTProto。
- 队列、历史、目录选择、任务后台在 Go：独立于聊天页面长期存在，重启页面不丢。
- 同源代理解决混合内容/CORS；Go 只监听回环并校验代理令牌。
- 浏览器、Node、Go 默认在同一台机器（“本地”转发）；远程部署时缓存落在服务端，需要另行说明。

## 3. 跨平台目录与文件选择器（Go 实现）

### 3.1 默认根与覆盖顺序

1. 设置里显式配置的目录（`settings.json`）；
2. 启动参数 `-data-root`；
3. 编译期默认值（`-ldflags "-X main.defaultDataRoot=..."`）；
4. 平台默认：

| 平台 | 选择器起始目录 | 默认数据根 |
|---|---|---|
| Android | `/storage/emulated/<uid>/`，自动探测 `0/10/...` 中可访问的 | `/storage/emulated/<uid>/Documents/AppData/TgData/` |
| Linux | `/` | `/opt/tgwebk/TgData/` |
| Windows | 盘符列表，默认 `C:\` | `%APPDATA%\TgWebK\TgData\` |

- Android 的 `uid` 探测：列举 `/storage/emulated/*` 的纯数字目录，依次尝试 `stat`/写测试，优先用户目录；失败回退 `/sdcard`（通常是 `0` 的软链）。
- 选择父目录后，服务自动创建 `<父目录>/TgData/`；如果选中的目录名已经是 `TgData`，直接作为根。
- 切换数据根属于危险操作：确认弹窗说明影响（现有缓存/队列不会自动迁移，可选择“仅切换”或“迁移”后续版本再做）。

### 3.2 选择器能力

- 目录浏览（只列目录，不列文件，避免误选）；面包屑导航；“上一级”；
- 顶部路径输入框：可粘贴路径/链接，回车跳转；不存在或不可读时提示；
- 新建文件夹（确认）；选择当前目录（确认后写入设置）；
- 每个目录显示是否可写、剩余空间；
- Windows 先选盘符，再进入目录；Linux 从 `/` 开始；
- 浏览范围：Android 限制在 `/storage/emulated/<uid>` 与 `/sdcard` 和应用私有目录；Linux/Windows 允许整盘（服务进程权限内）。路径规范化为绝对路径，拒绝 `..` 越界与符号链接逃逸。
- API：
  - `GET /fs/browse?path=` → `{path, parent, dirs:[{name,path,writable}], roots}`
  - `GET /fs/check?path=` → `{exists, writable, freeBytes}`
  - `POST /fs/mkdir {parent, name}`（确认）
  - `POST /fs/resolve {input}` → 规范化 + 校验（供路径输入框）

## 4. 任务模型

### 4.1 快照（入队时生成）

```json
{
  "account": 1,
  "sourcePeerId": "-1001234567890",
  "sourceTitle": "频道名",
  "groupedId": "123456789",
  "targetPeerId": "-1009876543210",
  "options": {"videoQuality": "lowest", "deleteCacheAfterSend": false},
  "items": [
    {"mid": 101, "kind": "photo", "caption": "第一张", "entities": []},
    {"mid": 102, "kind": "video", "caption": "", "media": {"w": 854, "h": 480, "duration": 12}},
    {"mid": 103, "kind": "document", "fileName": "a.pdf", "size": 123456}
  ],
  "text": "独立文字（若有）"
}
```

- 快照只存描述；字节在任务执行时下载。
- 目标频道由官方转发选择器选出，可记住上次目标。
- 相册按 `grouped_id` 整组入任务，顺序按 mid。

### 4.2 状态机

```
queued → running → done
           ├─ paused（手动）→ resume → queued
           ├─ failed → retry → queued
           ├─ canceled
           └─ interrupted（页面关闭/心跳超时）→ resume
```

- 严格串行：一个任务从下载到全部发送完成，才领取下一个。
- 阶段：`prepare → download → cache → upload → send`；每阶段进度、错误、耗时落盘。
- 暂停在步骤边界生效；已缓存媒体按 sha256 跳过；重试不重复发送已成功的部分（发送阶段幂等标记）。
- `done/failed/canceled` 进历史；默认保留，手动清理需确认。

## 5. 确认策略

| 操作 | 确认 |
|---|---|
| 修改数据根 | 是 |
| 新建/删除目录、删除缓存文件 | 是 |
| 清空缓存 | 是（二次确认） |
| 删除历史/清空历史 | 是 |
| 取消正在执行的任务 | 是 |
| 暂停/继续/重试/置顶 | 否 |
| 入队（点“本地转发”） | 否，toast 提示 |

危险按钮红色，默认焦点在“取消”；Go 页面与插件使用同一套确认文案。

## 6. Go 后端 API

### 设置/目录
- `GET/PUT /settings`（dataRoot、maxCacheBytes、deleteCacheAfterSend、lastTargetPeerId）
- `GET /fs/browse`、`GET /fs/check`、`POST /fs/resolve`、`POST /fs/mkdir`、`DELETE /fs/dir`

### 缓存
- `POST /cache`（multipart: meta + file）→ `{id, sha256, size}`
- `HEAD/GET /cache/{id}`、`DELETE /cache/{id}`、`POST /cache/clear`
- `GET /cache?page=` → 列表（大小、时间、引用任务）

### 任务
- `POST /tasks` → `{id}`
- `GET /tasks?status=&kind=&q=&page=`、`GET /tasks/{id}`
- `POST /tasks/{id}/claim|heartbeat|progress|pause|resume|cancel|retry|complete|fail|move-top`
- `GET /tasks/next` → 严格串行下的下一个任务
- `POST /tasks/clear-finished`（确认）

### 健康
- `GET /health` → `{ok, version, platform, dataRoot, cacheBytes, queueLength, running}`

## 7. 前端（tweb 侧）

- 插件 `local-forward`：
  - 在长按工具条 `.selection-container-forward` 后注入“本地转发”按钮；
  - 点击 → 解析整组消息 → 生成快照 → 入队 → toast；
  - 设置页：按钮开关、打开任务后台（新标签页）、上次目标频道、画质（最低/原画）、发送成功后删缓存；
  - 数据根选择不在这里做，跳转 Go 选择器页面。
- 核心模块 `src/localForward/`：
  - 快照解析（文本/相册/文件/低画质选择）；
  - 下载（复用文件管理器/下载管理器，进度、取消、失败保留状态）；
  - 缓存 API、回读、上传发送（`sendMedia`/`sendMultiMedia`/`sendMessage`，保留属性/字幕/顺序）；
  - runner：claim/心跳/暂停/继续/失败回报；页面加载时启动（插件开启时）。
- 目标选择：调用官方 `showPickUserPopup`（和正常转发一致的窗口），记住上次选择。

## 8. 任务后台（独立 Go 页面）

- 地址：`/local-forward/ui/`，插件里点“任务后台”在新标签页打开；也可直接访问。
- 四个页签：
  1. **队列**：等待/运行/暂停；进度、阶段、目标、来源；暂停/继续/取消/重试/置顶；
  2. **历史**：完成/失败/取消；按状态、类型、日期、关键字筛选；详情含步骤日志、文件哈希、发送结果；
  3. **缓存**：占用、条目、关联任务；删除/清空（确认）；
  4. **设置**：数据根（Go 选择器）、缓存上限、发送后删除、并发（固定 1，只读展示）。
- 顶部状态条：服务状态、队列长度、运行中任务、缓存占用、数据根路径。
- 轮询 2s（后续可 SSE）。

## 9. 发送语义

- 单媒体 + 字幕 → `sendMedia`；
- 相册 → `sendMultiMedia`，按快照顺序，每项保留自己的字幕，保持一组；
- 纯文本 → `sendMessage`，保留 entities；
- 文件 → 文档发送，保留文件名/属性；
- 视频使用选中的最低画质 document 的字节与属性（宽高、时长、mime、supports_streaming）；
- 不带 `fwd_from`；失败重试按阶段幂等。

## 10. 风险与边界

- **合规**：重新上传受保护内容可能违反频道设置或 Telegram 条款，受保护内容会提示并由用户确认。
- **分区存储**：Android 上 Go 只能写应用可访问的共享目录；浏览到不可写目录会提示。
- **大文件**：页面回读 Blob 占内存；单文件先限制（如 1.5 GiB），后续可做分片。
- **页面关闭**：执行在页面内，队列在 Go；重开后继续，运行中的标记 interrupted。
- **多账号**：任务绑定账号会话，跨账号不支持。
- **服务存活**：Go 与静态服务用 `setsid nohup`；应用被杀后需重新拉起。

## 11. 分阶段实施

**Phase 0 — Go 数据服务**
- Go 单二进制：settings/health/cache（.bin、sha256、原子写、去重）；
- 跨平台默认目录与 `-data-root`；Android uid 探测；
- 目录浏览/校验/新建 API；
- Node 反代 + 令牌；curl 验证。

**Phase 1 — 目录选择器与任务后台骨架（独立页面）**
- Go 页面：目录选择器（路径输入、面包屑、新建、确认）、队列/历史/缓存/设置四页；
- 插件设置里的“任务后台”打开新标签页。

**Phase 2 — 入队与串行执行器**
- 插件按钮 → 快照 → 入队；
- runner：claim/心跳/暂停/继续/取消；严格一条完成再下一条；
- 下载、低画质选择、缓存、进度。

**Phase 3 — 发送与历史**
- 回读、上传发送（单条/相册/文件/文本）、目标频道（官方选择器）；
- 完成/失败详情、筛选、留痕。

**Phase 4 — 打磨**
- 重试/断点、容量清理、日志导出、错误提示完善。

## 12. 默认值一览（可被参数/设置覆盖）

| 项 | 默认 |
|---|---|
| Android 选择器起始 | `/storage/emulated/<uid>/`（自动探测） |
| Android 数据根 | `/storage/emulated/<uid>/Documents/AppData/TgData/` |
| Linux 选择器起始 | `/` |
| Linux 数据根 | `/opt/tgwebk/TgData/` |
| Windows 选择器起始 | 盘符列表，默认 `C:\` |
| Windows 数据根 | `%APPDATA%\TgWebK\TgData\` |
| 缓存文件后缀 | `.bin`（固定） |
| 视频画质 | 现成最低；不转码 |
| 发送后删缓存 | 关 |
| 并发 | 1（串行） |
