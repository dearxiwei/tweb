import {createApp, h, reactive, onMounted, onUnmounted} from 'vue';
import {
  createLume, AppBar, AppTabs, AppCard, AppButton, AppTag, AppProgress,
  AppListItem, AppSwitch, AppInput, AppSelect, AppEmpty, AppSpinner, AppSheet,
  AppToastHost, AppDialogHost, toast, confirm
} from './lume.js';

const API = '/local-forward/api';
const STATUS_LABEL = {
  queued: '等待', running: '运行中', paused: '已暂停', interrupted: '已中断',
  done: '已完成', failed: '失败', canceled: '已取消'
};
const KIND_LABEL = {photo: '图片', video: '视频', document: '文件', text: '文本'};
const STATUS_VARIANT = {
  queued: 'default', running: 'primary', paused: 'warning', interrupted: 'warning',
  done: 'success', failed: 'danger', canceled: 'danger'
};
const TABS = [
  {key: 'tasks', label: '任务'},
  {key: 'cache', label: '缓存'},
  {key: 'settings', label: '设置'}
];
const SUB_TABS = [
  {key: 'all', label: '全部'},
  {key: 'active', label: '进行中'},
  {key: 'failed', label: '失败'},
  {key: 'done', label: '已完成'}
];
const ACTIVE_STATUSES = ['queued', 'running', 'paused', 'interrupted'];
const FAILED_STATUSES = ['failed', 'canceled'];

async function api(path, options = {}) {
  const init = {method: options.method || 'GET'};
  if(options.body !== undefined) {
    if(options.body instanceof FormData) {
      init.body = options.body;
    } else {
      init.headers = {'Content-Type': 'application/json'};
      init.body = JSON.stringify(options.body);
    }
  }
  const res = await fetch(API + path, init);
  if(res.status === 204) return null;
  const type = res.headers.get('content-type') || '';
  const data = type.includes('application/json') ? await res.json() : await res.text();
  if(!res.ok) throw new Error((data && data.error) || res.statusText);
  return data;
}

