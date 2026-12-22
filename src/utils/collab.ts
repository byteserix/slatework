import * as Y from 'yjs';
import {
  CanvasDocument,
  CanvasElement,
  CollabConnectionStatus,
  NoteDocument,
  RemotePeer,
  VaultFolder,
  WorkspaceView,
} from '../types';
import { extractTags } from './links';

const PEER_COLORS = [
  '#818cf8',
  '#34d399',
  '#f59e0b',
  '#f472b6',
  '#38bdf8',
  '#a78bfa',
];

export interface CollabSyncPayload {
  notes: NoteDocument[];
  canvases: CanvasDocument[];
  folders: VaultFolder[];
}

interface BroadcastPacket {
  kind: 'y-update' | 'sync-step-1' | 'sync-step-2' | 'presence' | 'leave' | 'request-state';
  senderId: string;
  data?: number[];
  peer?: RemotePeer;
}

// ============================================================================
// Pure Fine-Grained Yjs CRDT Helpers (Testable without browser globals)
// ============================================================================

/**
 * Applies minimal prefix/suffix diff onto a Y.Text so concurrent edits merge cleanly.
 */
export function applyTextDiffToYText(yText: Y.Text, nextValue: string): void {
  const prevValue = yText.toString();
  if (prevValue === nextValue) return;

  let start = 0;
  const minLen = Math.min(prevValue.length, nextValue.length);
  while (start < minLen && prevValue.charCodeAt(start) === nextValue.charCodeAt(start)) {
    start++;
  }

  let prevEnd = prevValue.length;
  let nextEnd = nextValue.length;
  while (
    prevEnd > start &&
    nextEnd > start &&
    prevValue.charCodeAt(prevEnd - 1) === nextValue.charCodeAt(nextEnd - 1)
  ) {
    prevEnd--;
    nextEnd--;
  }

  if (prevEnd > start) {
    yText.delete(start, prevEnd - start);
  }
  if (nextEnd > start) {
    yText.insert(start, nextValue.slice(start, nextEnd));
  }
}

/**
 * Writes workspace state into a fine-grained Y.Doc structure:
 * - folders: Y.Map<string> (JSON per folder id)
 * - notes: Y.Map<Y.Map<unknown>> (title, folderId, updatedAt, content: Y.Text)
 * - canvases: Y.Map<Y.Map<unknown>> (meta: JSON, elements: Y.Map<string> keyed by element id)
 */
