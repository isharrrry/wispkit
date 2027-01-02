import * as fs from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { workerData } from 'node:worker_threads';
import { checked, inside } from './paths.mjs';

// One conversion per worker. These bindings replace only upstream's fs/os/process
// imports: profile inheritance, attachments, chapter globs and nested images all
// cross the same gate, including paths resolved internally by the converter.
const { root, stage } = workerData;
const resources = dirname(fileURLToPath(import.meta.url));
const bundled = new Set(['default.yaml', 'mermaid.min.js'].map(name => join(resources, name)));
const image = /\.(?:png|jpe?g|gif|bmp|webp|svg|tiff?|emf|wmf|ico|avif)$/i;
export const isImage = path => image.test(path);
const document = /\.(?:md|markdown|docx?|ya?ml)$/i;
let virtual;
export function virtualManifest(path) {
  virtual = checked(root, path);
}

function readable(path) {
  if (bundled.has(path)) return path;
  return checked(inside(stage, path) ? stage : root, path);
}
function writable(path) {
  return checked(stage, path);
}
export function readFileSync(path, encoding) {
  const file = readable(path);
  if (file === virtual) return JSON.stringify({ book: { title: basename(dirname(file)) }, parts: [{ include: ['**'] }] });
  if (!document.test(file) && !image.test(file)) throw new Error(`Unsupported mdbook reference: ${file}`);
  if (fs.statSync(file).size > 128 * 1024 ** 2) throw new Error(`mdbook input exceeds 128 MiB: ${file}`);
  return fs.readFileSync(file, encoding);
}
export function existsSync(path) {
  return fs.existsSync(readable(path));
}
export function statSync(path) {
  return fs.statSync(readable(path));
}
export function readdirSync(path) {
  return fs.readdirSync(readable(path)).filter(name => !name.startsWith('.') && name !== 'node_modules' && name !== 'out' && !name.startsWith('converted-'));
}
export function copyFileSync(from, to) {
  if (!image.test(from) && !bundled.has(from)) throw new Error(`Unsupported image reference: ${from}`);
  fs.copyFileSync(readable(from), writable(to), fs.constants.COPYFILE_EXCL);
}
export function writeFileSync(path, ...args) {
  const target = writable(path);
  if (!document.test(target) && !image.test(target) && !/\.html$/i.test(target)) throw new Error(`Unsupported mdbook output: ${path}`);
  fs.writeFileSync(target, ...args);
}
export const mkdirSync = (path, opts) => fs.mkdirSync(writable(path), opts);
export const tmpdir = () => stage;
export const mkdtempSync = prefix => fs.mkdtempSync(writable(prefix));
export function rmSync(path, opts) {
  if (resolve(path) === stage) throw new Error('Refusing to remove the staging root');
  fs.rmSync(writable(path), opts);
}
export function spawnSync() {
  throw new Error('External processes are disabled for mdbook conversions');
}
