import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('./', import.meta.url));
const out = process.argv[2] || join(root, 'dist');
const input = process.env.MOBILE_API_BASE_URL;
if (!input || !URL.canParse(input)) throw new Error('Configura MOBILE_API_BASE_URL con el origen de la API.');
const api = new URL(input);
const local = ['localhost', '127.0.0.1', '[::1]'].includes(api.hostname);
if ((api.protocol !== 'https:' && !(local && api.protocol === 'http:')) ||
    api.href !== api.origin + '/') {
  throw new Error('MOBILE_API_BASE_URL debe contener solo el origen HTTPS de la API (HTTP permitido en localhost).');
}

const files = new Map();
for (const name of (await readdir(join(root, 'public'))).sort()) {
  files.set(name, await readFile(join(root, 'public', name)));
}
const worker = await readFile(join(root, 'sw.template.js'), 'utf8');
const hash = createHash('sha256').update(api.origin).update(worker);
for (const [name, bytes] of files) hash.update(name).update(bytes);
const version = hash.digest('hex').slice(0, 20);
const assets = '/v-' + version + '/';
await mkdir(join(out, assets), { recursive: true });

for (const [name, bytes] of files) {
  if (name === 'index.html') continue;
  await writeFile(join(out, assets, name), bytes);
}
const html = files.get('index.html').toString().replaceAll('__API_ORIGIN__', api.origin).replaceAll('__ASSETS__', assets);
await writeFile(join(out, 'index.html'), html);
await writeFile(join(out, assets, 'index.html'), html);
const urls = [...files.keys()].map(name => assets + name);
await writeFile(join(out, 'sw.js'), worker.replace('__VERSION__', version).replace('__URLS__', JSON.stringify(urls)));
console.log('Sitio estático generado en', out, '· versión', version);