export function syncPayloadToYDoc(
  doc: Y.Doc,
  payload: CollabSyncPayload,
  origin: unknown = 'local',
): void {
  doc.transact(() => {
    // 1. Folders
    const yFolders = doc.getMap<string>('folders');
    const folderIds = new Set<string>();
    for (const f of payload.folders) {
      folderIds.add(f.id);
      const encoded = JSON.stringify(f);
      if (yFolders.get(f.id) !== encoded) {
        yFolders.set(f.id, encoded);
      }
    }
    for (const key of Array.from(yFolders.keys())) {
      if (!folderIds.has(key)) yFolders.delete(key);
    }

    // 2. Notes (Y.Text content for true concurrent character-level CRDT merge!)
    const yNotes = doc.getMap<Y.Map<unknown>>('notes');
    const noteIds = new Set<string>();
    for (const n of payload.notes) {
      noteIds.add(n.id);
      let yNote = yNotes.get(n.id);
      if (!yNote) {
        yNote = new Y.Map<unknown>();
        yNotes.set(n.id, yNote);
      }
      if (yNote.get('id') !== n.id) yNote.set('id', n.id);
      if (yNote.get('title') !== n.title) yNote.set('title', n.title);
      if (yNote.get('folderId') !== n.folderId) yNote.set('folderId', n.folderId);
      if (yNote.get('updatedAt') !== n.updatedAt) yNote.set('updatedAt', n.updatedAt);

      let yContent = yNote.get('content');
      if (!(yContent instanceof Y.Text)) {
        yContent = new Y.Text(n.content);
        yNote.set('content', yContent);
      } else {
        applyTextDiffToYText(yContent, n.content);
      }
    }
    for (const key of Array.from(yNotes.keys())) {
      if (!noteIds.has(key)) yNotes.delete(key);
    }

    // 3. Canvases (per-element Y.Map so concurrent edits to different shapes never overwrite!)
    const yCanvases = doc.getMap<Y.Map<unknown>>('canvases');
    const canvasIds = new Set<string>();
    for (const c of payload.canvases) {
      canvasIds.add(c.id);
      let yCanvas = yCanvases.get(c.id);
      if (!yCanvas) {
        yCanvas = new Y.Map<unknown>();
        yCanvases.set(c.id, yCanvas);
      }
      const meta = {
        id: c.id,
        title: c.title,
        folderId: c.folderId,
        background: c.background,
        gridType: c.gridType,
        gridSize: c.gridSize,
        snapToGrid: c.snapToGrid,
        defaultRenderStyle: c.defaultRenderStyle,
        viewport: c.viewport,
        updatedAt: c.updatedAt,
      };
      const metaStr = JSON.stringify(meta);
      if (yCanvas.get('meta') !== metaStr) {
        yCanvas.set('meta', metaStr);
      }

      let yElements = yCanvas.get('elements');
      if (!(yElements instanceof Y.Map)) {
        yElements = new Y.Map<string>();
        yCanvas.set('elements', yElements);
      }
      const elMap = yElements as Y.Map<string>;
      const elIds = new Set<string>();
      for (let i = 0; i < c.elements.length; i++) {
        const el = c.elements[i];
        elIds.add(el.id);
        const encoded = JSON.stringify(el);
        if (elMap.get(el.id) !== encoded) {
          elMap.set(el.id, encoded);
        }
      }
      for (const key of Array.from(elMap.keys())) {
        if (!elIds.has(key)) elMap.delete(key);
      }
    }
    for (const key of Array.from(yCanvases.keys())) {
      if (!canvasIds.has(key)) yCanvases.delete(key);
    }
  }, origin);
}

/**
 * Reads full workspace state back out of the fine-grained Y.Doc structure.
 */
export function readPayloadFromYDoc(doc: Y.Doc): CollabSyncPayload {
  const folders: VaultFolder[] = [];
  const yFolders = doc.getMap<string>('folders');
  for (const val of yFolders.values()) {
    try {
      folders.push(JSON.parse(val) as VaultFolder);
    } catch {
      // Skip malformed entry
    }
  }

  const notes: NoteDocument[] = [];
  const yNotes = doc.getMap<Y.Map<unknown>>('notes');
  for (const yNote of yNotes.values()) {
    const id = String(yNote.get('id') ?? '');
    if (!id) continue;
    const title = String(yNote.get('title') ?? 'Untitled Note');
    const folderId = (yNote.get('folderId') as string | null) ?? null;
    const updatedAt = Number(yNote.get('updatedAt') ?? 0);
    const yContent = yNote.get('content');
    const content = yContent instanceof Y.Text ? yContent.toString() : String(yContent ?? '');
    notes.push({ id, title, folderId, content, tags: extractTags(content), updatedAt });
  }
  notes.sort((a, b) => b.updatedAt - a.updatedAt);

  const canvases: CanvasDocument[] = [];
  const yCanvases = doc.getMap<Y.Map<unknown>>('canvases');
  for (const yCanvas of yCanvases.values()) {
    const metaRaw = yCanvas.get('meta');
    if (typeof metaRaw !== 'string') continue;
    try {
      const meta = JSON.parse(metaRaw) as Omit<CanvasDocument, 'elements'>;
      const elements: CanvasElement[] = [];
      const yElements = yCanvas.get('elements');
      if (yElements instanceof Y.Map) {
        for (const elRaw of yElements.values()) {
          if (typeof elRaw === 'string') {
            elements.push(JSON.parse(elRaw) as CanvasElement);
          }
        }
      }
      canvases.push({ ...meta, elements });
    } catch {
      // Skip malformed canvas
    }
  }
  canvases.sort((a, b) => b.updatedAt - a.updatedAt);

  return { folders, notes, canvases };
}

/**
 * Pure two-way state-vector sync helper used on reconnection and in conflict tests.
 */
