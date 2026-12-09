// node tests/modelDownload.test.ts
import assert from 'node:assert/strict';
import { registerRemoteModelStore, triggerModelDownload } from '../src/utils/stlStorageAndParser.ts';

const downloads: string[] = [];
globalThis.document = {
  createElement: () => ({
    href: '',
    download: '',
    click(this: { download: string }) {
      downloads.push(this.download);
    },
    remove() {},
  }),
  body: { appendChild() {} },
} as unknown as Document;
// downloadBlob revokes its URL after 60 s; run that at once so the test exits.
globalThis.setTimeout = ((fn: () => void) => (fn(), 0)) as unknown as typeof setTimeout;

let stored: ArrayBuffer | null = null;
registerRemoteModelStore({
  save: async () => '',
  load: async (key) => stored && { key, buffer: stored, fileName: 'part.stl', fileType: 'STL', savedAt: '' },
});

// A real upload that cannot be loaded must never be replaced by a generated sample.
assert.equal(await triggerModelDownload('part.stl', 'uid/part.stl', 'generic-stl'), false, 'server file');
assert.equal(await triggerModelDownload('part.stl', 'stl_browser_key', 'generic-stl'), false, 'browser file');
assert.deepEqual(downloads, []);

stored = new ArrayBuffer(8);
assert.equal(await triggerModelDownload('part.stl', 'uid/part.stl'), true);
// Seeded demo requests have no stored file and still get their sample.
assert.equal(await triggerModelDownload('seed.stl', undefined, 'drone-mount'), true);
assert.deepEqual(downloads, ['part.stl', 'seed.stl']);

console.log('modelDownload: ok');
