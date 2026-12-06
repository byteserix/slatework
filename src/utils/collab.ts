import * as Y from 'yjs';
import { CanvasDocument, NoteDocument, RemotePeer, VaultFolder } from '../types';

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
  kind: 'y-update' | 'presence' | 'leave' | 'request-state';
  senderId: string;
  data?: number[];
  peer?: RemotePeer;
}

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

  onRemoteState?: (payload: CollabSyncPayload) => void;
  onPeersChange?: (peers: RemotePeer[]) => void;
  onRtcStatusChange?: (status: 'disconnected' | 'connecting' | 'connected') => void;

  constructor(roomId: string, peerName = 'Guest') {
    this.roomId = roomId.trim() || 'slatework-room';
    this.peerId = `peer-${Math.random().toString(36).slice(2, 9)}`;
    this.peerName = peerName;
    this.peerColor = PEER_COLORS[Math.floor(Math.random() * PEER_COLORS.length)];
    this.doc = new Y.Doc();

    this.doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === 'remote') return;
      this.broadcastPacket({
        kind: 'y-update',
        senderId: this.peerId,
        data: Array.from(update),
      });
    });

    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(`slatework-collab-${this.roomId}`);
      this.channel.onmessage = (ev: MessageEvent<BroadcastPacket>) => {
        this.handlePacket(ev.data);
      };
    }

    this.heartbeatTimer = window.setInterval(() => {
      const now = Date.now();
      let changed = false;
      for (const [id, p] of this.peersMap.entries()) {
        if (now - p.lastSeen > 8000) {
          this.peersMap.delete(id);
          changed = true;
        }
      }
      if (changed) {
        this.onPeersChange?.(Array.from(this.peersMap.values()));
      }
      this.broadcastPacket({
        kind: 'presence',
        senderId: this.peerId,
        peer: {
          id: this.peerId,
          name: this.peerName,
          color: this.peerColor,
          lastSeen: now,
        },
      });
    }, 2500);

    // Announce & request current doc state from peers
    this.broadcastPacket({
      kind: 'request-state',
      senderId: this.peerId,
      peer: {
        id: this.peerId,
        name: this.peerName,
        color: this.peerColor,
        lastSeen: Date.now(),
      },
    });
  }

  private broadcastPacket(packet: BroadcastPacket) {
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

    if (packet.kind === 'request-state') {
      const fullUpdate = Y.encodeStateAsUpdate(this.doc);
      this.broadcastPacket({
        kind: 'y-update',
        senderId: this.peerId,
        data: Array.from(fullUpdate),
      });
      return;
    }

    if (packet.kind === 'y-update' && packet.data) {
      try {
        this.applyingRemote = true;
        Y.applyUpdate(this.doc, new Uint8Array(packet.data), 'remote');
        const yShared = this.doc.getMap<string>('workspace');
        const notesRaw = yShared.get('notes');
        const canvasesRaw = yShared.get('canvases');
        const foldersRaw = yShared.get('folders');
        if (notesRaw && canvasesRaw) {
          this.onRemoteState?.({
            notes: JSON.parse(notesRaw) as NoteDocument[],
            canvases: JSON.parse(canvasesRaw) as CanvasDocument[],
            folders: foldersRaw ? (JSON.parse(foldersRaw) as VaultFolder[]) : [],
          });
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
    const yShared = this.doc.getMap<string>('workspace');
    const nextNotes = JSON.stringify(payload.notes);
    const nextCanvases = JSON.stringify(payload.canvases);
    const nextFolders = JSON.stringify(payload.folders);

    this.doc.transact(() => {
      if (yShared.get('notes') !== nextNotes) yShared.set('notes', nextNotes);
      if (yShared.get('canvases') !== nextCanvases) yShared.set('canvases', nextCanvases);
      if (yShared.get('folders') !== nextFolders) yShared.set('folders', nextFolders);
    }, 'local');
  }

  broadcastCursor(cursor: { x: number; y: number }, canvasId: string) {
    this.broadcastPacket({
      kind: 'presence',
      senderId: this.peerId,
      peer: {
        id: this.peerId,
        name: this.peerName,
        color: this.peerColor,
        cursor,
        canvasId,
        lastSeen: Date.now(),
      },
    });
  }

  setPeerName(name: string) {
    this.peerName = name.trim() || 'Guest';
  }

  // Zero-backend manual WebRTC DataChannel handshake (for cross-device sync)
  private setupDataChannel(dc: RTCDataChannel) {
    this.rtcChannel = dc;
    dc.onopen = () => {
      this.onRtcStatusChange?.('connected');
      const fullUpdate = Y.encodeStateAsUpdate(this.doc);
      this.broadcastPacket({
        kind: 'y-update',
        senderId: this.peerId,
        data: Array.from(fullUpdate),
      });
    };
    dc.onclose = () => {
      this.onRtcStatusChange?.('disconnected');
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
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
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