export function syncYDocsBidirectional(docA: Y.Doc, docB: Y.Doc): void {
  const svA = Y.encodeStateVector(docA);
  const svB = Y.encodeStateVector(docB);
  const diffForA = Y.encodeStateAsUpdate(docB, svA);
  const diffForB = Y.encodeStateAsUpdate(docA, svB);
  Y.applyUpdate(docA, diffForA, 'remote');
  Y.applyUpdate(docB, diffForB, 'remote');
}

// ============================================================================
// Live Collaboration Session (BroadcastChannel + WebRTC + Offline Queue)
// ============================================================================

export class CollabSession {
  readonly doc: Y.Doc;
  readonly roomId: string;
  readonly peerId: string;
  peerName: string;
  readonly peerColor: string;

  private channel: BroadcastChannel | null = null;
  private rtcPeer: RTCPeerConnection | null = null;
  private rtcChannel: RTCDataChannel | null = null;
  private peersMap = new Map<string, RemotePeer>();
  private applyingRemote = false;
  private heartbeatTimer: number | null = null;
  private pendingUpdates: Uint8Array[] = [];
  private isOnline = true;
  private status: CollabConnectionStatus = 'connecting';
  private localPresence: Partial<RemotePeer> = {};

  onRemoteState?: (payload: CollabSyncPayload) => void;
  onPeersChange?: (peers: RemotePeer[]) => void;
  onRtcStatusChange?: (status: 'disconnected' | 'connecting' | 'connected') => void;
  onStatusChange?: (status: CollabConnectionStatus, queuedCount: number) => void;

  private boundOnline = () => this.handleNetworkChange(true);
  private boundOffline = () => this.handleNetworkChange(false);

