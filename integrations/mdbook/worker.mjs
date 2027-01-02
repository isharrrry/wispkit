import * as engine from '@the50w/mdbook';
import { parentPort, workerData } from 'node:worker_threads';
import { basename, dirname, extname, isAbsolute, join, parse, relative } from 'node:path';
import { checked } from './paths.mjs';
import { existsSync, readdirSync, statSync, virtualManifest, writeFileSync } from './ports.mjs';

const { root, stage, filePath, output, action } = workerData;
const folder = statSync(filePath).isDirectory();
const dir = folder ? filePath : dirname(filePath);
const stem = folder ? basename(filePath) || 'book' : parse(filePath).name;
const markdown = /\.(?:md|markdown)$/i;
const word = /\.docx?$/i;
const manifestFile = /\.ya?ml$/i;
const warnings = [];
const outputs = [];

function expect(path, pattern) {
  if (!pattern.test(path)) throw new Error(`Unsupported ${action} path: ${path}`);
}

function profileForConversion() {
  const path = workerData.profile;
  if (path) expect(path, manifestFile);
  const profile = engine.loadProfile(path).raw;
  if (profile.template) expect(checked(root, profile.template), /\.docx$/i);
  // Browser rendering runs executables from the profile. In the integrated
  // engine use native SVGs and the upstream fenced-code fallback instead.
  profile.render = { mermaid: { enabled: false }, svg: { convert: false } };
  const pattern = profile.fromWord?.image?.namePattern;
  if (pattern && (!/^[\p{L}\p{N}_.{}-]+$/u.test(pattern) || !pattern.includes('{n}') || !pattern.endsWith('.{ext}'))) {
    throw new Error('Invalid image namePattern');
  }
  return profile;
}

function choose(defaultPath, directory = false) {
  if (output) return output;
  const ext = directory ? '' : extname(defaultPath);
  let target = defaultPath;
  for (let i = 2; existsSync(checked(root, target)); i++) {
    target = `${defaultPath.slice(0, defaultPath.length - ext.length)} (${i})${ext}`;
  }
  return target;
}

function* collect(dir, pattern) {
  for (const name of readdirSync(dir).sort()) {
    const file = join(dir, name);
    if (file === output) continue;
    if (statSync(file).isDirectory()) yield* collect(file, pattern);
    else if (pattern.test(name)) yield file;
  }
}

function bookManifest() {
  let path = filePath;
  if (folder) {
    path = ['book.yaml', 'book.yml'].map(name => join(dir, name)).find(existsSync);
    if (!path) {
      path = join(dir, 'book.yaml');
      virtualManifest(path);
    }
  }
  expect(path, manifestFile);
  const { parts } = engine.loadManifest(path);
  for (const { include } of parts) {
    for (const entry of Array.isArray(include) ? include : [include]) {
      if (typeof entry !== 'string' || !entry || isAbsolute(entry) || entry.split(/[\\/]/).includes('..')) throw new Error(`Invalid book reference: ${entry}`);
      const ref = checked(root, join(dir, entry));
      if (!/[*?]/.test(entry) && !existsSync(ref)) throw new Error(`Missing chapter: ${entry}`);
    }
  }
  const book = engine.buildBookModel(path);
  if (!book.sections.length) throw new Error('No Markdown chapters found');
  if (book.placeholderCount) warnings.push(`Placeholder chapters: ${book.placeholderCount}`);
  return path;
}

function report(result) {
  warnings.push(...(result.warnings ?? []));
  for (const block of result.ir?.children ?? []) {
    if (block.lang === 'mermaid') {
      warnings.push('Mermaid retained as source code in Word.');
      break;
    }
  }
}

async function singleOrBatch() {
  const pattern = action === 'docx2md' ? word : markdown;
  const ext = { md2docx: '.docx', docx2md: '.md', md2html: '.html' }[action];
  const target = folder ? choose(join(dir, `converted-${action}`), true) : choose(join(dir, stem + ext));
  const destination = folder ? target : dirname(target);
  const profile = action === 'md2html' ? undefined : profileForConversion();
  const sources = folder ? collect(dir, pattern) : [filePath];
  for (const input of sources) {
    expect(input, pattern);
    const rel = folder ? join(relative(dir, dirname(input)), parse(input).name + ext) : basename(target);
    if (extname(rel).toLowerCase() !== ext) throw new Error(`Expected ${ext} output`);
    const staged = checked(stage, rel);
    if (existsSync(staged)) throw new Error(`Duplicate batch output: ${rel}`);
    const params = { input, output: staged, profile };
    if (action === 'md2html') engine.mdToHtml(params);
    else if (action === 'docx2md') report(await engine.docx2md({ ...params, assetDir: `${parse(rel).name}.assets` }));
    else report(await engine.md2docx(params));
    outputs.push(join(destination, rel));
  }
  if (!outputs.length) throw new Error(`No matching ${action} files`);
  return destination;
}

async function convert() {
  switch (action) {
    case 'md2docx': case 'docx2md': case 'md2html':
      return singleOrBatch();
    case 'book-check': case 'book-html': case 'book-docx': {
      const manifestPath = bookManifest();
      if (action === 'book-check') return;
      const ext = action === 'book-html' ? '.html' : '.docx';
      const target = choose(join(dir, stem + ext));
      if (extname(target).toLowerCase() !== ext) throw new Error(`Expected ${ext} output`);
      const params = { manifestPath, output: checked(stage, basename(target)) };
      if (action === 'book-html') engine.bookToHtml(params);
      else report(await engine.bookToDocx({ ...params, profile: profileForConversion() }));
      outputs.push(target);
      return dirname(target);
    }
    case 'book-import': {
      if (!folder) expect(filePath, /\.docx$/i);
      const target = choose(join(dir, `${stem}-book`), true);
      const { chapters } = await engine.wordToBook({ input: filePath, outDir: stage, title: stem, profile: profileForConversion() });
      outputs.push(join(target, 'book.yaml'));
      for (const chapter of chapters) {
        outputs.push(join(target, relative(stage, chapter.file)));
        report(chapter);
      }
      return target;
    }
    case 'learn-profile': {
      expect(filePath, /\.docx$/i);
      const target = choose(join(dir, `${stem}.profile.yaml`));
      expect(target, manifestFile);
      const { yaml } = await engine.learnProfile({ docxPath: filePath });
      writeFileSync(join(stage, basename(target)), yaml, 'utf8');
      outputs.push(target);
      return dirname(target);
    }
    case 'verify': {
      expect(filePath, markdown);
      const result = await engine.verifyRoundTrip({ input: filePath, profile: profileForConversion() });
      report(result);
      if (!result.same) warnings.push(result.diff);
      return;
    }
    default: throw new Error(`Unknown mdbook action: ${action}`);
  }
}

const destination = await convert();
parentPort.postMessage({ destination, outputs, warnings: [...new Set(warnings)] });
