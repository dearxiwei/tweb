'use strict';

const BASE = '/local-forward/api';
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

const STATUS_LABEL = {
  queued: '等待', running: '运行中', paused: '已暂停', interrupted: '已中断',
  done: '已完成', failed: '失败', canceled: '已取消'
};
const KIND_LABEL = {photo: '图片', video: '视频', document: '文件', text: '文本'};

const state = {
  tab: 'queue',
  tasks: [],
  stats: {},
  cache: {entries: [], bytes: 0},
  settings: null,
  health: null,
  filter: {status: '', kind: '', q: ''},
  poll: 0
};

async function api(path, options = {}) {
  const opts = {...options};
  opts.headers = {...(options.headers || {})};
  if(opts.body && typeof opts.body !== 'string' && !(opts.body instanceof FormData)) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(opts.body);
  }
  const res = await fetch(BASE + path, opts);
  if(res.status === 204) return null;
  const type = res.headers.get('content-type') || '';
  const data = type.includes('application/json') ? await res.json() : await res.text();
  if(!res.ok) {
    const message = data && typeof data === 'object' ? (data.error || res.statusText) : (data || res.statusText);
    throw new Error(message);
  }
  return data;
}

let toastTimer = 0;
function toast(text) {
  let el = $('.toast');
  if(!el) {
    el = document.createElement('div');
    el.className = 'toast';
    document.body.append(el);
  }
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

function formatBytes(n) {
  if(n == null || n < 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while(n >= 1024 && i < units.length - 1) { n /= 1024; ++i; }
  return (i ? n.toFixed(1) : n) + ' ' + units[i];
}

function formatTime(ts) {
  if(!ts) return '—';
  const d = new Date(ts * 1000);
  const now = Date.now();
  const diff = now - d.getTime();
  if(diff < 60e3) return '刚刚';
  if(diff < 3600e3) return Math.floor(diff / 60e3) + ' 分钟前';
  if(diff < 86400e3) return Math.floor(diff / 3600e3) + ' 小时前';
  return d.toLocaleString();
}

function kindsOf(task) {
  const set = new Set();
  for(const it of task.items || []) set.add(KIND_LABEL[it.kind] || it.kind);
  if(task.text) set.add('文本');
  return [...set].join(' / ') || '—';
}

// ---- modal ----

function closeModal() {
  const overlay = $('#overlay');
  overlay.classList.add('hidden');
  $('#modal').innerHTML = '';
}

function openModal(html) {
  $('#modal').innerHTML = html;
  $('#overlay').classList.remove('hidden');
}

function modalAction(id) {
  return $('#' + id);
}

function confirmDialog(title, body, danger = false) {
  return new Promise((resolve) => {
    openModal(`
      <h2>${esc(title)}</h2>
      <div class="modal-body">${body}</div>
      <div class="modal-actions">
        <button class="btn" id="m-cancel">取消</button>
        <button class="btn ${danger ? 'danger' : 'primary'}" id="m-ok">确认</button>
      </div>`);
    modalAction('m-cancel').onclick = () => { closeModal(); resolve(false); };
    modalAction('m-ok').onclick = () => { closeModal(); resolve(true); };
  });
}

function promptDialog(title, placeholder, value = '') {
  return new Promise((resolve) => {
    openModal(`
      <h2>${esc(title)}</h2>
      <div class="modal-body">
        <input type="text" id="m-input" placeholder="${esc(placeholder)}" value="${esc(value)}">
      </div>
      <div class="modal-actions">
        <button class="btn" id="m-cancel">取消</button>
        <button class="btn primary" id="m-ok">确认</button>
      </div>`);
    const input = $('#m-input');
    input.focus();
    const done = (v) => { closeModal(); resolve(v); };
    $('#m-cancel').onclick = () => done(null);
    $('#m-ok').onclick = () => done(input.value.trim() || null);
    input.onkeydown = (e) => { if(e.key === 'Enter') done(input.value.trim() || null); };
  });
}

// ---- rendering ----

function renderStats() {
  const h = state.health || {};
  const st = state.stats || {};
  $('#rootPath').textContent = h.dataRoot || '—';
  $('#rootPath').title = h.dataRoot || '';
  $('#stats').innerHTML = [
    ['队列', st.queueLength ?? 0],
    ['运行中', st.running ?? 0],
    ['缓存', formatBytes(h.cacheBytes ?? 0)],
    ['服务', h.ok ? '在线' : '离线']
  ].map(([k, v]) => `<div class="stat">${k} <b>${esc(v)}</b></div>`).join('');
}

function taskCard(task) {
  const pct = Math.max(0, Math.min(100, task.progress || 0));
  const actions = [];
  if(task.status === 'queued') {
    actions.push(`<button class="btn small" data-act="move-top" data-id="${esc(task.id)}">置顶</button>`);
    actions.push(`<button class="btn small" data-act="pause" data-id="${esc(task.id)}">暂停</button>`);
  } else if(task.status === 'running') {
    actions.push(`<button class="btn small" data-act="pause" data-id="${esc(task.id)}">暂停</button>`);
  } else if(task.status === 'paused' || task.status === 'interrupted') {
    actions.push(`<button class="btn small primary" data-act="resume" data-id="${esc(task.id)}">继续</button>`);
  }
  if(['queued', 'running', 'paused', 'interrupted'].includes(task.status)) {
    actions.push(`<button class="btn small danger" data-act="cancel" data-id="${esc(task.id)}">取消</button>`);
  }
  if(['failed', 'canceled'].includes(task.status)) {
    actions.push(`<button class="btn small primary" data-act="retry" data-id="${esc(task.id)}">重试</button>`);
    actions.push(`<button class="btn small danger" data-act="delete" data-id="${esc(task.id)}">删除记录</button>`);
  }
  if(task.status === 'done') {
    actions.push(`<button class="btn small danger" data-act="delete" data-id="${esc(task.id)}">删除记录</button>`);
  }
  actions.push(`<button class="btn small" data-act="detail" data-id="${esc(task.id)}">详情</button>`);

  return `<div class="card">
    <div class="task-head">
      <span class="chip ${esc(task.status)}">${esc(STATUS_LABEL[task.status] || task.status)}</span>
      <span class="title">${esc(task.sourceTitle || task.sourcePeerId || '未知来源')}</span>
      <span class="muted small">→ ${esc(task.targetPeerId)}</span>
    </div>
    <div class="meta">
      <span>${esc(kindsOf(task))}</span>
      <span>${(task.items || []).length} 项</span>
      <span>阶段：${esc(task.stage || '—')}</span>
      <span>${esc(formatTime(task.createdAt))}</span>
      ${task.error ? `<span style="color:var(--danger)">${esc(task.error)}</span>` : ''}
    </div>
    <div class="progress ${esc(task.status)}"><i style="width:${pct}%"></i></div>
    <div class="actions">${actions.join('')}</div>
  </div>`;
}

async function refreshTasks() {
  try {
    const data = await api('/tasks');
    state.tasks = data.tasks || [];
    state.stats = data.stats || {};
    renderStats();
    if(state.tab === 'queue') renderQueue();
    if(state.tab === 'history') renderHistory();
  } catch(err) {
    toast('读取任务失败：' + err.message);
  }
}

function renderQueue() {
  const list = state.tasks.filter((t) => ['queued', 'running', 'paused', 'interrupted'].includes(t.status));
  const content = $('#content');
  if(!list.length) {
    content.innerHTML = `<div class="card empty"><b>队列是空的</b>在 Telegram 里长按消息，点工具条的“本地转发”就会加入这里。</div>`;
    return;
  }
  content.innerHTML = `<div class="list">${list.map(taskCard).join('')}</div>`;
  bindActions();
}

function renderHistory() {
  const {status, kind, q} = state.filter;
  const list = state.tasks.filter((t) => ['done', 'failed', 'canceled'].includes(t.status))
  .filter((t) => !status || t.status === status)
  .filter((t) => !kind || (t.items || []).some((it) => it.kind === kind))
  .filter((t) => {
    if(!q) return true;
    const s = (t.sourceTitle || '') + ' ' + (t.sourcePeerId || '') + ' ' + t.id;
    return s.toLowerCase().includes(q.toLowerCase());
  });

  $('#content').innerHTML = `
    <div class="filters">
      <select id="f-status">
        <option value="">全部状态</option>
        ${['done', 'failed', 'canceled'].map((s) => `<option value="${s}" ${s === status ? 'selected' : ''}>${STATUS_LABEL[s]}</option>`).join('')}
      </select>
      <select id="f-kind">
        <option value="">全部类型</option>
        ${['photo', 'video', 'document', 'text'].map((k) => `<option value="${k}" ${k === kind ? 'selected' : ''}>${KIND_LABEL[k]}</option>`).join('')}
      </select>
      <input type="search" id="f-q" placeholder="搜索来源 / ID" value="${esc(q)}">
      <button class="btn small" id="f-refresh">刷新</button>
      <button class="btn small danger" id="f-clear">清空历史</button>
    </div>
    <div class="list">${list.length ? list.map(taskCard).join('') : '<div class="card empty"><b>还没有历史</b>完成、失败或取消的任务会留在这里。</div>'}</div>`;

  $('#f-status').onchange = (e) => { state.filter.status = e.target.value; renderHistory(); };
  $('#f-kind').onchange = (e) => { state.filter.kind = e.target.value; renderHistory(); };
  $('#f-q').oninput = (e) => { state.filter.q = e.target.value; renderHistory(); };
  $('#f-refresh').onclick = refreshTasks;
  $('#f-clear').onclick = async() => {
    if(!await confirmDialog('清空历史', '将删除所有已完成 / 失败 / 取消的任务记录，缓存文件不受影响。', true)) return;
    await api('/tasks/clear-finished', {method: 'POST'});
    toast('历史已清空');
    refreshTasks();
  };
  bindActions();
}

function bindActions() {
  document.querySelectorAll('[data-act]').forEach((btn) => {
    btn.onclick = () => taskAction(btn.dataset.act, btn.dataset.id, btn);
  });
}

async function taskAction(action, id, btn) {
  const task = state.tasks.find((t) => t.id === id);
  try {
    if(action === 'detail') return showDetail(id);
    if(action === 'cancel') {
      if(!await confirmDialog('取消任务', '取消后当前下载/上传会停止，缓存会保留；之后可以重试。', true)) return;
    }
    if(action === 'delete') {
      if(!await confirmDialog('删除记录', '只删除这条任务记录，缓存文件保留。', true)) return;
      await api('/tasks/' + id, {method: 'DELETE'});
      toast('记录已删除');
      refreshTasks();
      return;
    }
    btn.disabled = true;
    await api(`/tasks/${id}/${action}`, {method: 'POST', body: {}});
    toast('已' + ({pause: '暂停', resume: '继续', retry: '重试', 'move-top': '置顶', cancel: '取消'}[action] || action));
    refreshTasks();
  } catch(err) {
    toast('操作失败：' + err.message);
  } finally {
    btn.disabled = false;
  }
}

async function showDetail(id) {
  try {
    const t = await api('/tasks/' + id);
    const items = (t.items || []).map((it, i) => `<tr>
      <td>${i + 1}</td><td>${esc(KIND_LABEL[it.kind] || it.kind)}</td>
      <td class="small">${esc(it.fileName || it.caption || '—')}</td>
      <td class="small mono">${it.cacheId ? esc(it.cacheId.slice(0, 10)) : '—'}</td>
    </tr>`).join('');
    const logs = (t.logs || []).slice(-80).map((l) => `<div class="log"><time>${new Date(l.time * 1000).toLocaleTimeString()}</time><span>${esc(l.stage)} · ${esc(l.message)}</span></div>`).join('');
    openModal(`
      <h2>任务详情</h2>
      <div class="modal-body">
        <div class="kv">
          <div>状态</div><div>${esc(STATUS_LABEL[t.status] || t.status)}</div>
          <div>来源</div><div>${esc(t.sourceTitle || t.sourcePeerId)}</div>
          <div>目标</div><div class="mono">${esc(t.targetPeerId)}</div>
          <div>类型</div><div>${esc(kindsOf(t))}</div>
          <div>阶段</div><div>${esc(t.stage)} (${t.progress || 0}%)</div>
          <div>创建</div><div>${esc(new Date(t.createdAt * 1000).toLocaleString())}</div>
          ${t.error ? `<div>错误</div><div style="color:var(--danger)">${esc(t.error)}</div>` : ''}
        </div>
        <table><thead><tr><th>#</th><th>类型</th><th>内容</th><th>缓存</th></tr></thead><tbody>${items || '<tr><td colspan="4" class="muted">没有媒体项</td></tr>'}</tbody></table>
        <div class="logs">${logs || '<div class="muted small">还没有日志</div>'}</div>
      </div>
      <div class="modal-actions"><button class="btn" id="m-close">关闭</button></div>`);
    $('#m-close').onclick = closeModal;
  } catch(err) {
    toast('读取详情失败：' + err.message);
  }
}

async function refreshCache() {
  try {
    const data = await api('/cache');
    state.cache = data;
    if(state.tab === 'cache') renderCache();
  } catch(err) {
    toast('读取缓存失败：' + err.message);
  }
}

function renderCache() {
  const entries = state.cache.entries || [];
  $('#content').innerHTML = `
    <div class="card">
      <div class="row">
        <div><b>缓存占用</b> <span class="muted small">${formatBytes(state.cache.bytes || 0)} · ${entries.length} 个文件</span></div>
        <button class="btn small danger" id="cache-clear">清空缓存</button>
      </div>
    </div>
    <div class="card">
      ${entries.length ? `<table><thead><tr><th>文件</th><th>类型</th><th class="num">大小</th><th>时间</th><th></th></tr></thead><tbody>
      ${entries.map((e) => `<tr>
        <td class="small">${esc(e.name || e.id.slice(0, 12))}<div class="mono muted">${esc(e.id.slice(0, 12))}</div></td>
        <td>${esc(KIND_LABEL[e.kind] || e.kind || '—')}</td>
        <td class="num">${formatBytes(e.size)}</td>
        <td class="small muted">${esc(formatTime(e.createdAt))}</td>
        <td class="num"><button class="btn small danger" data-cache-del="${esc(e.id)}">删除</button></td>
      </tr>`).join('')}</tbody></table>` : '<div class="empty"><b>缓存为空</b>任务执行时媒体会先落到这里，文件统一 .bin 后缀。</div>'}
    </div>`;
  $('#cache-clear').onclick = async() => {
    if(!await confirmDialog('清空缓存', '将删除全部本地缓存文件。已入队但还没执行的任务会重新下载。', true)) return;
    await api('/cache/clear', {method: 'POST'});
    toast('缓存已清空');
    refreshCache();
  };
  document.querySelectorAll('[data-cache-del]').forEach((btn) => {
    btn.onclick = async() => {
      if(!await confirmDialog('删除缓存文件', '只删除这个缓存文件，任务记录保留。', true)) return;
      await api('/cache/' + btn.dataset.cacheDel, {method: 'DELETE'});
      toast('已删除');
      refreshCache();
    };
  });
}

async function loadSettings() {
  state.settings = await api('/settings');
  if(state.tab === 'settings') renderSettings();
}

function renderSettings() {
  const s = state.settings || {};
  const gb = Math.round(((s.maxCacheBytes || 0) / (1 << 30)) * 10) / 10;
  $('#content').innerHTML = `
    <div class="card">
      <div class="row"><b>数据根目录（TgData）</b><button class="btn small" id="pick-root">选择目录</button></div>
      <div class="small mono muted" style="margin-top:8px;word-break:break-all">${esc(s.dataRoot || '—')}</div>
      <div class="small muted" style="margin-top:8px">缓存、任务、历史与以后的导出都放在这里；切换目录不会自动迁移旧数据。</div>
    </div>
    <div class="card">
      <div class="row"><span>缓存上限</span><span class="muted small">超出后按最久未用清理</span></div>
      <div class="row"><input type="text" id="max-gb" value="${esc(gb)}" style="width:120px;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:var(--bg)"> <span class="muted">GB</span></div>
      <div class="row"><label class="small"><input type="checkbox" id="del-after" ${s.deleteCacheAfterSend ? 'checked' : ''}> 发送成功后删除该任务的缓存</label></div>
      <div class="row"><span class="small muted">上次目标频道</span><span class="small mono">${esc(s.lastTargetPeerId || '—')}</span></div>
      <div class="modal-actions"><button class="btn primary" id="save-settings">保存</button></div>
    </div>`;
  $('#pick-root').onclick = () => openPicker(s.dataRoot || '');
  $('#save-settings').onclick = async() => {
    const value = parseFloat($('#max-gb').value);
    const maxCacheBytes = Math.max(0, Math.round((isNaN(value) ? 0 : value) * (1 << 30)));
    try {
      await api('/settings', {method: 'PUT', body: {
        maxCacheBytes,
        deleteCacheAfterSend: $('#del-after').checked
      }});
      toast('设置已保存');
      await loadSettings();
      await refreshHealth();
    } catch(err) {
      toast('保存失败：' + err.message);
    }
  };
}

// ---- directory picker ----

let pickerState = null;

async function openPicker(start) {
  pickerState = {path: start || '', busy: false};
  await renderPicker();
}

async function renderPicker() {
  const overlay = $('#overlay');
  let data;
  try {
    data = await api('/fs/browse?path=' + encodeURIComponent(pickerState.path || ''));
  } catch(err) {
    openModal(`<h2>选择目录</h2><div class="modal-body" style="color:var(--danger)">${esc(err.message)}</div>
      <div class="modal-actions"><button class="btn" id="p-back">返回</button></div>`);
    $('#p-back').onclick = () => renderSettingsModalBack();
    return;
  }
  pickerState.path = data.path;
  const base = data.path.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || data.path;
  const finalRoot = /^tgdata$/i.test(base) ? data.path : data.path.replace(/[\\/]+$/, '') + (data.path.includes('\\') ? '\\' : '/') + 'TgData';
  const dirs = (data.dirs || []).map((d) => `<div class="picker-dir" data-dir="${esc(d.path)}">
      <span class="ico">📁</span><span>${esc(d.name)}</span>${d.writable ? '' : '<span class="warn">不可写</span>'}
    </div>`).join('');
  openModal(`
    <h2>选择数据目录</h2>
    <div class="modal-body">
      <div class="row">
        <input type="text" id="p-path" value="${esc(data.path)}" placeholder="输入路径后回车跳转">
        <button class="btn small" id="p-go">打开</button>
      </div>
      <div class="crumbs">
        ${data.parent ? `<span data-dir="${esc(data.parent)}">上一级</span>` : ''}
        <span class="muted">${esc(data.path)}</span>
      </div>
      <div class="picker-list">${dirs || '<div class="muted small" style="padding:12px">没有子目录</div>'}</div>
      <div class="small muted" style="margin-top:10px">选择后数据根为：<span class="mono">${esc(finalRoot)}</span></div>
    </div>
    <div class="modal-actions">
      <button class="btn" id="p-cancel">取消</button>
      <button class="btn" id="p-mkdir">新建文件夹</button>
      <button class="btn primary" id="p-choose">选择此目录</button>
    </div>`);

  overlay.classList.remove('hidden');
  $('#p-cancel').onclick = () => { closeModal(); renderSettings(); };
  $('#p-go').onclick = async() => {
    try {
      const r = await api('/fs/resolve', {method: 'POST', body: {input: $('#p-path').value}});
      pickerState.path = r.path;
      renderPicker();
    } catch(err) {
      toast('路径无效：' + err.message);
    }
  };
  $('#p-path').onkeydown = (e) => { if(e.key === 'Enter') $('#p-go').click(); };
  document.querySelectorAll('[data-dir]').forEach((el) => {
    el.onclick = () => { pickerState.path = el.dataset.dir; renderPicker(); };
  });
  $('#p-mkdir').onclick = async() => {
    const name = await promptDialog('新建文件夹', '文件夹名称');
    if(!name) return;
    try {
      await api('/fs/mkdir', {method: 'POST', body: {parent: data.path, name}});
      renderPicker();
    } catch(err) {
      toast('创建失败：' + err.message);
    }
  };
  $('#p-choose').onclick = async() => {
    const root = finalRoot;
    const ok = await confirmDialog('修改数据目录',
      `将把数据根切换为：<div class="mono" style="word-break:break-all;margin-top:8px">${esc(root)}</div>
       <div class="small muted" style="margin-top:10px">已有的缓存和队列不会自动迁移；新任务将使用新目录。</div>`, false);
    if(!ok) { renderPicker(); return; }
    try {
      const res = await api('/settings', {method: 'PUT', body: {dataRootInput: data.path}});
      toast('数据目录已切换');
      await loadSettings();
      await refreshHealth();
      renderSettings();
      if(res && res.rootChanged === false) toast('目录没有变化');
    } catch(err) {
      toast('切换失败：' + err.message);
      renderPicker();
    }
  };
}

function renderSettingsModalBack() {
  closeModal();
  renderSettings();
}

// ---- polling & tabs ----

async function refreshHealth() {
  try {
    state.health = await api('/health');
    if(state.health.stats) state.stats = state.health.stats;
    renderStats();
  } catch(err) {
    state.health = {ok: false};
    renderStats();
  }
}

function setTab(tab) {
  state.tab = tab;
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  if(tab === 'queue') renderQueue();
  else if(tab === 'history') renderHistory();
  else if(tab === 'cache') { renderCache(); refreshCache(); }
  else if(tab === 'settings') { loadSettings().then(renderSettings).catch((e) => toast(e.message)); }
}

async function poll() {
  if(document.visibilityState !== 'visible') return;
  if(!$('#overlay').classList.contains('hidden')) return; // don't repaint under a modal
  await refreshHealth();
  if(state.tab === 'queue' || state.tab === 'history') await refreshTasks();
  if(state.tab === 'cache') await refreshCache();
}

function init() {
  document.querySelectorAll('#tabs button').forEach((b) => {
    b.onclick = () => setTab(b.dataset.tab);
  });
  $('#overlay').onclick = (e) => { if(e.target === $('#overlay')) closeModal(); };
  refreshHealth().then(() => setTab('queue'));
  setInterval(poll, 2000);
}

init();
