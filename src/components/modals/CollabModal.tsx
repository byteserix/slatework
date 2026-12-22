import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  FolderSync,
  HardDriveDownload,
  HardDriveUpload,
  Link2,
  Radio,
  Share2,
  Users,
  X,
} from 'lucide-react';
import { CollabConnectionStatus, RemotePeer } from '../../types';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { encodeShareSnapshot } from '../../utils/collab';
import {
  isFileSystemSyncSupported,
  loadWorkspaceFromDirectory,
  pickLocalDirectory,
  saveWorkspaceToDirectory,
} from '../../utils/fileSystemSync';

interface CollabModalProps {
  isOpen: boolean;
  onClose: () => void;
  collabRoom: string | null;
  peerName: string;
  remotePeers: RemotePeer[];
  rtcStatus: 'disconnected' | 'connecting' | 'connected';
  collabStatus?: CollabConnectionStatus;
  queuedUpdates?: number;
  onJoinRoom: (roomId: string, name: string) => void;
  onLeaveRoom: () => void;
  onCreateWebRtcOffer: () => Promise<string>;
  onAcceptWebRtcOffer: (offer: string) => Promise<string>;
  onAcceptWebRtcAnswer: (answer: string) => Promise<void>;
  dirHandle: FileSystemDirectoryHandle | null;
  onSetDirHandle: (handle: FileSystemDirectoryHandle | null) => void;
}

