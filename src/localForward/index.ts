import rootScope from '@lib/rootScope';
import {bindManagersToSession} from '@lib/accounts/bindManagersToAccount';
import {getCurrentAccount} from '@lib/accounts/getCurrentAccount';
import {hotReloadGuard} from '@lib/solidjs/hotReloadGuardProvider';
import appDownloadManager from '@lib/appDownloadManager';
import apiManagerProxy from '@lib/apiManagerProxy';
import showPickUserPopup from '@components/popups/pickUser';
import {toast} from '@components/toast';
import type {Document, Message, MessageEntity, Photo} from '@layer';

const API = '/local-forward/api';
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function api(path: string, options: {method?: string, body?: any} = {}) {
  const init: RequestInit = {method: options.method || 'GET'};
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
  if(!res.ok) {
    throw new Error((data && data.error) || res.statusText);
  }
  return data;
}

type MediaInfo = {
  kind: 'photo' | 'video' | 'document',
  media: Photo.photo | Document.document,
  mime: string,
  fileName: string,
  width: number,
  height: number,
  duration: number,
  isAnimated: boolean
};

/** null: text/web page only; undefined: a type this pipeline cannot re-upload */
function getMediaInfo(message: any): MediaInfo | null | undefined {
  const media = message?.media;
  if(!media || media._ === 'messageMediaWebPage') return null;

  if(media._ === 'messageMediaPhoto') {
    const photo = media.photo;
    if(!photo || photo._ !== 'photo') return null;
    // * the local echo needs real dimensions; without them the bubble falls
    // * back to photoSizeEmpty
    let width = 0, height = 0;
    for(const size of (photo.sizes || []) as any[]) {
      if(!size.w || !size.h) continue;
      if(size.w * size.h > width * height) {
        width = size.w;
        height = size.h;
      }
    }
    return {
      kind: 'photo',
      media: photo,
      mime: 'image/jpeg',
      fileName: withExtension(`photo_${message.mid}`, 'image/jpeg'),
      width,
      height,
      duration: 0,
      isAnimated: false
    };
  }

  if(media._ === 'messageMediaDocument') {
    const doc = media.document;
    if(!doc || doc._ !== 'document') return null;

    const attributes: any[] = doc.attributes || [];
    const video = attributes.find((attribute) => attribute._ === 'documentAttributeVideo');
    const isAnimated = attributes.some((attribute) => attribute._ === 'documentAttributeAnimated');
    const nameAttr = attributes.find((attribute) => attribute._ === 'documentAttributeFilename');

    let chosen = doc;
    if(video && Array.isArray(media.alt_documents) && media.alt_documents.length) {
      const area = (candidate: any) => {
        const attribute = (candidate.attributes || []).find((a: any) => a._ === 'documentAttributeVideo');
        return attribute ? attribute.w * attribute.h : Infinity;
      };
      chosen = [doc, ...media.alt_documents].reduce((best: any, candidate: any) => {
        return area(candidate) < area(best) ? candidate : best;
      }, doc);
    }

    const chosenAttributes: any[] = chosen.attributes || [];
    const chosenVideo = chosenAttributes.find((attribute) => attribute._ === 'documentAttributeVideo');
    const chosenName = chosenAttributes.find((attribute) => attribute._ === 'documentAttributeFilename');

    return {
      kind: video ? 'video' : 'document',
      media: chosen,
      mime: chosen.mime_type || 'application/octet-stream',
      fileName: withExtension(chosenName?.file_name || nameAttr?.file_name || `file_${message.mid}`, chosen.mime_type || 'application/octet-stream'),
      width: chosenVideo?.w || 0,
      height: chosenVideo?.h || 0,
      duration: chosenVideo?.duration || 0,
      isAnimated
    };
  }

  return undefined;
}

const MIME_EXT: {[mime: string]: string} = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'application/pdf': '.pdf',
  'application/zip': '.zip',
  'audio/mpeg': '.mp3',
  'audio/ogg': '.ogg'
};

function withExtension(fileName: string, mime: string) {
  if(!fileName) return 'file' + (MIME_EXT[mime] || '');
  if(/\.[a-z0-9]{1,8}$/i.test(fileName)) return fileName;
  return fileName + (MIME_EXT[mime] || '');
}

