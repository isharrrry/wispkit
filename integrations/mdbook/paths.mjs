import { lstatSync, realpathSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';

export function inside(root, path) {
  const rel = relative(root, path);
  return !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep);
}

// Check every existing component, including dangling links and junctions, before
// testing for existence or making directories. Missing descendants may be outputs.
export function checked(root, path) {
  if (typeof path !== 'string' || !path || path.includes('\0')) throw new Error('Invalid mdbook path');
  const full = resolve(root, path);
  if (!inside(root, full)) throw new Error(`Outside mdbook root: ${path}`);
  const parts = relative(root, full).split(sep).filter(Boolean);
  if (process.platform === 'win32' && parts.some(s => /[:. ]$|:|^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(s))) {
    throw new Error(`Invalid Windows path: ${path}`);
  }
  let cursor = root;
  for (const part of parts) {
    cursor = join(cursor, part);
    const st = lstatSync(cursor, { throwIfNoEntry: false });
    if (!st) break;
    if (st.isSymbolicLink() || (!st.isFile() && !st.isDirectory())) throw new Error(`Unsupported link or device: ${cursor}`);
  }
  return full;
}

export function canonicalRoot(root) {
  if (!root || !isAbsolute(root)) throw new Error('An absolute mdbook root directory is required');
  const dir = realpathSync(root);
  if (!lstatSync(dir).isDirectory()) throw new Error('Invalid mdbook root directory');
  return dir;
}
