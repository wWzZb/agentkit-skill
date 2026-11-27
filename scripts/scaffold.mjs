#!/usr/bin/env node
import { cp, mkdir, readdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.argv.length !== 3) {
  console.error('用法：node scaffold.mjs <新项目目录>');
  process.exit(1);
}
const source = fileURLToPath(new URL('../assets/starter/', import.meta.url));
const destination = resolve(process.argv[2]);
if (destination === resolve(source) || destination.startsWith(resolve(source) + '/')) {
  throw new Error('项目目录不能放在模板内');
}
await mkdir(destination);
for (const entry of await readdir(source)) {
  await cp(join(source, entry), join(destination, entry), { recursive: true, errorOnExist: true, force: false });
}
console.log(destination);
