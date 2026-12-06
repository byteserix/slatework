import React, { useState } from 'react';
import { History, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

interface SnapshotsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SnapshotsModal: React.FC<SnapshotsModalProps> = ({ isOpen, onClose }) => {
  const activeView = useWorkspaceStore((s) => s.activeView);
  const activeCanvasId = useWorkspaceStore((s) => s.activeCanvasId);
  const activeNoteId = useWorkspaceStore((s) => s.activeNoteId);
  const canvases = useWorkspaceStore((s) => s.canvases);
  const notes = useWorkspaceStore((s) => s.notes);
  const snapshots = useWorkspaceStore((s) => s.snapshots);
  const saveSnapshot = useWorkspaceStore((s) => s.saveSnapshot);
  const restoreSnapshot = useWorkspaceStore((s) => s.restoreSnapshot);
  const deleteSnapshot = useWorkspaceStore((s) => s.deleteSnapshot);

  const [labelDraft, setLabelDraft] = useState('');

  if (!isOpen) return null;

  const targetType: 'canvas' | 'note' = activeView === 'markdown' ? 'note' : 'canvas';
  const targetId = targetType === 'note' ? activeNoteId : activeCanvasId;
  const targetTitle =
    targetType === 'note'
      ? notes.find((n) => n.id === activeNoteId)?.title || 'Note'
      : canvases.find((c) => c.id === activeCanvasId)?.title || 'Canvas';

  const handleSave = () => {
    saveSnapshot(targetType, targetId, labelDraft);
    setLabelDraft('');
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
      aria-label="Version Snapshots"
    >
      <div className="w-full max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] shadow-[var(--shadow-lg)] overflow-hidden flex flex-col max-h-[80vh]">
        <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[var(--accent)]" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Version Snapshots
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <div className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)]/40 space-y-2.5">
            <div className="text-xs text-[var(--text-secondary)]">
              Save snapshot for <strong className="text-[var(--text-primary)]">{targetTitle}</strong> ({targetType})
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={labelDraft}
                onChange={(e) => setLabelDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSave();
                }}
                placeholder="Optional snapshot label (e.g. Before refactor)"
                className="flex-1 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-app)] text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
              <button
                type="button"
                onClick={handleSave}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Save</span>
              </button>
            </div>
          </div>

          {snapshots.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--text-muted)] border border-dashed border-[var(--border)] rounded-xl">
              No snapshots saved yet.
            </div>
          ) : (
            <div className="space-y-2">
              {snapshots.map((snap) => (
                <div
                  key={snap.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)]/30"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                        {snap.label}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-muted)] uppercase">
                        {snap.targetType}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      {new Date(snap.createdAt).toLocaleString('en-US', {
                        month: 'short',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        restoreSnapshot(snap.id);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-hover)] hover:bg-[var(--accent)] hover:text-white text-xs font-medium cursor-pointer transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Restore</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSnapshot(snap.id)}
                      title="Delete snapshot"
                      className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--bg-hover)] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
