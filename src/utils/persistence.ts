import { CanvasDocument, NoteDocument, VaultFolder } from '../types';

export const RECOVERY_STORAGE_KEY = 'slatework-recovery-v2';
export const SESSION_FLAG_KEY = 'slatework-session-active-v2';

export interface RecoveryWorkspaceData {
  folders: VaultFolder[];
  notes: NoteDocument[];
  canvases: CanvasDocument[];
  activeCanvasId: string;
  activeNoteId: string;
}

export interface RecoveryCheckpoint {
  schema: 'slatework-recovery/v2';
  sessionId: string;
  savedAt: number;
  dirty: boolean;
  workspace: RecoveryWorkspaceData;
}

export function createSessionId(): string {
  return `ses-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function writeRecoveryCheckpoint(
  sessionId: string,
  workspace: RecoveryWorkspaceData,
  dirty = false,
): { ok: boolean; savedAt: number; error?: string } {
  const savedAt = Date.now();
  const payload: RecoveryCheckpoint = {
    schema: 'slatework-recovery/v2',
    sessionId,
    savedAt,
    dirty,
    workspace,
  };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(RECOVERY_STORAGE_KEY, JSON.stringify(payload));
    }
    return { ok: true, savedAt };
  } catch (err) {
    return {
      ok: false,
      savedAt,
      error: err instanceof Error ? err.message : 'Storage quota exceeded',
    };
  }
}

export function readRecoveryCheckpoint(): RecoveryCheckpoint | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(RECOVERY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RecoveryCheckpoint;
    if (
      parsed?.schema !== 'slatework-recovery/v2' ||
      !parsed.workspace ||
      !Array.isArray(parsed.workspace.notes) ||
      !Array.isArray(parsed.workspace.canvases)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearRecoveryCheckpoint(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(RECOVERY_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function markSessionActive(sessionId: string): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const prev = localStorage.getItem(SESSION_FLAG_KEY);
    localStorage.setItem(SESSION_FLAG_KEY, sessionId);
    return Boolean(prev && prev !== sessionId);
  } catch {
    return false;
  }
}

export function markSessionCleanExit(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(SESSION_FLAG_KEY);
    }
  } catch {
    // Ignore
  }
}

export function shouldOfferRecovery(
  uncleanPrevSession: boolean,
  checkpoint: RecoveryCheckpoint | null,
  lastPersistedAt: number,
): boolean {
  if (!checkpoint) return false;
  if (uncleanPrevSession && checkpoint.dirty) return true;
  return checkpoint.savedAt > lastPersistedAt + 2000;
}