function peerTitle(peerId: PeerId) {
  const peer = apiManagerProxy.getPeer(peerId) as any;
  return peer?.title || [peer?.first_name, peer?.last_name].filter(Boolean).join(' ') || String(peerId);
}

function pickTarget(): Promise<{peerId: PeerId, threadId?: number} | null> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (value: any) => {
      if(settled) return;
      settled = true;
      resolve(value);
    };

    showPickUserPopup({
      peerType: ['dialogs', 'contacts'],
      multiSelect: false,
      useTopics: true,
      titleText: '选择目标频道',
      onSelect: (chosen) => {
        done(chosen[0] ? {peerId: chosen[0].peerId, threadId: chosen[0].threadId} : null);
      },
      onClose: () => done(null)
    });
  });
}

type TaskPayload = {
  account: number,
  sourcePeerId: string,
  sourceTitle: string,
  groupedId: string,
  targetPeerId: string,
  options: {videoQuality: string, deleteCacheAfterSend: boolean},
  items: any[]
};

/** one long-pressed message (its whole album group) becomes one queued task */
export async function start(): Promise<void> {
  const chat = hotReloadGuard.appImManager?.chat;
  const selection = chat?.selection;
  if(!selection || !selection.isSelecting || !selection.selectedMids.size) {
    toast('请先长按选择一条消息');
    return;
  }

  const entries = [...selection.selectedMids.entries()];
  if(entries.length !== 1) {
    toast('一次只能处理一个聊天里的消息');
    return;
  }

  const [peerId, midsSet] = entries[0];
  const selectedMids = [...midsSet].sort((a, b) => a - b);
  const target = await pickTarget();
  if(!target) return;

  const managers = bindManagersToSession(rootScope.managers);
  const messages = await Promise.all(selectedMids.map((mid) => managers.appMessagesManager.getMessageByPeer(peerId, mid)));

  const groups = new Map<string, Set<number>>();
  const singles: number[] = [];
  for(const message of messages) {
    if(!message) continue;
    const mid = (message as any).mid;
    const groupedId = (message as any).grouped_id;
    if(groupedId) {
      const key = String(groupedId);
      let set = groups.get(key);
      if(!set) groups.set(key, set = new Set());
      // the whole album, even the parts that were not selected
      const groupMids = await managers.appMessagesManager.getMidsByMessage(message as Message.message);
      for(const groupMid of groupMids) set.add(groupMid);
      set.add(mid);
    } else {
      singles.push(mid);
    }
  }

  const batches: Array<{groupedId: string, mids: number[]}> = [];
  for(const [groupedId, set] of groups) {
    batches.push({groupedId, mids: [...set].sort((a, b) => a - b)});
  }
  for(const mid of singles) batches.push({groupedId: '', mids: [mid]});

  const tasks: TaskPayload[] = [];
  for(const batch of batches) {
    const taskMessages = await Promise.all(batch.mids.map((mid) => managers.appMessagesManager.getMessageByPeer(peerId, mid)));
    const items: any[] = [];
    let unsupported = false;

    for(const message of taskMessages) {
      if(!message || (message as any)._ !== 'message') continue;
      const info = getMediaInfo(message);
      if(info === undefined) {
        unsupported = true;
        break;
      }

      const caption = (message as any).message || '';
      const entities = (message as any).entities || [];
      if(!info) {
        if(caption.trim()) {
          items.push({mid: (message as any).mid, kind: 'text', caption, entities});
        }
      } else {
        items.push({
          mid: (message as any).mid,
          kind: info.kind,
          caption,
          entities,
          fileName: info.fileName,
          mime: info.mime,
          width: info.width,
          height: info.height,
          duration: info.duration,
          isAnimated: info.isAnimated
        });
      }
    }

    if(unsupported) {
      toast('这条消息里有无法重新上传的类型，已跳过');
      continue;
    }
    if(!items.length) continue;

    tasks.push({
      account: getCurrentAccount(),
      sourcePeerId: String(peerId),
      sourceTitle: peerTitle(peerId),
      groupedId: batch.groupedId,
      targetPeerId: String(target.peerId),
      options: {videoQuality: 'lowest', deleteCacheAfterSend: false, targetThreadId: target.threadId || 0},
      items
    });
  }

  if(!tasks.length) {
    toast('没有可发送的内容');
    return;
  }

  let queued = 0;
  for(const task of tasks) {
    try {
      await api('/tasks', {method: 'POST', body: task});
      ++queued;
    } catch(err) {
      console.error('[local-forward] enqueue failed', err);
      toast('加入队列失败：' + (err as Error).message);
    }
  }

  if(queued) {
    toast(`已加入队列（${queued} 个任务），可在任务后台查看`);
    void api('/settings', {method: 'PUT', body: {lastTargetPeerId: String(target.peerId)}}).catch(() => {});
    try {
      (selection as any).cancelSelection?.();
    } catch(e) {
      // the toolbar cleans itself up with the next selection
    }
  }
}

