import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const upstream = new URL('../../submodules/tree.md/', import.meta.url);
const output = new URL('../../out/integrations/treemd/', import.meta.url);
await mkdir(output, { recursive: true });

// Patch only the published page. A failed host connection must not silently
// open a demo; a single-document session cannot grant access to sibling assets.
let page = await readFile(new URL('treemd.html', upstream), 'utf8');
function adapt(pattern, replacement) {
	const next = page.replace(pattern, replacement);
	if (next === page) throw new Error(`TreeMD page changed: ${pattern}`);
	page = next;
}
adapt('if (!loaded && !ui.authExpired) loaded = loadDemo();',
	"if (!loaded) { document.body.textContent = 'TreeMD: 无法加载文件，请检查文件编码或重新打开。'; return; }");
adapt(/<div class="attach-actions">[\s\S]*?<\/div>/, '<div class="attach-tip">Wispkit · 仅编辑附件引用</div>');
adapt('${attachmentGalleryHtml(entry, attachField)}', '');
// Keep the embedded editor's dirty state and explicit Save command in sync with
// a same-origin IDE host. Upstream saveDocument reports errors in-page only.
adapt("toast('已保存到磁盘', 'success');", "$& return true;");
adapt('async function init() {', `${await readFile(new URL('bridge.js', import.meta.url), 'utf8')}\n$&`);
await writeFile(new URL('treemd.html', output), page);
await copyFile(new URL('LICENSE', upstream), new URL('LICENSE', output));
await build({
	entryPoints: [fileURLToPath(new URL('session.mjs', import.meta.url))],
	outfile: fileURLToPath(new URL('index.mjs', output)),
	platform: 'node', format: 'esm', target: 'node22', bundle: true,
});
