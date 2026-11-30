#!/usr/bin/env node
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const [source, destination] = process.argv.slice(2).map(p => resolve(p));
if (!source || !destination) throw new Error('Usage: package-app.mjs UPSTREAM_PAGES OUTPUT');
// Keep the engine paired with the upstream snapshot and its matching GPL
// sources. Changing a WASM build can invalidate the saved Android machine.
// These are the artifacts of upstream commit ad002823, CI run 46402579079.
for (const [name, hash] of Object.entries({
  'vetro_wasm.wasm': 'e670d3077af3e33efc51f80e781d718096feee2f56c59301826f775e3949f197',
  'vetro_wasm_threads.wasm': '453953747cf5462d7cab8c8dd5b8a18ea52fa5e2bade93f712d1872d55232610',
})) {
  const bytes = await readFile(`${source}/wasm/${name}`);
  if (createHash('sha256').update(bytes).digest('hex') !== hash) throw new Error(`Unexpected upstream engine: ${name}`);
}
await mkdir(destination, { recursive: true });
await cp(source, destination, { recursive: true });
for (const directory of ['app', 'node']) await cp(`${root}/web/${directory}`, `${destination}/${directory}`, { recursive: true });
await cp(`${root}/relay/src`, `${destination}/relay/src`, { recursive: true });
const localRelay = `${destination}/node/local-relay.mjs`;
await writeFile(localRelay, (await readFile(localRelay, 'utf8')).replaceAll('../../relay/src/', '../relay/src/'));
for (const name of ['LICENSE.md', 'NOTICE']) await cp(`${root}/${name}`, `${destination}/${name}`);
// Absolute upstream links keep the guide and support destinations working
// when this app is embedded under another site's /live path.
let html = await readFile(`${destination}/app/index.html`, 'utf8');
html = html.replace('href="../docs/"', 'href="https://1vcian.me/Vetro/docs/"')
  .replace('href="../#support"', 'href="../LICENSE.md"').replace('>Support</a>', '>License</a>')
  .replace('href="https://github.com/1vcian/Vetro"', 'href="https://github.com/ArchiveBox/Vetro"');
html = html.replace('Vetro runs in your browser: what you do here is not sent anywhere.', 'Powered by Vetro.');
await writeFile(`${destination}/app/index.html`, html);