// ---- runner ----

const runnerId = Math.random().toString(36).slice(2);
let runnerVersion = 0;
let runnerStopped = true;
let currentDownload: any = null;

async function existsCache(id: string) {
  try {
    const res = await fetch(`${API}/cache/${encodeURIComponent(id)}`, {method: 'HEAD'});
    return res.ok;
  } catch {
    return false;
  }
}

async function readCache(id: string) {
  const res = await fetch(`${API}/cache/${encodeURIComponent(id)}`);
  if(!res.ok) throw new Error('缓存文件不存在');
  return res.blob();
}

async function uploadCache(blob: Blob, item: any, taskId: string) {
  const form = new FormData();
  form.append('meta', JSON.stringify({
    name: item.fileName || '',
    mime: item.mime || blob.type || 'application/octet-stream',
    kind: item.kind,
    taskId,
    width: item.width || 0,
    height: item.height || 0,
    duration: item.duration || 0
  }));
  form.append('file', blob, item.fileName || 'file');
  const res = await fetch(`${API}/cache`, {method: 'POST', body: form});
  const data = await res.json();
  if(!res.ok || !data.ok) throw new Error(data.error || '缓存失败');
  return data.entry;
}

function progress(taskId: string, stage: string, value: number, message?: string) {
  void api(`/tasks/${taskId}/progress`, {method: 'POST', body: {stage, progress: value, message}}).catch(() => {});
}

async function download(info: MediaInfo): Promise<Blob> {
  const promise: any = appDownloadManager.downloadMedia({media: info.media});
  currentDownload = promise;
  try {
    return await promise;
  } finally {
    if(currentDownload === promise) currentDownload = null;
  }
}

