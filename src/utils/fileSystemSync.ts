import { CanvasDocument, NoteDocument, VaultFolder } from '../types';
import { extractTags } from './links';

interface WindowWithFsPicker extends Window {
  showDirectoryPicker?: (options?: {
    mode?: 'read' | 'readwrite';
  }) => Promise<FileSystemDirectoryHandle>;
}

interface DirHandleWithEntries extends FileSystemDirectoryHandle {
  entries: () => AsyncIterableIterator<[string, FileSystemHandle]>;
}

export function isFileSystemSyncSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as WindowWithFsPicker).showDirectoryPicker === 'function'
  );
}

export async function pickLocalDirectory(): Promise<FileSystemDirectoryHandle | null> {
  const picker = (window as WindowWithFsPicker).showDirectoryPicker;
  if (!picker) return null;
  try {
    return await picker({ mode: 'readwrite' });
  } catch {
    return null;
  }
}

function sanitizeFsName(name: string): string {
  return (
    name
      .trim()
      .replace(/[<>:"/\\|?*]+/g, '-')
      .replace(/\s+/g, ' ')
      .slice(0, 80) || 'Untitled'
  );
}

async function getSubDirForFolder(
  root: FileSystemDirectoryHandle,
  folderId: string | null,
  folderMap: Map<string, VaultFolder>,
): Promise<FileSystemDirectoryHandle> {
  if (!folderId) return root;
  const parts: string[] = [];
  let cur: VaultFolder | undefined = folderMap.get(folderId);
  let guard = 0;
  while (cur && guard < 12) {
    parts.unshift(sanitizeFsName(cur.name));
    cur = cur.parentId ? folderMap.get(cur.parentId) : undefined;
    guard += 1;
  }
  let dir = root;
  for (const part of parts) {
    dir = await dir.getDirectoryHandle(part, { create: true });
  }
  return dir;
}

export async function saveWorkspaceToDirectory(
  root: FileSystemDirectoryHandle,
  state: {
    folders: VaultFolder[];
    notes: NoteDocument[];
    canvases: CanvasDocument[];
  },
): Promise<{ notesSaved: number; canvasesSaved: number }> {
  const folderMap = new Map(state.folders.map((f) => [f.id, f]));
  let notesSaved = 0;
  let canvasesSaved = 0;

  for (const note of state.notes) {
    const dir = await getSubDirForFolder(root, note.folderId, folderMap);
    const filename = `${sanitizeFsName(note.title)}.md`;
    const fileHandle = await dir.getFileHandle(filename, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(note.content);
    await writable.close();
    notesSaved += 1;
  }

  for (const canvas of state.canvases) {
    const dir = await getSubDirForFolder(root, canvas.folderId, folderMap);
    const filename = `${sanitizeFsName(canvas.title)}.slatework.json`;
    const fileHandle = await dir.getFileHandle(filename, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(JSON.stringify(canvas, null, 2));
    await writable.close();
    canvasesSaved += 1;
  }

  return { notesSaved, canvasesSaved };
}

export async function loadWorkspaceFromDirectory(
  root: FileSystemDirectoryHandle,
): Promise<{
  folders: VaultFolder[];
  notes: NoteDocument[];
  canvases: CanvasDocument[];
}> {
  const folders: VaultFolder[] = [];
  const notes: NoteDocument[] = [];
  const canvases: CanvasDocument[] = [];

  const walk = async (
    dir: FileSystemDirectoryHandle,
    parentFolderId: string | null,
  ) => {
    const iterable = dir as DirHandleWithEntries;
    if (typeof iterable.entries !== 'function') return;

    for await (const [name, handle] of iterable.entries()) {
      if (name.startsWith('.')) continue;
      if (handle.kind === 'directory') {
        const folderId = `fs-folder-${name}-${folders.length + 1}`;
        folders.push({
          id: folderId,
          name,
          parentId: parentFolderId,
          collapsed: false,
        });
        await walk(handle as FileSystemDirectoryHandle, folderId);
      } else if (handle.kind === 'file') {
        const fileHandle = handle as FileSystemFileHandle;
        const file = await fileHandle.getFile();
        if (name.endsWith('.md')) {
          const content = await file.text();
          const title = name.replace(/\.md$/i, '');
          notes.push({
            id: `fs-note-${notes.length + 1}-${Date.now().toString(36)}`,
            title,
            folderId: parentFolderId,
            content,
            tags: extractTags(content),
            updatedAt: file.lastModified || Date.now(),
          });
        } else if (name.endsWith('.slatework.json') || name.endsWith('.canvas.json')) {
          try {
            const raw = JSON.parse(await file.text()) as Partial<CanvasDocument>;
            if (Array.isArray(raw.elements)) {
              canvases.push({
                id: raw.id || `fs-canvas-${canvases.length + 1}-${Date.now().toString(36)}`,
                title: raw.title || name.replace(/\.(slatework|canvas)\.json$/i, ''),
                folderId: parentFolderId,
                elements: raw.elements,
                background: raw.background || 'transparent',
                gridType: raw.gridType || 'dots',
                gridSize: raw.gridSize || 20,
                snapToGrid: raw.snapToGrid ?? true,
                defaultRenderStyle: raw.defaultRenderStyle || 'crisp',
                viewport: raw.viewport || { x: 60, y: 50, zoom: 0.9 },
                updatedAt: raw.updatedAt || file.lastModified || Date.now(),
              });
            }
          } catch {
            // Skip malformed JSON files
          }
        }
      }
    }
  };

  await walk(root, null);
  return { folders, notes, canvases };
}