export const CollabModal: React.FC<CollabModalProps> = ({
  isOpen,
  onClose,
  collabRoom,
  peerName,
  remotePeers,
  rtcStatus,
  collabStatus = 'disconnected',
  queuedUpdates = 0,
  onJoinRoom,
  onLeaveRoom,
  onCreateWebRtcOffer,
  onAcceptWebRtcOffer,
  onAcceptWebRtcAnswer,
  dirHandle,
  onSetDirHandle,
}) => {
  const notes = useWorkspaceStore((s) => s.notes);
  const canvases = useWorkspaceStore((s) => s.canvases);
  const folders = useWorkspaceStore((s) => s.folders);
  const importWorkspaceState = useWorkspaceStore((s) => s.importWorkspaceState);
  const showToast = useWorkspaceStore((s) => s.showToast);

  const [tab, setTab] = useState<'room' | 'share' | 'disk'>('room');
  const [roomInput, setRoomInput] = useState(collabRoom || 'studio-room-1');
  const [nameInput, setNameInput] = useState(peerName || 'Designer');
  const [offerOut, setOfferOut] = useState('');
  const [offerIn, setOfferIn] = useState('');
  const [answerOut, setAnswerOut] = useState('');
  const [answerIn, setAnswerIn] = useState('');
  const [shareUrl, setShareUrl] = useState('');
  const [copiedShare, setCopiedShare] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const fsSupported = isFileSystemSyncSupported();

  const handleGenerateShareUrl = async () => {
    const encoded = await encodeShareSnapshot({
      v: 1,
      title: 'Shared Slatework Snapshot',
      notes,
      canvases,
      folders,
    });
    const url = `${window.location.origin}${window.location.pathname}#share=${encoded}`;
    setShareUrl(url);
    navigator.clipboard?.writeText(url);
    setCopiedShare(true);
    setTimeout(() => setCopiedShare(false), 1800);
    showToast('Shareable read-only link copied');
  };

  const handleConnectFolder = async () => {
    const handle = await pickLocalDirectory();
    if (handle) {
      onSetDirHandle(handle);
      showToast(`Connected folder: ${handle.name}`);
    }
  };

  const handleSaveToDisk = async () => {
    if (!dirHandle) return;
    const res = await saveWorkspaceToDirectory(dirHandle, { folders, notes, canvases });
    showToast(`Saved ${res.notesSaved} notes & ${res.canvasesSaved} canvases to disk`);
  };

  const handleLoadFromDisk = async () => {
    if (!dirHandle) return;
    const loaded = await loadWorkspaceFromDirectory(dirHandle);
    importWorkspaceState(loaded);
    showToast(`Loaded ${loaded.notes.length} notes & ${loaded.canvases.length} canvases`);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(5, 8, 15, 0.55)', backdropFilter: 'blur(4px)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Collaborate and Sync"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] shadow-[var(--shadow-lg)] overflow-hidden flex flex-col max-h-[85vh]">
        {collabRoom && (
          <div className="px-5 py-2 border-b border-[var(--border-subtle)] bg-black/15 flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-2 font-medium">
              <span
                className={`h-2 w-2 rounded-full ${
                  collabStatus === 'synced'
                    ? 'bg-emerald-400'
                    : collabStatus === 'offline'
                      ? 'bg-rose-400'
                      : 'bg-amber-400 animate-pulse'
                }`}
              />
              Status: <span className="capitalize">{collabStatus}</span>
              {queuedUpdates > 0 && (
                <span className="text-[10px] font-mono text-amber-300">
                  ({queuedUpdates} queued offline)
                </span>
              )}
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">
              {remotePeers.length} peer{remotePeers.length === 1 ? '' : 's'} active
            </span>
          </div>
        )}
        <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[var(--teal)]" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Collaborate, Share &amp; Local Sync
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close collaborate modal"
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-2 flex items-center gap-2 border-b border-[var(--border-subtle)]">
          {(
            [
              { id: 'room', label: 'Live CRDT Room', Icon: Radio },
              { id: 'share', label: 'Share Snapshot Link', Icon: Share2 },
              { id: 'disk', label: 'Local Folder Sync', Icon: FolderSync },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                tab === id
                  ? 'border-[var(--teal)] text-[var(--text-primary)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {tab === 'room' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)]/40 space-y-3">
                <div className="text-[var(--text-secondary)]">
                  Sync canvases, notes, and live cursors across open browser tabs instantly via Yjs CRDT, or connect two devices directly via WebRTC peer handshake.
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder="Your display name"
                    className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-app)] text-[var(--text-primary)] outline-none focus:border-[var(--teal)]"
                  />
                  <input
                    type="text"
                    value={roomInput}
                    onChange={(e) => setRoomInput(e.target.value)}
                    placeholder="Room ID"
                    className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-app)] font-mono-code text-[var(--text-primary)] outline-none focus:border-[var(--teal)]"
                  />
                </div>
                <div className="flex items-center justify-between">
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {collabRoom ? (
                      <span className="text-[var(--teal)] font-medium">
                        Live in "{collabRoom}" · {remotePeers.length + 1} participant(s)
                      </span>
                    ) : (
                      <span>Not connected to a live room</span>
                    )}
                  </div>
                  {collabRoom ? (
                    <button
                      type="button"
                      onClick={onLeaveRoom}
                      className="px-3 py-1.5 rounded-lg bg-[var(--danger)]/15 text-[var(--danger)] font-medium cursor-pointer"
                    >
                      Leave Room
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onJoinRoom(roomInput, nameInput)}
                      className="px-3.5 py-1.5 rounded-lg bg-[var(--teal)] text-white font-medium cursor-pointer"
                    >
                      Join Room
                    </button>
                  )}
                </div>
              </div>

              {collabRoom && (
                <div className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)]/30 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--text-primary)]">
                      Direct Peer-to-Peer (WebRTC)
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      Status: {rtcStatus}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={async () => setOfferOut(await onCreateWebRtcOffer())}
                        className="w-full py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--accent)] font-medium cursor-pointer"
                      >
                        1. Create Invite Code
                      </button>
                      {offerOut && (
                        <textarea
                          readOnly
                          rows={2}
                          value={offerOut}
                          className="w-full p-2 rounded-lg bg-[var(--bg-app)] border border-[var(--border)] font-mono-code text-[10px]"
                        />
                      )}
                      <input
                        type="text"
                        value={answerIn}
                        onChange={(e) => setAnswerIn(e.target.value)}
                        placeholder="Paste peer answer code..."
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-app)] border border-[var(--border)] font-mono-code text-[11px]"
                      />
                      <button
                        type="button"
                        disabled={!answerIn.trim()}
                        onClick={() => onAcceptWebRtcAnswer(answerIn)}
                        className="w-full py-1.5 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-hover)] font-medium cursor-pointer disabled:opacity-40"
                      >
                        Connect Answer
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <input
                        type="text"
                        value={offerIn}
                        onChange={(e) => setOfferIn(e.target.value)}
                        placeholder="Paste invite code from host..."
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-app)] border border-[var(--border)] font-mono-code text-[11px]"
                      />
                      <button
                        type="button"
                        disabled={!offerIn.trim()}
                        onClick={async () => setAnswerOut(await onAcceptWebRtcOffer(offerIn))}
                        className="w-full py-1.5 rounded-lg bg-[var(--teal-soft)] text-[var(--teal)] font-medium cursor-pointer disabled:opacity-40"
                      >
                        2. Accept Invite &amp; Generate Answer
                      </button>
                      {answerOut && (
                        <textarea
                          readOnly
                          rows={2}
                          value={answerOut}
                          className="w-full p-2 rounded-lg bg-[var(--bg-app)] border border-[var(--border)] font-mono-code text-[10px]"
                        />
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'share' && (
            <div className="space-y-3">
              <p className="text-[var(--text-secondary)]">
                Generate a compressed read-only snapshot URL containing your current canvases and notes. Anyone opening the link can inspect your workspace in read-only mode.
              </p>
              <button
                type="button"
                onClick={handleGenerateShareUrl}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-medium cursor-pointer"
              >
                {copiedShare ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
                <span>{copiedShare ? 'Link Copied!' : 'Generate & Copy Share Link'}</span>
              </button>
              {shareUrl && (
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={shareUrl}
                    className="flex-1 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--bg-app)] font-mono-code text-[11px] text-[var(--text-secondary)]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(shareUrl);
                      showToast('Share link copied');
                    }}
                    className="p-2 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {tab === 'disk' && (
            <div className="space-y-3">
              <p className="text-[var(--text-secondary)]">
                Connect a local folder on your computer to read and write real <span className="font-mono-code">.md</span> notes and <span className="font-mono-code">.slatework.json</span> canvas files directly on disk.
              </p>
              {!fsSupported ? (
                <div className="p-3 rounded-xl border border-[var(--amber)]/40 bg-[var(--amber-soft)] text-[var(--amber)]">
                  Your browser does not support the File System Access API. Use a Chromium-based browser (Chrome / Edge) or export JSON from the workspace menu.
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between p-3 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)]/40">
                    <div>
                      <div className="font-medium text-[var(--text-primary)]">
                        {dirHandle ? `Connected: ${dirHandle.name}` : 'No folder connected'}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {dirHandle
                          ? 'Ready to sync notes & canvases with disk'
                          : 'Select a directory on your machine'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleConnectFolder}
                      className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white font-medium cursor-pointer"
                    >
                      {dirHandle ? 'Change Folder' : 'Choose Folder'}
                    </button>
                  </div>

                  {dirHandle && (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={handleSaveToDisk}
                        className="flex items-center justify-center gap-2 py-2 rounded-xl bg-[var(--teal-soft)] text-[var(--teal)] hover:bg-[var(--teal)] hover:text-white font-medium cursor-pointer transition-colors"
                      >
                        <HardDriveDownload className="w-3.5 h-3.5" />
                        <span>Save Workspace to Disk</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleLoadFromDisk}
                        className="flex items-center justify-center gap-2 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--accent)] text-[var(--text-primary)] font-medium cursor-pointer"
                      >
                        <HardDriveUpload className="w-3.5 h-3.5" />
                        <span>Load from Disk</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
