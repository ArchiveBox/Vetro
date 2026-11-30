#!/usr/bin/env node
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { PREBUILT_CHUNK, PREBUILT_FORMAT } from '../../web/node/prebuilt.mjs';

const [snapshot, metadata, original, output] = process.argv.slice(2);
if (!output) throw new Error('Usage: package-snapshot.mjs SNAPSHOT APP_METADATA ORIGINAL_INFO OUTPUT');
const bytes = await readFile(snapshot);
const meta = JSON.parse(await readFile(metadata, 'utf8'));
const { key, parts } = JSON.parse(await readFile(original, 'utf8'));
if (!/^[a-f0-9]{32}$/.test(key) || meta.size !== bytes.length) throw new Error('Snapshot metadata does not match the exported file');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const chunks = [];
for (let at = 0; at < bytes.length; at += PREBUILT_CHUNK) chunks.push(hash(bytes.subarray(at, at + PREBUILT_CHUNK)));
await mkdir(output, { recursive: true });
await copyFile(snapshot, `${output}/${key}.snap`);
// Preserve the engine's compatibility key and disk generations. The app's
// exported OPFS metadata, not the old image's timings, describes this state.
await writeFile(`${output}/${key}.json`, JSON.stringify({
  format: PREBUILT_FORMAT, version: 1, key, parts, size: bytes.length,
  sha256: hash(bytes), chunk: PREBUILT_CHUNK, chunks,
  meta: { ...meta, prebuilt: true },
}, null, 2) + '\n');
console.log(`${bytes.length} bytes, SHA-256 ${hash(bytes)}`);
