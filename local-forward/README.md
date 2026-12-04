# local-forward（Go 数据服务）

tweb 插件「本地转发」的本机服务：数据目录、媒体缓存、任务队列/历史、目录选择器与任务后台页面。发送与下载仍由 tweb 页面里的 Telegram 会话完成，本服务不实现 MTProto。

## 构建

```bash
cd local-forward
# Android（静态，无 cgo）
CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -trimpath -ldflags "-s -w" -o local-forward .
# Linux
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags "-s -w" -o local-forward .
# Windows
CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "-s -w" -o local-forward.exe .
```

编译期默认数据根可覆盖：

```bash
go build -ldflags "-s -w -X main.compileDefaultRoot=/srv/apps" ...
```

## 运行

```bash
./local-forward -addr 127.0.0.1:8787 \
  -config <config-dir>/local-forward.json \
  -token <config-dir>/token
```

- 只监听回环地址；页面通过同源反向代理访问，代理注入 `X-Local-Forward-Token`。
- 首次启动自动创建 token 文件、数据根与 `local-forward/cache`、`tasks`、`exports`。
- 数据根默认：
  - Android：`/storage/emulated/<uid>/Documents/AppData/TgData/`
  - Linux：`/opt/tgwebk/TgData/`
  - Windows：`%APPDATA%\TgWebK\TgData\`
- 设置里选择一个父目录时，服务创建/使用 `<父目录>/TgData`；选中的目录本身叫 TgData 就直接使用。

## 反向代理

页面 https://host:8443 需要把 `/local-forward/*` 代理到 `http://127.0.0.1:8787`，并添加 token 头：

```js
// Node 示例
const token = fs.readFileSync('/path/to/token', 'utf8').trim();
const proxyReq = http.request({
  host: '127.0.0.1', port: 8787,
  path: req.url.replace(/^\/local-forward/, '') || '/',
  method: req.method,
  headers: {...req.headers, host: '127.0.0.1:8787', 'x-local-forward-token': token}
}, (res) => { response.writeHead(res.statusCode, res.headers); res.pipe(response); });
req.pipe(proxyReq);
```

浏览器访问：

- 任务后台：`https://host:8443/local-forward/ui/`
- API：`https://host:8443/local-forward/api/...`

## API

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | 平台、数据根、缓存占用、队列统计 |
| GET/PUT | `/api/settings` | 数据根（`dataRootInput` 为父目录）、缓存上限、发送后删除 |
| GET | `/api/fs/browse?path=` | 目录浏览（Android 自动探测 uid；Windows 盘符） |
| GET | `/api/fs/check?path=` | 存在/可写 |
| POST | `/api/fs/resolve` | 路径/链接规范化 |
| POST | `/api/fs/mkdir` | 新建目录 |
| GET/POST | `/api/cache` | 列表 / 上传（multipart：`meta` + `file`，流式写入 `<sha256>.bin`） |
| GET/HEAD/DELETE | `/api/cache/{id}` | 读取/判断/删除 |
| POST | `/api/cache/clear` | 清空 |
| GET/POST | `/api/tasks` | 列表（`status/kind/q` 过滤）/ 入队 |
| POST | `/api/tasks/claim` | 领取下一个任务（全局串行：有 running 时返回 204） |
| GET/DELETE | `/api/tasks/{id}` | 详情 / 删除历史记录 |
| POST | `/api/tasks/{id}/{action}` | `pause resume cancel retry move-top heartbeat progress item complete fail` |
| POST | `/api/tasks/clear-finished` | 清空历史 |

缓存文件统一 `<sha256>.bin`，sidecar `<sha256>.json`；sha256 去重、原子写、容量上限按最旧清理。所有破坏性操作由 UI 二次确认。

## 任务后台界面

页面由 Vue 3 + Lume 组件渲染（`AppBar`/`AppTabs`/`AppCard`/`AppButton`/`AppTag`/`AppProgress`/`AppListItem`/`AppSwitch`/`AppInput`/`AppSelect`/`AppEmpty`/`AppSheet`/`AppToastHost`/`AppDialogHost`，确认与 toast 也用 Lume 的命令式接口）；`ui/lume.js`、`ui/lume.css`、`ui/vue.js` 随二进制一起嵌入，不需要外网依赖。

## 与 tweb 的分工

- 页面：选择消息/相册、下载媒体（`appDownloadManager`）、回读缓存、上传发送（`sendFile`/`sendGrouped`/`sendText`）、任务执行器（claim/心跳/暂停/失败回报）。
- Go：目录/缓存/队列/历史/后台页面/文件选择器；不接触 Telegram 会话。