  constructor(roomId: string, peerName = 'Guest') {
    this.roomId = roomId.trim() || 'slatework-room';
    this.peerId = `peer-${Math.random().toString(36).slice(2, 9)}`;
    this.peerName = peerName;
    this.peerColor = PEER_COLORS[Math.floor(Math.random() * PEER_COLORS.length)];
    this.doc = new Y.Doc();
    this.isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;

    this.doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === 'remote') return;
      if (!this.isOnline) {
        this.pendingUpdates.push(update);
        this.emitStatus('offline');
        return;
      }
      this.broadcastPacket({
        kind: 'y-update',
        senderId: this.peerId,
        data: Array.from(update),
      });
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.boundOnline);
      window.addEventListener('offline', this.boundOffline);
    }

    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(`slatework-collab-${this.roomId}`);
      this.channel.onmessage = (ev: MessageEvent<BroadcastPacket>) => {
        this.handlePacket(ev.data);
      };
    }

    this.heartbeatTimer =
      typeof window !== 'undefined'
        ? window.setInterval(() => {
            const now = Date.now();
            let changed = false;
            for (const [id, p] of this.peersMap.entries()) {
              if (now - p.lastSeen > 9000) {
                this.peersMap.delete(id);
                changed = true;
              }
            }
            if (changed) {
              this.onPeersChange?.(Array.from(this.peersMap.values()));
            }
            if (this.isOnline) {
              this.broadcastPresence();
            }
          }, 2500)
        : null;

    if (!this.isOnline) {
      this.emitStatus('offline');
    } else {
      this.emitStatus('synced');
      this.sendSyncStep1();
    }
  }

  private emitStatus(next: CollabConnectionStatus) {
    this.status = next;
    this.onStatusChange?.(next, this.pendingUpdates.length);
  }

  private handleNetworkChange(online: boolean) {
    this.isOnline = online;
    if (!online) {
      this.emitStatus('offline');
      return;
    }
    this.emitStatus('reconnecting');
    // Flush queued offline diffs and exchange state vectors
    if (this.pendingUpdates.length > 0) {
      const merged = Y.mergeUpdates(this.pendingUpdates);
      this.pendingUpdates = [];
      this.broadcastPacket({
        kind: 'y-update',
        senderId: this.peerId,
        data: Array.from(merged),
      });
    }
    this.sendSyncStep1();
    this.broadcastPresence();
    this.emitStatus('synced');
  }

  private sendSyncStep1() {
    const sv = Y.encodeStateVector(this.doc);
    this.broadcastPacket({
      kind: 'sync-step-1',
      senderId: this.peerId,
      data: Array.from(sv),
      peer: this.buildPeerSnapshot(),
    });
  }

  private buildPeerSnapshot(): RemotePeer {
    return {
      id: this.peerId,
      name: this.peerName,
      color: this.peerColor,
      cursor: this.localPresence.cursor,
      canvasId: this.localPresence.canvasId,
      noteId: this.localPresence.noteId,
      view: this.localPresence.view,
      selectedIds: this.localPresence.selectedIds,
      status: 'active',
      lastSeen: Date.now(),
    };
  }

  private broadcastPresence() {
    this.broadcastPacket({
      kind: 'presence',
      senderId: this.peerId,
      peer: this.buildPeerSnapshot(),
    });
  }

  getConnectionStatus(): CollabConnectionStatus {
    return this.status;
  }

  getQueuedUpdateCount(): number {
    return this.pendingUpdates.length;
  }

  private broadcastPacket(packet: BroadcastPacket) {
    if (!this.isOnline && packet.kind !== 'leave') return;
    try {
      this.channel?.postMessage(packet);
    } catch {
      // Ignore closed channel
    }
    if (this.rtcChannel && this.rtcChannel.readyState === 'open') {
      try {
        this.rtcChannel.send(JSON.stringify(packet));
      } catch {
        // Ignore transient data channel error
      }
    }
  }

  private handlePacket(packet: BroadcastPacket) {
    if (!packet || packet.senderId === this.peerId) return;

    if (packet.kind === 'leave') {
      this.peersMap.delete(packet.senderId);
      this.onPeersChange?.(Array.from(this.peersMap.values()));
      return;
    }

    if (packet.peer) {
      this.peersMap.set(packet.senderId, {
        ...packet.peer,
        lastSeen: Date.now(),
      });
      this.onPeersChange?.(Array.from(this.peersMap.values()));
    }

    if (packet.kind === 'sync-step-1' && packet.data) {
      const diff = Y.encodeStateAsUpdate(this.doc, new Uint8Array(packet.data));
      this.broadcastPacket({
        kind: 'sync-step-2',
        senderId: this.peerId,
        data: Array.from(diff),
      });
      return;
    }

    if (packet.kind === 'request-state') {
      const fullUpdate = Y.encodeStateAsUpdate(this.doc);
      this.broadcastPacket({
        kind: 'sync-step-2',
        senderId: this.peerId,
        data: Array.from(fullUpdate),
      });
      return;
    }

    if ((packet.kind === 'y-update' || packet.kind === 'sync-step-2') && packet.data) {
      try {
        this.applyingRemote = true;
        Y.applyUpdate(this.doc, new Uint8Array(packet.data), 'remote');
        const nextPayload = readPayloadFromYDoc(this.doc);
        if (nextPayload.notes.length > 0 || nextPayload.canvases.length > 0) {
          this.onRemoteState?.(nextPayload);
        }
        if (this.isOnline) {
          this.emitStatus('synced');
        }
      } catch {
        // Ignore malformed remote update
      } finally {
        this.applyingRemote = false;
      }
    }
  }

  pushLocalState(payload: CollabSyncPayload) {
    if (this.applyingRemote) return;
    syncPayloadToYDoc(this.doc, payload, 'local');
  }

  updatePresence(patch: {
    cursor?: { x: number; y: number };
    canvasId?: string;
    noteId?: string;
    view?: WorkspaceView;
    selectedIds?: string[];
  }) {
    this.localPresence = { ...this.localPresence, ...patch };
    if (this.isOnline) {
      this.broadcastPresence();
    }
  }

  broadcastCursor(cursor: { x: number; y: number }, canvasId: string) {
    this.updatePresence({ cursor, canvasId });
  }

  setPeerName(name: string) {
    this.peerName = name.trim() || 'Guest';
    this.broadcastPresence();
  }

  private setupDataChannel(dc: RTCDataChannel) {
    this.rtcChannel = dc;
    dc.onopen = () => {
      this.onRtcStatusChange?.('connected');
      this.emitStatus('synced');
      this.sendSyncStep1();
    };
    dc.onclose = () => {
      this.onRtcStatusChange?.('disconnected');
      this.emitStatus(this.isOnline ? 'reconnecting' : 'offline');
    };
    dc.onmessage = (ev) => {
      try {
        const packet = JSON.parse(String(ev.data)) as BroadcastPacket;
        this.handlePacket(packet);
      } catch {
        // Ignore
      }
    };
  }

  private waitForIceComplete(pc: RTCPeerConnection): Promise<void> {
    if (pc.iceGatheringState === 'complete') return Promise.resolve();
    return new Promise((resolve) => {
      const timeout = window.setTimeout(resolve, 2500);
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === 'complete') {
          window.clearTimeout(timeout);
          resolve();
        }
      };
    });
  }

  async createOfferCode(): Promise<string> {
    this.rtcPeer?.close();
    this.onRtcStatusChange?.('connecting');
    this.emitStatus('connecting');
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });
    this.rtcPeer = pc;
    const dc = pc.createDataChannel('slatework-sync');
    this.setupDataChannel(dc);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await this.waitForIceComplete(pc);
    return btoa(JSON.stringify(pc.localDescription));
  }

  async acceptOfferAndCreateAnswer(offerCode: string): Promise<string> {
    this.rtcPeer?.close();
    this.onRtcStatusChange?.('connecting');
    this.emitStatus('connecting');
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });
    this.rtcPeer = pc;
    pc.ondatachannel = (ev) => this.setupDataChannel(ev.channel);
    const offer = JSON.parse(atob(offerCode.trim())) as RTCSessionDescriptionInit;
    await pc.setRemoteDescription(offer);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await this.waitForIceComplete(pc);
    return btoa(JSON.stringify(pc.localDescription));
  }

  async acceptAnswer(answerCode: string): Promise<void> {
    if (!this.rtcPeer) throw new Error('Create an invite offer first.');
    const answer = JSON.parse(atob(answerCode.trim())) as RTCSessionDescriptionInit;
    await this.rtcPeer.setRemoteDescription(answer);
  }

  destroy() {
    if (this.heartbeatTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.heartbeatTimer);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.boundOnline);
      window.removeEventListener('offline', this.boundOffline);
    }
    this.broadcastPacket({ kind: 'leave', senderId: this.peerId });
    this.channel?.close();
    this.rtcChannel?.close();
    this.rtcPeer?.close();
    this.doc.destroy();
  }
}

