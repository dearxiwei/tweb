import rootScope from '@lib/rootScope';
import {bindManagersToSession} from '@lib/accounts/bindManagersToAccount';
import {getCurrentAccount} from '@lib/accounts/getCurrentAccount';
import {hotReloadGuard} from '@lib/solidjs/hotReloadGuardProvider';
import appDownloadManager from '@lib/appDownloadManager';
import apiManagerProxy from '@lib/apiManagerProxy';
import showPickUserPopup from '@components/popups/pickUser';
import {toast} from '@components/toast';
import getServerMessageId from '@appManagers/utils/messageId/getServerMessageId';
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
  // a photo is downloaded by size: without one getPhotoDownloadOptions throws
  // photoSizeEmpty, so the largest photoSize comes along with the media
  photoSize?: any,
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
    // * downloadMedia needs the size to fetch: a photo passed without one
    // * throws photoSizeEmpty. The largest real size is also what the local
    // * echo needs for its bubble, so one pick serves both.
    let photoSize: any;
    for(const size of (photo.sizes || []) as any[]) {
      if(size._ !== 'photoSize' && size._ !== 'photoSizeProgressive') continue;
      if(!size.w || !size.h) continue;
      if(!photoSize || size.w * size.h > photoSize.w * photoSize.h) photoSize = size;
    }
    return {
      kind: 'photo',
      media: photo,
      photoSize,
      mime: 'image/jpeg',
      fileName: withExtension(`photo_${message.mid}`, 'image/jpeg'),
      width: photoSize?.w || 0,
      height: photoSize?.h || 0,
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
      options: {
        videoQuality: 'lowest',
        deleteCacheAfterSend: false,
        targetThreadId: target.threadId || 0,
        targetTitle: peerTitle(target.peerId)
      },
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

async function readImageSize(blob: Blob): Promise<{width: number, height: number} | undefined> {
  try {
    if(typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(blob);
      const size = {width: bitmap.width, height: bitmap.height};
      bitmap.close?.();
      if(size.width && size.height) return size;
    }
  } catch(e) {
    // * fall through to an <img>
  }

  try {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    const size = await new Promise<{width: number, height: number} | undefined>((resolve) => {
      image.onload = () => resolve({width: image.naturalWidth, height: image.naturalHeight});
      image.onerror = () => resolve(undefined);
      image.src = url;
    });
    URL.revokeObjectURL(url);
    return size && size.width && size.height ? size : undefined;
  } catch(e) {
    return;
  }
}

async function download(info: MediaInfo): Promise<Blob> {
  const promise: any = appDownloadManager.downloadMedia({
    media: info.media,
    // a photo is fetched by size; documents pick their own when thumb is unset
    thumb: info.kind === 'photo' ? info.photoSize : undefined
  } as any);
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
      await api(`/tasks/${task.id}/item`, {method: 'POST', body: {
        index: i,
        cacheId: entry.id,
        size: entry.size || blob.size
      }});
      ++doneMedia;
      progress(task.id, 'cache', Math.round((doneMedia / mediaCount) * 70), '已缓存 ' + (info.fileName || info.kind));
    }

    if(!alive()) return;

    // 2. read back and send
    const mediaItems = items.map((item, index) => ({item, index}))
    .filter(({item}) => item.kind !== 'text');
    const textItems = items.filter((item) => item.kind === 'text');
    const sentIds: number[] = [];

    // * what sendFile gives back is the local echo: its id is temporary. The
    // * manager names the real id in `message_sent`, keyed by the random id the
    // * echo was made with. Track sends that way and keep the *server* id — a
    // * channel's internal id is offset and would jump to the wrong message.
    const waitingRandomIds = new Set<string>();
    const waitingTempIds = new Set<number>();
    const sendErrors = new Map<number, string>();
    const onMessageSent = (e: any) => {
      const randomId = e?.tempMessage?.random_id;
      if(randomId == null || !waitingRandomIds.has(String(randomId))) return;
      waitingRandomIds.delete(String(randomId));
      if(typeof e.mid === 'number') sentIds.push(getServerMessageId(e.mid));
    };
    const onMessageError = (e: any) => {
      if(e?.tempId != null && waitingTempIds.has(e.tempId)) {
        sendErrors.set(e.tempId, String((e.error && (e.error.type || e.error.message)) || '发送失败'));
      }
    };
    const trackMessage = (message: any) => {
      if(!message?.random_id) return;
      waitingRandomIds.add(String(message.random_id));
      if(message.id != null) waitingTempIds.add(message.id);
      if(message.mid != null) waitingTempIds.add(message.mid);
    };
    // * sendGrouped gives back nothing that names its messages, but every one of
    // * them is appended to the chat's history while the call runs
    const captureAppends = async<T>(fn: () => Promise<T>): Promise<T> => {
      const appended: any[] = [];
      const onAppend = (e: any) => {
        if(e?.storageKey !== targetPeerId + '_history') return;
        const message = e.message;
        if(!message || !message.pFlags?.out || !message.random_id) return;
        appended.push(message);
        // * tracked at once: a send may be confirmed while the call still runs
        trackMessage(message);
      };

      rootScope.addEventListener('history_append' as any, onAppend as any);
      try {
        return await fn();
      } finally {
        rootScope.removeEventListener('history_append' as any, onAppend as any);
        appended.forEach(trackMessage);
      }
    };

    rootScope.addEventListener('message_sent' as any, onMessageSent as any);
    rootScope.addEventListener('message_error' as any, onMessageError as any);

    try {
      if(mediaItems.length) {
        progress(task.id, 'upload', 80, '上传并发送');

        const details = [];
        for(const {item, index} of mediaItems) {
          const blob = await readCache(cacheIds[index]);
          if(!alive()) return;

          // * a photo without cached sizes still needs real dimensions for the
          // * local echo (otherwise it becomes photoSizeEmpty)
          if(item.kind === 'photo' && (!item.width || !item.height)) {
            const size = await readImageSize(blob);
            if(size) {
              item.width = size.width;
              item.height = size.height;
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
          trackMessage(result?.message);
        } else {
          await captureAppends(() => managers.appMessagesManager.sendGrouped({
            peerId: targetPeerId,
            threadId: targetThreadId,
            isMedia: true,
            sendFileDetails: details,
            caption,
            entities
          }));
        }
      }

      for(const item of textItems) {
        if(!alive()) return;
        await captureAppends(() => managers.appMessagesManager.sendText({
          peerId: targetPeerId,
          threadId: targetThreadId,
          text: item.caption || '',
          entities: item.entities || []
        }));
      }

      // * a single file's sendFile returns before its upload is on the wire:
      // * wait for the manager to name each message, so the task only completes
      // * once they are really sent and can be jumped to
      const deadline = Date.now() + 15 * 60e3;
      while(alive() && waitingRandomIds.size && !sendErrors.size && Date.now() < deadline) {
        await sleep(400);
      }
      if(!alive()) return;
      if(sendErrors.size) throw new Error([...sendErrors.values()][0]);
      if(waitingRandomIds.size) {
        progress(task.id, 'upload', 96, '部分消息未收到发送确认');
      }
    } finally {
      rootScope.removeEventListener('message_sent' as any, onMessageSent as any);
      rootScope.removeEventListener('message_error' as any, onMessageError as any);
    }

    if(!alive()) return;
    sentIds.sort((a, b) => a - b);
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

// ---- jump to a sent message (the dashboard asks for it) ----

/**
 * Opens the chat at a message this pipeline sent. `messageId` is the server id
 * `message_sent` reported. A deleted message just opens the chat: the manager
 * keeps its own "message not found" handling. A forum's topic is found from the
 * message itself, so no thread id is passed (the topic's internal id is offset
 * and would be taken for a server id).
 */
export async function openMessage(peerId: string, messageId: number): Promise<void> {
  const managers = bindManagersToSession(rootScope.managers);
  const peer = managers.appPeersManager.getPeer(String(peerId).toPeerId()) as any;
  if(!peer) throw new Error('目标聊天不存在');
  const appImManager = hotReloadGuard.appImManager;
  if(!appImManager) throw new Error('界面未就绪');
  await appImManager.op({peer, lastMsgId: messageId});
}
