import { supabase } from './supabase';
import { registerRemoteModelStore } from '../utils/stlStorageAndParser';
import { registerRemoteImageStore } from '../utils/estimateImageStore';

// Files are stored encrypted on BST-Cloud by the "files" edge function (supabase/functions/files).
// The function and public.reserve_upload decide who may upload or read; the browser never talks to BST-Cloud.
type Kind = 'models' | 'estimates';

async function uploadFile(kind: Kind, name: string, blob: Blob, refusedMessage: string): Promise<string> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Please log in again to upload files.');
  const { data, error } = await supabase.functions.invoke(
    `files?kind=${kind}&name=${encodeURIComponent(name)}`,
    { body: blob }
  );
  if (error || typeof data?.path !== 'string') {
    const status = (error as { context?: Response } | null)?.context?.status ?? 0;
    throw new Error([400, 403, 413, 429].includes(status) ? refusedMessage : 'Upload failed. Please try again.');
  }
  return data.path;
}

async function downloadFile(kind: Kind, key: string): Promise<Blob | null> {
  const { data, error } = await supabase.functions.invoke(
    `files?kind=${kind}&path=${encodeURIComponent(key)}`,
    { method: 'GET' }
  );
  return error || !(data instanceof Blob) ? null : data;
}

registerRemoteModelStore({
  async save(buffer, fileName, fileType) {
    const ext = fileType.toLowerCase();
    const base = fileName.replace(/\.[^.]+$/, '') || 'model';
    return uploadFile(
      'models',
      `${base}.${ext}`,
      new Blob([buffer], { type: 'application/octet-stream' }),
      'Upload was refused (too many uploads this hour, or the file is not allowed).'
    );
  },
  async load(key) {
    const blob = await downloadFile('models', key);
    if (!blob) return null;
    return { key, buffer: await blob.arrayBuffer(), fileName: key.split('/').pop() ?? key, fileType: '', savedAt: '' };
  },
});

registerRemoteImageStore({
  save(png) {
    return uploadFile('estimates', 'estimate.png', png, 'Upload was refused (too many uploads this hour, or the image is too large).');
  },
  load(key) {
    return downloadFile('estimates', key);
  },
});
