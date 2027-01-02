import { constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative } from 'node:path';
import { Worker } from 'node:worker_threads';
import { canonicalRoot, checked } from './paths.mjs';

function run(workerData, signal) {
  return new Promise((resolveJob, reject) => {
    const worker = new Worker(new URL('./worker.mjs', import.meta.url), {
      workerData, execArgv: [], resourceLimits: { maxOldGenerationSizeMb: 512 },
    });
    let result, failure;
    const cancel = () => {
      failure = signal.reason ?? new Error('Conversion cancelled');
      void worker.terminate();
    };
    signal?.addEventListener('abort', cancel, { once: true });
    worker.once('message', data => { result = data; });
    worker.once('error', error => { failure ??= error; });
    worker.once('exit', code => {
      signal?.removeEventListener('abort', cancel);
      if (failure || code || !result) reject(failure ?? new Error(`mdbook worker exited (${code})`));
      else resolveJob(result);
    });
  });
}

// Never let an upstream writer operate on a real output path. Check *all*
// generated assets before publishing any file. Reuse identical shared HTML
// assets, but never replace or merge into an existing primary document.
function publish(root, stage, { destination, outputs, warnings }) {
  if (!outputs.length) return { outputs, warnings };
  const files = [];
  for (const name of readdirSync(stage, { recursive: true })) {
    const from = checked(stage, name);
    if (statSync(from).isDirectory()) continue;
    const to = checked(root, join(destination, name));
    if (existsSync(to)) {
      if (!outputs.includes(to) && identicalAsset(from, to)) continue;
      throw new Error(`Output already exists: ${to}`);
    }
    files.push({ from, to });
  }
  for (const { from, to } of files) {
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, checked(root, to), constants.COPYFILE_EXCL);
  }
  return { outputs, warnings };
}

function identicalAsset(from, to) {
  const st = statSync(to);
  return st.isFile() && statSync(from).size === st.size && readFileSync(from).equals(readFileSync(to));
}

function createStage(root) {
  // Embedded Android Node can report /tmp even when JNI set TMPDIR. Prefer the
  // app cache, then try the OS default, then the already-authorized workspace.
  // The leading dot excludes scratch data from mdbook's recursive enumerators.
  const android = process.platform === 'android' ||
    (process.platform === 'linux' && process.env.ANDROID_ROOT && process.env.ANDROID_DATA);
  const prefix = '.wispkit-mdbook-';
  if (!android) return mkdtempSync(join(realpathSync(tmpdir()), prefix));
  for (const path of new Set([process.env.TMPDIR, process.env.TMP, tmpdir()])) {
    if (!path || !isAbsolute(path)) continue;
    try {
      return mkdtempSync(join(realpathSync(path), prefix));
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM', 'EROFS'].includes(error.code)) throw error;
    }
  }
  return mkdtempSync(join(root, prefix));
}

export async function convert({ root, filePath, action, output, profile, signal }) {
  signal?.throwIfAborted();
  const base = canonicalRoot(root);
  const normalize = path => checked(base, typeof path === 'string' && isAbsolute(path) && root !== base ? relative(root, path) || '.' : path);
  const job = {
    root: base, filePath: normalize(filePath), action,
    output: output == null ? undefined : normalize(output),
    profile: profile == null ? undefined : normalize(profile),
  };
  const stage = createStage(base);
  try {
    const result = await run({ ...job, stage }, signal);
    signal?.throwIfAborted();
    return publish(base, stage, result);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