export interface SharePayload {
  v: 1;
  title: string;
  notes: NoteDocument[];
  canvases: CanvasDocument[];
  folders: VaultFolder[];
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export async function encodeShareSnapshot(payload: SharePayload): Promise<string> {
  const json = JSON.stringify(payload);
  const rawBytes = new TextEncoder().encode(json);
  if (typeof CompressionStream !== 'undefined') {
    const cs = new CompressionStream('gzip');
    const writer = cs.writable.getWriter();
    writer.write(rawBytes);
    writer.close();
    const compressed = new Uint8Array(await new Response(cs.readable).arrayBuffer());
    return `gz:${bytesToBase64Url(compressed)}`;
  }
  return `raw:${bytesToBase64Url(rawBytes)}`;
}

export async function decodeShareSnapshot(hashValue: string): Promise<SharePayload | null> {
  try {
    const clean = hashValue.replace(/^#share=/, '').trim();
    if (!clean) return null;
    if (clean.startsWith('gz:') && typeof DecompressionStream !== 'undefined') {
      const bytes = base64UrlToBytes(clean.slice(3));
      const ds = new DecompressionStream('gzip');
      const writer = ds.writable.getWriter();
      writer.write(bytes as unknown as BufferSource);
      writer.close();
      const text = await new Response(ds.readable).text();
      return JSON.parse(text) as SharePayload;
    }
    const raw = clean.startsWith('raw:') ? clean.slice(4) : clean;
    const text = new TextDecoder().decode(base64UrlToBytes(raw));
    return JSON.parse(text) as SharePayload;
  } catch {
    return null;
  }
}