async function execute(task: any, version: number) {
  let stopped = false;

  const heartbeat = setInterval(() => {
    void api(`/tasks/${task.id}/heartbeat`, {method: 'POST', body: {runner: runnerId}}).catch(() => {});
  }, 10000);

  // pause/cancel is read between steps, and cancels a download already on its way
  const control = setInterval(() => {
    void api('/tasks/' + task.id).then((t) => {
      if(t && t.status !== 'running') {
        stopped = true;
        currentDownload?.cancel?.();
      }
    }).catch(() => {});
  }, 900);

  const alive = () => !stopped && !runnerStopped && version === runnerVersion;

  try {
    const managers = bindManagersToSession(rootScope.managers);
    const sourcePeerId = String(task.sourcePeerId).toPeerId();
    const targetPeerId = String(task.targetPeerId).toPeerId();
    const targetThreadId = task.options?.targetThreadId ? +task.options.targetThreadId : undefined;
    const items: any[] = task.items || [];
    const cacheIds: string[] = new Array(items.length).fill('');

    // 1. download and cache media
    let mediaCount = 0;
    for(const item of items) if(item.kind !== 'text') ++mediaCount;
    let doneMedia = 0;

    for(let i = 0; i < items.length; ++i) {
      if(!alive()) return;
      const item = items[i];
      if(item.kind === 'text') continue;

      if(item.cacheId && await existsCache(item.cacheId)) {
        cacheIds[i] = item.cacheId;
        progress(task.id, 'download', Math.round((++doneMedia / mediaCount) * 70), '已存在的缓存');
        continue;
      }

      const message = await managers.appMessagesManager.getMessageByPeer(sourcePeerId, item.mid) as any;
      if(!message) throw new Error('原消息已不存在');
      const info = getMediaInfo(message);
      if(!info || info === undefined) throw new Error('媒体不可用');

      progress(task.id, 'download', Math.round((doneMedia / mediaCount) * 70), '下载 ' + (info.fileName || info.kind));
      const blob = await download(info);
      if(!alive()) return;

      const entry = await uploadCache(blob, item, task.id);
      cacheIds[i] = entry.id;
      await api(`/tasks/${task.id}/item`, {method: 'POST', body: {index: i, cacheId: entry.id}});
      ++doneMedia;
      progress(task.id, 'cache', Math.round((doneMedia / mediaCount) * 70), '已缓存 ' + (info.fileName || info.kind));
    }

    if(!alive()) return;

    // 2. read back and send
    const mediaItems = items.map((item, index) => ({item, index}))
    .filter(({item}) => item.kind !== 'text');
    const textItems = items.filter((item) => item.kind === 'text');
    const sentIds: number[] = [];

    if(mediaItems.length) {
      progress(task.id, 'upload', 80, '上传并发送');

      const details = [];
      for(const {item, index} of mediaItems) {
        const blob = await readCache(cacheIds[index]);
        if(!alive()) return;

        // * a photo without cached sizes still needs real dimensions for the
        // * local echo (otherwise it becomes photoSizeEmpty)
        if(item.kind === 'photo' && (!item.width || !item.height) && typeof createImageBitmap === 'function') {
          try {
            const bitmap = await createImageBitmap(blob);
            item.width = bitmap.width;
            item.height = bitmap.height;
            bitmap.close?.();
          } catch(e) {
            // * let tweb fall back to its own handling
          }
        }

        const file = new File([blob], item.fileName || 'file', {type: item.mime || blob.type || 'application/octet-stream'});
        details.push({
          file,
          width: item.width || undefined,
          height: item.height || undefined,
          duration: item.duration || undefined,
          isAnimated: !!item.isAnimated
        });
      }

      const captionItem = mediaItems.find(({item}) => item.caption)?.item;
      const caption = captionItem?.caption || '';
      const entities: MessageEntity[] = captionItem?.entities || [];

      if(details.length === 1) {
        const result: any = await managers.appMessagesManager.sendFile({
          peerId: targetPeerId,
          threadId: targetThreadId,
          isMedia: true,
          ...details[0],
          caption,
          entities
        });
        if(result?.message?.id) sentIds.push(result.message.id);
      } else {
        const results: any[] = await managers.appMessagesManager.sendGrouped({
          peerId: targetPeerId,
          threadId: targetThreadId,
          isMedia: true,
          sendFileDetails: details,
          caption,
          entities
        }) as any;
        for(const result of results || []) {
          if(result?.message?.id) sentIds.push(result.message.id);
        }
      }
    }

    for(const item of textItems) {
      if(!alive()) return;
      await managers.appMessagesManager.sendText({
        peerId: targetPeerId,
        threadId: targetThreadId,
        text: item.caption || '',
        entities: item.entities || []
      });
    }

    if(!alive()) return;
    await api(`/tasks/${task.id}/complete`, {method: 'POST', body: {sentIds}});
  } catch(err) {
    if(!alive()) return;
    console.error('[local-forward] task failed', err);
    await api(`/tasks/${task.id}/fail`, {method: 'POST', body: {error: String((err as Error)?.message || err)}}).catch(() => {});
  } finally {
    clearInterval(heartbeat);
    clearInterval(control);
  }
}

export function startRunner(): void {
  if(!runnerStopped) return;
  runnerStopped = false;
  const version = ++runnerVersion;

  void (async () => {
    while(!runnerStopped && version === runnerVersion) {
      let claimed: any;
      try {
        claimed = await api('/tasks/claim', {method: 'POST', body: {runner: runnerId}});
      } catch(err) {
        await sleep(3000);
        continue;
      }
      if(!claimed?.task) {
        await sleep(2000);
        continue;
      }
      await execute(claimed.task, version);
    }
  })();
}

export function stopRunner(): void {
  runnerStopped = true;
  ++runnerVersion;
  currentDownload?.cancel?.();
}
