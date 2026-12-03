import type { SavedFile } from '../core/api';

/** Saves a file the API produced (it sends the bytes as base64) through the browser's download. */
export function downloadFile(f: SavedFile) {
  const bytes = Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type: f.mime }));
  a.download = f.fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
