import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Run the exact delivery layout from outside the checkout; resolution into the
// root or submodule node_modules must not be required at runtime.
async function fixture(t) {
  const temp = mkdtempSync(join(tmpdir(), 'mdbook-test-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const root = join(temp, '示例 文档');
  mkdirSync(root);
  cpSync(new URL('../../out/integrations/mdbook/', import.meta.url), join(temp, 'runtime'), { recursive: true });
  const { convert } = await import(pathToFileURL(join(temp, 'runtime/index.mjs')).href);
  const run = (action, filePath, options) => convert({ root, action, filePath, ...options });
  const put = (file, content) => writeFileSync(join(root, file), content);
  return { root, put, run };
}

test('Word, Markdown, profiles, verification and offline HTML use real mdbook artifacts', async t => {
  const { root, put, run } = await fixture(t);
  put('案例.md', '# 绘图测试\n\nHello Wispkit\n\n```mermaid\nflowchart LR\nA-->B\n```\n\n[Docs](https://example.org)\n\n<script>unsafe()</script>');
  const { outputs: [docx] } = await run('md2docx', '案例.md');
  assert.equal(readFileSync(docx).subarray(0, 2).toString(), 'PK');
  const { outputs: [md] } = await run('docx2md', docx);
  assert.notEqual(md, join(root, '案例.md'));
  assert.match(readFileSync(md, 'utf8'), /Hello Wispkit/);
  const { outputs: [profile] } = await run('learn-profile', docx);
  assert.match(readFileSync(profile, 'utf8'), /template:/);
  await run('md2docx', '案例.md', { profile, output: 'other.docx' });
  assert.deepEqual((await run('verify', '案例.md')).outputs, []);
  const { outputs: [html] } = await run('md2html', '案例.md');
  assert.match(readFileSync(html, 'utf8'), /class="mermaid"/);
  assert.match(readFileSync(html, 'utf8'), /href="https:\/\/example.org"/);
  assert.doesNotMatch(readFileSync(html, 'utf8'), /<script>unsafe\(\)/);
  assert.ok(existsSync(join(root, 'assets/mermaid.min.js')));
  await assert.rejects(run('md2html', '案例.md', { output: html }), /already exists/);
  assert.equal(basename((await run('md2html', '案例.md')).outputs[0]), '案例 (2).html');
});

test('directory conversion preserves nesting; book export and import support manifests and automatic chapters', async t => {
  const { root, put, run } = await fixture(t);
  mkdirSync(join(root, '第一章'));
  put('第一章/a.md', '# Alpha\n\nHello world');
  put('首页.markdown', '# Beta\n\n```mermaid\nflowchart LR\nA-->B\n```');
  put('第二页.markdown', '# Gamma\n\n```mermaid\nflowchart LR\nC-->D\n```');
  assert.equal((await run('md2html', '.')).outputs.length, 3);
  const { outputs } = await run('md2docx', '.');
  assert.equal(outputs.length, 3);
  assert.ok(existsSync(join(root, 'converted-md2docx/第一章/a.docx')));
  assert.equal((await run('docx2md', 'converted-md2docx')).outputs.length, 3);
  const html = (await run('book-html', '.')).outputs[0];
  assert.match(readFileSync(html, 'utf8'), /Alpha/);
  assert.equal(existsSync(join(root, 'book.yaml')), false);
  const { outputs: [manifest, ...chapters] } = await run('book-import', 'converted-md2docx', { output: 'import' });
  assert.equal(chapters.length, 3);
  assert.deepEqual(await run('book-check', manifest), { outputs: [], warnings: [] });
  const book = await run('book-docx', 'import');
  assert.equal(readFileSync(book.outputs[0]).subarray(0, 2).toString(), 'PK');
});

test('real image asset round trip, existing outputs protected even on asset collisions', async t => {
  const { root, put, run } = await fixture(t);
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  put('dot.png', bytes);
  put('img.md', '# Image\n\n![dot](dot.png)');
  const { outputs: [doc] } = await run('md2docx', 'img.md');
  await run('docx2md', doc, { output: 'decoded.md' });
  assert.deepEqual(readFileSync(join(root, 'decoded.assets/img-1.png')), bytes);
  mkdirSync(join(root, 'new.assets'));
  put('new.assets/img-1.png', 'preserve');
  await assert.rejects(run('docx2md', doc, { output: 'new.md' }), /already exists/);
  assert.equal(readFileSync(join(root, 'new.assets/img-1.png'), 'utf8'), 'preserve');
  assert.equal(existsSync(join(root, 'new.md')), false);
});

test('reject out-of-root and linked references, unsafe profiles, cancellation and invalid actions', async t => {
  const { root, put, run } = await fixture(t);
  put('../other.png', 'outside');
  put('a.md', '# Hello\n\n![outside](../other.png)');
  put('profile.yaml', 'extends: ../offsite.yaml');
  put('book.yaml', 'parts:\n  - include: [../outside.md]');
  await assert.rejects(run('md2html', 'a.md'), /Outside mdbook/);
  await assert.rejects(run('md2docx', 'a.md'), /Outside mdbook/);
  await assert.rejects(run('md2docx', 'a.md', { profile: 'profile.yaml' }), /Outside mdbook/);
  await assert.rejects(run('book-check', '.'), /Invalid book reference/);
  await assert.rejects(run('md2docx', 'a.md', { output: '../other.docx' }), /Outside mdbook/);
  await assert.rejects(run('md2html', '../a.md'), /Outside mdbook/);
  await assert.rejects(run('invalid', 'a.md'), /Unknown mdbook/);
  symlinkSync(join(root, '..'), join(root, 'link'), 'junction');
  put('a.md', '![outside](link/other.png)');
  await assert.rejects(run('md2html', 'a.md'), /link or device/);
  await assert.rejects(run('md2html', 'a.md', { output: 'link/file.html' }), /link or device/);
  const controller = new AbortController();
  const job = run('md2docx', 'a.md', { signal: controller.signal });
  controller.abort();
  await assert.rejects(job, { name: 'AbortError' });
  assert.deepEqual(readdirSync(root).sort(), ['a.md', 'book.yaml', 'link', 'profile.yaml']);
});

test('embedded Android falls back to a hidden workspace stage only when cache is unavailable', async t => {
  const { root, put, run } = await fixture(t);
  put('chapter.md', '# Android\n\nDocument content');
  const cache = join(root, '..', 'cache');
  mkdirSync(cache);
  const missing = join(root, '..', 'no-tmp');
  const stages = dir => readdirSync(dir).filter(name => name.startsWith('.wispkit-mdbook-'));
  async function androidJob(expected, action, file) {
    const platform = Object.getOwnPropertyDescriptor(process, 'platform');
    const env = process.env;
    let job;
    try {
      Object.defineProperty(process, 'platform', { value: 'android' });
      process.env = { ...env, TMPDIR: expected === cache ? cache : missing, TMP: missing, TEMP: missing };
      job = run(action, file);
    } finally {
      process.env = env;
      Object.defineProperty(process, 'platform', platform);
    }
    assert.equal(stages(expected).length, 1);
    try {
      return await job;
    } finally {
      assert.deepEqual(stages(expected), []);
    }
  }
  await androidJob(cache, 'verify', 'chapter.md');
  const { outputs } = await androidJob(root, 'md2docx', '.');
  assert.equal(outputs.length, 1);
  assert.equal(readFileSync(outputs[0]).subarray(0, 2).toString(), 'PK');
  await assert.rejects(androidJob(root, 'md2docx', 'missing.md'), /ENOENT/);
});
