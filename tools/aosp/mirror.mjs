#!/usr/bin/env node
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const [hintPath, output] = process.argv.slice(2);
if (!hintPath || !output) throw new Error('Usage: mirror.mjs ANDROID_PREBUILT_JSON OUTPUT');
const hint = JSON.parse(await readFile(hintPath, 'utf8'));
const base = new URL('.', hint.manifest);
const get = async url => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response;
};
const digest = async path => {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
};
const manifestText = await (await get(hint.manifest)).text();
const manifest = JSON.parse(manifestText);
const root = resolve(output, manifest.version);
await mkdir(root, { recursive: true });
async function download(file, url = new URL(file.path, base)) {
  const path = resolve(root, file.path);
  if (!path.startsWith(root + '/')) throw new Error(`Invalid image path: ${file.path}`);
  if (await stat(path).then(s => s.size === file.size).catch(() => false)) {
    if (await digest(path) === file.sha256) return;
  }
  await mkdir(dirname(path), { recursive: true });
  console.log(`Downloading ${file.path} (${file.size} bytes)`);
  await pipeline(Readable.fromWeb((await get(url)).body), createWriteStream(path + '.tmp'));
  if ((await stat(path + '.tmp')).size !== file.size || await digest(path + '.tmp') !== file.sha256) throw new Error(`Image checksum mismatch: ${file.path}`);
  await rename(path + '.tmp', path);
}
// Mirror the complete manifest, including GPL sources, so the runtime does
// not depend on another origin's CORS policy or orphan its source archives.
for (const file of manifest.files) await download(file);
const layoutText = await (await get(new URL('web/disk.json', base))).text();
const layout = JSON.parse(layoutText);
for (const file of layout.files) {
  const url = new URL(file.path, new URL('web/', base));
  await download({ ...file, path: url.pathname.slice(base.pathname.length) }, url);
}
await mkdir(`${root}/web`, { recursive: true });
await writeFile(`${root}/web/disk.json`, layoutText);
await download({ path: `snapshots/${hint.key}.snap`, size: hint.size, sha256: hint.sha256 }, hint.url);
const snapshot = await (await get(new URL(`snapshots/${hint.key}.json`, base))).text();
await writeFile(`${root}/snapshots/${hint.key}.json`, snapshot);
// Publish the manifest last: its presence means every named asset is ready.
await writeFile(`${root}/manifest.json`, manifestText);
console.log(`Verified image mirror: ${root}`);