const formatBytes = (n) => {
  if(n == null || n < 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while(n >= 1024 && i < units.length - 1) { n /= 1024; ++i; }
  return (i ? n.toFixed(1) : n) + ' ' + units[i];
};

const formatDuration = (seconds) => {
  const total = Math.max(0, Math.round(seconds || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
};

const truncate = (text, length = 40) => {
  const value = (text || '').replace(/\s+/g, ' ').trim();
  return value.length > length ? value.slice(0, length) + '…' : value;
};

/** the app's own route: open the chat at a server message id */
const messageRoute = (task, mid) => {
  return '/#/im?p=' + encodeURIComponent(task.targetPeerId) + '&post=' + mid;
};

const formatTime = (ts) => {
  if(!ts) return '—';
  const d = new Date(ts * 1000);
  const diff = Date.now() - d.getTime();
  if(diff < 60e3) return '刚刚';
  if(diff < 3600e3) return Math.floor(diff / 60e3) + ' 分钟前';
  if(diff < 86400e3) return Math.floor(diff / 3600e3) + ' 小时前';
  return d.toLocaleString();
};

const kindsOf = (task) => {
  const set = new Set();
  for(const item of task.items || []) set.add(KIND_LABEL[item.kind] || item.kind);
  if(task.text) set.add('文本');
  return [...set].join(' / ') || '—';
};

const ask = (title, message, danger = false) => confirm({
  title, message, danger,
  okText: '确认',
  cancelText: '取消'
});

const App = {
  setup() {
    const state = reactive({
      tab: 'tasks',
      sub: 'all',
      tasks: [],
      stats: {},
      health: null,
      cache: {entries: [], bytes: 0},
      settings: null,
      filter: {kind: '', q: ''},
      loading: false
    });
    const picker = reactive({show: false, path: '', data: null, busy: false});
    const detail = reactive({show: false, task: null, loading: false});
    const mkdir = reactive({show: false, value: ''});
    const form = reactive({maxGB: '', deleteAfter: false});
    let timer = 0;

    // * running is pinned, then the waiting queue in the order it will run,
    // * then paused/interrupted; failed and done are newest first
    const statusRank = (task) => {
      if(task.status === 'running') return 0;
      if(task.status === 'queued') return 1;
      if(task.status === 'paused' || task.status === 'interrupted') return 2;
      if(task.status === 'failed' || task.status === 'canceled') return 3;
      return 4;
    };

    const sortTasks = (a, b) => {
      const rankA = statusRank(a);
      const rankB = statusRank(b);
      if(rankA !== rankB) return rankA - rankB;
      return rankA <= 2 ? a.createdAt - b.createdAt : b.createdAt - a.createdAt;
    };

    const matchesSub = (task) => {
      if(state.sub === 'active') return ACTIVE_STATUSES.includes(task.status);
      if(state.sub === 'failed') return FAILED_STATUSES.includes(task.status);
      if(state.sub === 'done') return task.status === 'done';
      return true;
    };

    const visibleTasks = () => state.tasks
    .filter(matchesSub)
    .filter((t) => !state.filter.kind || (t.items || []).some((item) => item.kind === state.filter.kind))
    .filter((t) => {
      if(!state.filter.q) return true;
      const text = (t.sourceTitle || '') + ' ' + (t.sourcePeerId || '') + ' ' +
        (t.items || []).map((item) => item.fileName || '').join(' ') + ' ' + t.id;
      return text.toLowerCase().includes(state.filter.q.toLowerCase());
    })
    .sort(sortTasks);

    const openTaskMessage = (task) => {
      const mid = (task.sentIds || [])[0];
      if(!mid) {
        toast('这条任务没有可跳转的消息', {type: 'error'});
        return;
      }
      const link = messageRoute(task, mid);
      const token = Math.random().toString(36).slice(2);
      let settled = false;
      let channel = null;

      // * if the client is open in another tab, its plugin jumps in place; the
      // * dashboard only falls back to loading the route when nobody answers
      try {
        channel = new BroadcastChannel('tweb-local-forward');
        channel.onmessage = (event) => {
          const data = event.data || {};
          if(data.type !== 'ack' || data.token !== token || settled) return;
          settled = true;
          channel.close();
          if(data.ok) toast('已打开消息', {type: 'success'});
          else toast('打开失败：' + (data.error || '消息可能已删除'), {type: 'error'});
        };
        channel.postMessage({type: 'open-message', token, peerId: task.targetPeerId, mid, threadId});
      } catch(e) {
        channel = null;
      }

      if(channel) {
        setTimeout(() => {
          if(settled) return;
          settled = true;
          channel.close();
          // * a deleted message is opened as far as it can be: the client shows
          // * the chat, or says the message is gone
          location.href = link;
        }, 900);
      } else {
        location.href = link;
      }
    };

    const refreshHealth = async() => {
      try {
        state.health = await api('/health');
        state.stats = state.health.stats || {};
      } catch(e) {
        state.health = {ok: false};
      }
    };

    const refreshTasks = async() => {
      try {
        const data = await api('/tasks');
        state.tasks = data.tasks || [];
        state.stats = data.stats || state.stats;
      } catch(e) {
        toast('读取任务失败：' + e.message, {type: 'error'});
      }
    };

    const refreshCache = async() => {
      try {
        state.cache = await api('/cache');
      } catch(e) {
        toast('读取缓存失败：' + e.message, {type: 'error'});
      }
    };

    const loadSettings = async() => {
      try {
        state.settings = await api('/settings');
        const s = state.settings;
        form.maxGB = String(Math.round(((s.maxCacheBytes || 0) / (1 << 30)) * 10) / 10);
        form.deleteAfter = !!s.deleteCacheAfterSend;
      } catch(e) {
        toast('读取设置失败：' + e.message, {type: 'error'});
      }
    };

    const refreshAll = async() => {
      await refreshHealth();
      await refreshTasks();
      if(state.tab === 'cache') await refreshCache();
      if(state.tab === 'settings') await loadSettings();
    };

    const setTab = async(tab) => {
      state.tab = tab;
      if(tab === 'cache') await refreshCache();
      if(tab === 'settings') await loadSettings();
    };

    const runAction = async(action, task) => {
      try {
        if(action === 'detail') {
          detail.show = true;
          detail.loading = true;
          detail.task = null;
          detail.task = await api('/tasks/' + task.id);
          detail.loading = false;
          return;
        }
        if(action === 'open-message') {
          openTaskMessage(task);
          return;
        }
        if(action === 'cancel' && !await ask('取消任务', '取消后当前下载/上传会停止，缓存会保留，之后可以重试。', true)) return;
        if(action === 'delete') {
          if(!await ask('删除记录', '只删除这条任务记录，缓存文件保留。', true)) return;
          await api('/tasks/' + task.id, {method: 'DELETE'});
          toast('记录已删除', {type: 'success'});
          await refreshTasks();
          return;
        }
        await api(`/tasks/${task.id}/${action}`, {method: 'POST', body: {}});
        toast('已' + ({pause: '暂停', resume: '继续', retry: '重试', 'move-top': '置顶', cancel: '取消'}[action] || action), {type: 'success'});
        await refreshTasks();
      } catch(e) {
        toast('操作失败：' + e.message, {type: 'error'});
      }
    };

    const actionButton = (label, action, task, variant = 'default') => h(AppButton, {
      size: 'sm',
      variant,
      onClick: () => runAction(action, task)
    }, () => label);

    const taskCard = (task) => {
      const actions = [];
      if(task.status === 'queued') {
        actions.push(actionButton('置顶', 'move-top', task), actionButton('暂停', 'pause', task));
      } else if(task.status === 'running') {
        actions.push(actionButton('暂停', 'pause', task));
      } else if(task.status === 'paused' || task.status === 'interrupted') {
        actions.push(actionButton('继续', 'resume', task, 'primary'));
      }
      if(['queued', 'running', 'paused', 'interrupted'].includes(task.status)) {
        actions.push(actionButton('取消', 'cancel', task, 'danger'));
      }
      if(['failed', 'canceled'].includes(task.status)) {
        actions.push(actionButton('重试', 'retry', task, 'primary'), actionButton('删除记录', 'delete', task, 'danger'));
      }
      if(task.status === 'done') {
        if((task.sentIds || []).length) actions.push(actionButton('打开消息', 'open-message', task, 'primary'));
        actions.push(actionButton('删除记录', 'delete', task, 'danger'));
      }
      actions.push(actionButton('详情', 'detail', task, 'ghost'));

      const totalSize = (task.items || []).reduce((sum, item) => sum + (item.size || 0), 0);

      return h(AppCard, {class: 'lf-task', title: task.sourceTitle || task.sourcePeerId || '未知来源'}, {
        default: () => [
          h('div', {class: 'lf-row'}, [
            h(AppTag, {variant: STATUS_VARIANT[task.status] || 'default'}, () => STATUS_LABEL[task.status] || task.status),
            h('span', {class: 'lf-muted lf-small'}, '→ ' + (task.options?.targetTitle || task.targetPeerId))
          ]),
          h('div', {class: 'lf-meta'}, [
            h('span', kindsOf(task)),
            h('span', (task.items || []).length + ' 项'),
            totalSize ? h('span', formatBytes(totalSize)) : null,
            h('span', '阶段：' + (task.stage || '—')),
            h('span', formatTime(task.createdAt)),
            task.error ? h('span', {class: 'lf-error'}, task.error) : null
          ]),
          h(AppProgress, {value: task.progress || 0, max: 100, class: 'lf-progress'}),
          h('div', {class: 'lf-actions'}, actions)
        ]
      });
    };

    const empty = (title, description) => h(AppEmpty, {title, description});

    const tasksView = () => {
      const subtabs = h(AppTabs, {
        class: 'lf-subtabs',
        modelValue: state.sub,
        'onUpdate:modelValue': (v) => { state.sub = v; },
        tabs: SUB_TABS
      });

      const filters = h('div', {class: 'lf-filters'}, [
        h(AppSelect, {
          modelValue: state.filter.kind,
          'onUpdate:modelValue': (v) => { state.filter.kind = v; },
          options: [
            {label: '全部类型', value: ''},
            {label: '图片', value: 'photo'},
            {label: '视频', value: 'video'},
            {label: '文件', value: 'document'},
            {label: '文本', value: 'text'}
          ],
          placeholder: '全部类型'
        }),
        h(AppInput, {
          modelValue: state.filter.q,
          'onUpdate:modelValue': (v) => { state.filter.q = v; },
          placeholder: '搜索来源 / 文件 / ID'
        }),
        h(AppButton, {size: 'sm', class: 'lf-filter-btn', onClick: refreshTasks}, () => '刷新'),
        h(AppButton, {
          size: 'sm', variant: 'danger', class: 'lf-filter-btn',
          onClick: async() => {
            if(!await ask('清空已结束', '将删除所有已完成/失败/取消的任务记录，缓存文件不受影响。', true)) return;
            await api('/tasks/clear-finished', {method: 'POST'});
            toast('记录已清空', {type: 'success'});
            await refreshTasks();
          }
        }, () => '清空已结束')
      ]);

      const list = visibleTasks();
      const title = state.sub === 'active' ? '没有进行中的任务' :
        state.sub === 'failed' ? '没有失败的任务' :
          state.sub === 'done' ? '还没有已完成的任务' : '还没有任务';
      const body = list.length ? h('div', {class: 'lf-list'}, list.map(taskCard)) :
        empty(title, '在 Telegram 里长按消息，点工具条的“本地转发”就会加入这里。');
      return h('div', {class: 'lf-stack'}, [subtabs, filters, body]);
    };

    const cacheView = () => {
      const entries = state.cache.entries || [];
      const summary = h(AppCard, {title: '缓存占用'}, {
        default: () => [
          h('div', {class: 'lf-row'}, [
            h('span', {class: 'lf-muted'}, formatBytes(state.cache.bytes || 0) + ' · ' + entries.length + ' 个文件'),
            h(AppButton, {
              size: 'sm', variant: 'danger', class: 'lf-filter-btn',
              onClick: async() => {
                if(!await ask('清空缓存', '将删除全部本地缓存文件；已入队但未执行的任务会重新下载。', true)) return;
                await api('/cache/clear', {method: 'POST'});
                toast('缓存已清空', {type: 'success'});
                await refreshCache();
              }
            }, () => '清空缓存')
          ])
        ]
      });
      const list = entries.length ? h('div', {class: 'lf-list'}, entries.map((entry) => h(AppListItem, {
        title: entry.name || entry.id.slice(0, 12),
        subtitle: (KIND_LABEL[entry.kind] || entry.kind || '—') + ' · ' + formatBytes(entry.size) + ' · ' + formatTime(entry.createdAt),
        haptic: 'none'
      }, {
        trailing: () => h(AppButton, {
          size: 'sm', variant: 'danger',
          onClick: async() => {
            if(!await ask('删除缓存文件', '只删除这个缓存文件，任务记录保留。', true)) return;
            await api('/cache/' + entry.id, {method: 'DELETE'});
            toast('已删除', {type: 'success'});
            await refreshCache();
          }
        }, () => '删除')
      }))) : empty('缓存为空', '任务执行时媒体会先落到这里，文件统一 .bin 后缀。');
      return h('div', {class: 'lf-stack'}, [summary, list]);
    };

    const settingsView = () => {
      const s = state.settings || {};

      const save = async() => {
        try {
          const value = parseFloat(form.maxGB);
          await api('/settings', {method: 'PUT', body: {
            maxCacheBytes: Math.max(0, Math.round((isNaN(value) ? 0 : value) * (1 << 30))),
            deleteCacheAfterSend: form.deleteAfter
          }});
          toast('设置已保存', {type: 'success'});
          await loadSettings();
        } catch(e) {
          toast('保存失败：' + e.message, {type: 'error'});
        }
      };

      return h('div', {class: 'lf-stack'}, [
        h(AppCard, {title: '数据目录（TgData）'}, {
          default: () => [
            h('div', {class: 'lf-mono lf-muted'}, s.dataRoot || '—'),
            h('div', {class: 'lf-actions'}, [
              h(AppButton, {size: 'sm', onClick: () => openPicker(s.dataRoot || '')}, () => '选择目录')
            ]),
            h('div', {class: 'lf-note'},
              '规则：选择父目录后自动在其中创建并使用 TgData 子目录。例如选 /storage/emulated/0/Documents，' +
              '数据根就是 /storage/emulated/0/Documents/TgData；如果选中的目录本身就叫 TgData，则直接使用它，不再嵌套。' +
              '缓存、任务、历史与以后的导出都放在这个 TgData 里；切换目录不会自动迁移旧数据。')
          ]
        }),
        h(AppCard, {title: '缓存与发送'}, {
          default: () => [
            h(AppInput, {
              label: '缓存上限（GB）',
              modelValue: form.maxGB,
              'onUpdate:modelValue': (v) => { form.maxGB = v; }
            }),
            h('div', {class: 'lf-actions'}, [
              h(AppSwitch, {
                label: '发送成功后删除该任务的缓存',
                modelValue: form.deleteAfter,
                'onUpdate:modelValue': (v) => { form.deleteAfter = v; }
              })
            ]),
            h('div', {class: 'lf-note'}, '上次目标频道：' + (s.lastTargetPeerId || '—') + '（每次转发仍会打开官方选择窗口）'),
            h('div', {class: 'lf-actions'}, [
              h(AppButton, {variant: 'primary', onClick: save}, () => '保存')
            ])
          ]
        })
      ]);
    };

    const openPicker = async(start) => {
      picker.show = true;
      picker.path = start || '';
      picker.data = null;
      await loadPicker();
    };

    const loadPicker = async() => {
      picker.busy = true;
      try {
        picker.data = await api('/fs/browse?path=' + encodeURIComponent(picker.path || ''));
        picker.path = picker.data.path;
      } catch(e) {
        toast('目录不可用：' + e.message, {type: 'error'});
      } finally {
        picker.busy = false;
      }
    };

    const pickerFinalRoot = () => {
      const p = picker.path.replace(/[\\/]+$/, '');
      if(!p) return '';
      const base = p.split(/[\\/]/).pop() || p;
      if(/^tgdata$/i.test(base)) return p;
      return p + (p.includes('\\') ? '\\' : '/') + 'TgData';
    };

    const pickerSheet = () => {
      const data = picker.data;
      const finalRoot = pickerFinalRoot();
      return h(AppSheet, {
        show: picker.show,
        'onUpdate:show': (v) => { picker.show = v; },
        title: '选择父目录（自动创建 TgData）',
        position: 'bottom',
        maxWidth: '640px'
      }, {
        default: () => [
          h('div', {class: 'lf-row'}, [
            h(AppInput, {
              modelValue: picker.path,
              'onUpdate:modelValue': (v) => { picker.path = v; },
              placeholder: '输入路径后回车跳转'
            }),
            h(AppButton, {
              size: 'sm', onClick: async() => {
                try {
                  const res = await api('/fs/resolve', {method: 'POST', body: {input: picker.path}});
                  picker.path = res.path;
                  await loadPicker();
                } catch(e) {
                  toast('路径无效：' + e.message, {type: 'error'});
                }
              }
            }, () => '打开')
          ]),
          h('div', {class: 'lf-crumbs'}, [
            data && data.parent ? h('a', {onClick: async() => { picker.path = data.parent; await loadPicker(); }}, '上一级') : null,
            h('span', data ? data.path : '')
          ]),
          picker.busy ? h(AppSpinner) : h('div', {class: 'lf-picker-list'}, (data?.dirs || []).map((dir) => h('div', {
            class: 'lf-picker-dir',
            onClick: async() => { picker.path = dir.path; await loadPicker(); }
          }, [
            h('span', '📁'),
            h('span', dir.name),
            dir.writable ? null : h('span', {class: 'lf-warn'}, '不可写')
          ]))),
          h('div', {class: 'lf-note'},
            '数据根：' + finalRoot +
            (finalRoot === picker.path.replace(/[\\/]+$/, '') ? '（所选目录本身）' : '（自动创建 TgData 子目录）')),
          h('div', {class: 'lf-sheet-actions'}, [
            h(AppButton, {size: 'sm', onClick: () => { picker.show = false; }}, () => '取消'),
            h(AppButton, {
              size: 'sm', onClick: () => { mkdir.value = ''; mkdir.show = true; }
            }, () => '新建文件夹'),
            h(AppButton, {
              size: 'sm', variant: 'primary',
              onClick: async() => {
                const ok = await ask('修改数据目录',
                  '将把数据根切换为：' + finalRoot + '\n已有的缓存和队列不会自动迁移。');
                if(!ok) return;
                try {
                  const res = await api('/settings', {method: 'PUT', body: {dataRootInput: picker.path}});
                  toast(res && res.rootChanged === false ? '目录没有变化' : '数据目录已切换', {type: 'success'});
                  picker.show = false;
                  await loadSettings();
                  await refreshHealth();
                } catch(e) {
                  toast('切换失败：' + e.message, {type: 'error'});
                }
              }
            }, () => '使用此位置')
          ])
        ]
      });
    };

    const mkdirSheet = () => h(AppSheet, {
      show: mkdir.show,
      'onUpdate:show': (v) => { mkdir.show = v; },
      title: '新建文件夹',
      position: 'center',
      maxWidth: '420px'
    }, {
      default: () => [
        h(AppInput, {
          modelValue: mkdir.value,
          'onUpdate:modelValue': (v) => { mkdir.value = v; },
          placeholder: '文件夹名称'
        }),
        h('div', {class: 'lf-sheet-actions'}, [
          h(AppButton, {size: 'sm', onClick: () => { mkdir.show = false; }}, () => '取消'),
          h(AppButton, {
            size: 'sm', variant: 'primary',
            onClick: async() => {
              const name = mkdir.value.trim();
              if(!name) return;
              try {
                await api('/fs/mkdir', {method: 'POST', body: {parent: picker.path, name}});
                mkdir.show = false;
                await loadPicker();
              } catch(e) {
                toast('创建失败：' + e.message, {type: 'error'});
              }
            }
          }, () => '确认')
        ])
      ]
    });

    const itemFacts = (item) => {
      const parts = [];
      if(item.size) parts.push(formatBytes(item.size));
      if(item.width && item.height) parts.push(item.width + '×' + item.height);
      if(item.duration) parts.push(formatDuration(item.duration));
      return parts.join(' · ');
    };

    const detailSheet = () => {
      const task = detail.task;
      const items = task?.items || [];
      const mediaCount = items.filter((item) => item.kind !== 'text').length;
      const textCount = items.length - mediaCount;
      const totalSize = items.reduce((sum, item) => sum + (item.size || 0), 0);
      const sentIds = task?.sentIds || [];
      const threadId = +(task?.options?.targetThreadId || 0);

      const content = detail.loading ? h(AppSpinner) : task ? [
        h('div', {class: 'lf-row'}, [
          h(AppTag, {variant: STATUS_VARIANT[task.status] || 'default'}, () => STATUS_LABEL[task.status] || task.status),
          h('span', {class: 'lf-muted lf-small'},
            '→ ' + (task.options?.targetTitle || task.targetPeerId) + (threadId ? ' · 话题 ' + threadId : ''))
        ]),
        h('div', {class: 'lf-meta'}, [
          h('span', task.sourceTitle || task.sourcePeerId),
          h('span', items.length + ' 项（媒体 ' + mediaCount + ' · 文本 ' + textCount + '）'),
          totalSize ? h('span', '合计 ' + formatBytes(totalSize)) : null,
          h('span', '阶段：' + task.stage + ' (' + (task.progress || 0) + '%)'),
          h('span', new Date(task.createdAt * 1000).toLocaleString())
        ]),
        task.error ? h('div', {class: 'lf-error'}, task.error) : null,
        task.status === 'done' && !sentIds.length ? h('div', {class: 'lf-note'},
          '这条任务没有记录消息 ID（旧版本完成的任务）；重新转发一次即可用“打开消息”跳转。') : null,
        task.status === 'done' && sentIds.length ? h('div', {class: 'lf-send-result'}, [
          h('div', {class: 'lf-note'},
            '已发送到 ' + (task.options?.targetTitle || task.targetPeerId) +
            (threadId ? ' · 话题 ' + threadId : '') +
            ' · 消息 ID ' + sentIds.join(', ') +
            (items.length ? ' · 共 ' + mediaCount + ' 个媒体' + (textCount ? '、' + textCount + ' 段文本' : '') : '')),
          h('div', {class: 'lf-sheet-actions'}, [
            h(AppButton, {size: 'sm', variant: 'primary', onClick: () => openTaskMessage(task)}, () => '打开消息'),
            h(AppButton, {
              size: 'sm',
              variant: 'ghost',
              onClick: () => {
                const link = location.origin + messageRoute(task, sentIds[0]);
                if(!navigator.clipboard) {
                  toast('当前环境不支持复制', {type: 'error'});
                  return;
                }
                navigator.clipboard.writeText(link).then(
                  () => toast('链接已复制', {type: 'success'}),
                  () => toast('复制失败', {type: 'error'})
                );
              }
            }, () => '复制链接')
          ])
        ]) : null,
        h('div', {class: 'lf-note'}, '转发内容'),
        h('div', {class: 'lf-stack'}, items.map((item, index) => h(AppListItem, {
          title: (index + 1) + '. ' + (KIND_LABEL[item.kind] || item.kind) +
            (item.kind !== 'text' && item.fileName ? ' · ' + item.fileName : ''),
          subtitle: [itemFacts(item), item.caption ? truncate(item.caption, 80) : '']
          .filter(Boolean).join(' · ') || '—',
          haptic: 'none'
        }))),
        h('div', {class: 'lf-note'}, '步骤日志'),
        h('div', {class: 'lf-stack'}, (task.logs || []).slice(-80).map((log) => h('div', {class: 'lf-log'}, [
          h('time', new Date(log.time * 1000).toLocaleTimeString()),
          h('span', log.stage + ' · ' + log.message)
        ]))),
        h('div', {class: 'lf-sheet-actions'}, [
          h(AppButton, {size: 'sm', onClick: () => { detail.show = false; }}, () => '关闭')
        ])
      ] : [h(AppEmpty, {title: '没有详情'})];

      return h(AppSheet, {
        show: detail.show,
        'onUpdate:show': (v) => { detail.show = v; },
        title: '任务详情',
        position: 'bottom',
        maxWidth: '640px'
      }, {default: () => content});
    };

    const closePage = () => {
      try { window.close(); } catch(e) {}
      // * a directly opened tab cannot close itself; go back to the client
      setTimeout(() => {
        if(!window.closed) location.href = '/';
      }, 120);
    };

    const stats = () => h('div', {class: 'lf-stats'}, [
      h(AppTag, {variant: 'primary'}, () => '进行中 ' + (state.stats.queueLength ?? 0)),
      h(AppTag, {variant: 'success'}, () => '运行 ' + (state.stats.running ?? 0)),
      h(AppTag, {variant: 'default'}, () => formatBytes(state.health?.cacheBytes ?? 0)),
      h(AppTag, {variant: state.health?.ok ? 'success' : 'danger'}, () => state.health?.ok ? '在线' : '离线')
    ]);

    onMounted(async() => {
      await refreshHealth();
      await refreshTasks();
      timer = setInterval(() => {
        if(document.visibilityState !== 'visible') return;
        void refreshHealth();
        void refreshTasks();
        if(state.tab === 'cache') void refreshCache();
      }, 2000);
    });

    onUnmounted(() => clearInterval(timer));

    return () => h('div', {class: 'lf-shell'}, [
      h(AppBar, {title: '本地转发', sticky: true}, {
        right: () => h('div', {class: 'lf-bar-right'}, [
          h(AppButton, {size: 'sm', variant: 'ghost', onClick: closePage}, () => '关闭')
        ])
      }),
      h('div', {class: 'lf-main'}, [
        stats(),
        h(AppTabs, {modelValue: state.tab, 'onUpdate:modelValue': setTab, tabs: TABS}),
        state.tab === 'tasks' ? tasksView() :
          state.tab === 'cache' ? cacheView() :
            settingsView()
      ]),
      pickerSheet(),
      mkdirSheet(),
      detailSheet(),
      h(AppToastHost),
      h(AppDialogHost)
    ]);
  }
};

createApp(App).use(createLume({theme: 'auto', glass: true, motion: 'spring'})).mount('#app');
