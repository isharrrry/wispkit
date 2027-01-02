import { build } from 'esbuild';
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const upstream = join(here, '../../submodules/mdbook/40-build');
const out = join(here, '../../out/integrations/mdbook');
const src = join(upstream, 'src');
const local = file => join(here, file);

// The adapters are only applied to mdbook's own modules, never to Node or the host.
// Fail on upstream drift instead of silently falling back to ambient package resolution.
const policies = {
  'adapters/outbound/profile/load.js': [
    ["'../../../../profiles/default.yaml'", "'default.yaml'"],
  ],
  'adapters/outbound/html/render.js': [
    ["const entry = require.resolve('mermaid');", ''],
    ["join(dirname(entry), 'mermaid.min.js')", "fileURLToPath(new URL('./mermaid.min.js', import.meta.url))"],
    ["import { createRequire } from 'node:module';", "import { fileURLToPath } from 'node:url';"],
    ['const require = createRequire(import.meta.url);', ''],
    ['const renderer = new Renderer();', `const renderer = new Renderer();
      renderer.html = ({ text }) => escapeHtml(text);
      renderer.link = function (token) {
        const href = token.href.replace(/[\\x00-\\x20]+/g, '');
        return /^[^/?#]*:/.test(href) && !/^(https?|mailto):/i.test(href)
          ? this.parser.parseInline(token.tokens) : Renderer.prototype.link.call(this, token);
      };`],
    ["copyFileSync(bundle, join(outDir, 'assets', 'mermaid.min.js'));", "if (!existsSync(join(outDir, 'assets', 'mermaid.min.js'))) copyFileSync(bundle, join(outDir, 'assets', 'mermaid.min.js'));"],
    ['const hasMermaid = copyMermaid(outDir);', "const hasMermaid = book.sections.some(s => s.html.includes('class=\"mermaid\"')) && copyMermaid(outDir);"],
    ["securityLevel:\\'loose\\'", "securityLevel:\\'strict\\'"],
  ],
  'application/pipeline.js': [
    ['mdText: src, profile: raw', 'input, mdText: src, profile: raw'],
  ],
  'adapters/outbound/docx/inline.js': [
    ['return existsSync(p) ? { path: p } : null;', `if (existsSync(p)) {
        if (!isImage(p)) throw new Error('Unsupported mdbook image: ' + p);
        return { path: p };
      }
      return null;`],
    ['import { existsSync, readFileSync }', 'import { existsSync, isImage, readFileSync }'],
  ],
};
await mkdir(out, { recursive: true });
await build({
  entryPoints: [local('index.mjs'), local('worker.mjs')], outdir: out,
  outExtension: { '.js': '.mjs' }, platform: 'node', target: 'node18', format: 'esm', bundle: true,
  banner: { js: "import { createRequire as __mdRequire } from 'node:module'; const require = __mdRequire(import.meta.url);" },
  plugins: [{ name: 'mdbook-ports', setup(builder) {
    builder.onResolve({ filter: /^@the50w\/mdbook$/ }, () => ({ path: join(src, 'index.js') }));
    builder.onResolve({ filter: /^node:(fs|os|child_process)$/ }, ({ importer }) => {
      if (importer.startsWith(src + sep)) return { path: local('ports.mjs') };
    });
    builder.onLoad({ filter: /\.js$/ }, async ({ path }) => {
      const edits = policies[relative(src, path).split(sep).join('/')];
      if (!edits) return;
      let contents = await readFile(path, 'utf8');
      for (const [before, after] of edits) {
        if (!contents.includes(before)) throw new Error(`mdbook adapter drift: ${path}: ${before}`);
        contents = contents.replace(before, after);
      }
      return { contents, loader: 'js' };
    });
  } }],
});
for (const [from, to] of [
  ['profiles/default.yaml', 'default.yaml'], ['LICENSE', 'LICENSE'],
  ['../THIRD-PARTY-NOTICES.md', 'THIRD-PARTY-NOTICES.md'],
  ['node_modules/mermaid/LICENSE', 'mermaid.LICENSE'],
  ['node_modules/mermaid/dist/mermaid.min.js', 'mermaid.min.js'],
]) await copyFile(join(upstream, from), join(out, to));
