import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = fileURLToPath(new URL('.', import.meta.url));
const upstream = resolve(here, '../../submodules/drawcode');
const editor = join(upstream, 'editors/vscode');
const out = resolve(here, '../../out/integrations/drawcode');
await mkdir(out, { recursive: true });
await copyFile(join(upstream, 'LICENSE'), join(out, 'LICENSE'));
await build({
	entryPoints: ['index.mjs', 'worker.mjs'].map(name => join(here, name)),
	outdir: out, bundle: true, platform: 'node', format: 'esm', target: 'node22', outExtension: { '.js': '.mjs' },
});

// Reuse only renderHtml's static template. Never evaluate the extension entry or require vscode.
const source = await readFile(join(editor, 'src/editor.ts'), 'utf8');
const template = source.match(/return `(<!DOCTYPE html>[\s\S]*?<\/html>)`;/u)?.[1];
if (!template) throw Error('Drawcode renderHtml template changed');
const page = template
	.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '') // Set by handle() for HTTP instead.
	.replace(/ nonce="\$\{n\}"/g, '')
	.replace(/\$\{media\("([\w.]+)"\)\}/g, './$1')
	.replace('</head>', '<link rel="stylesheet" href="./theme.css"></head>')
	.replace('<script ', '<script src="./bridge.js"></script>\n<script ')
	.replace('用默认编辑器打开', '下载规范 JSON').replace('以默认编辑器打开', '导出 JSON');
if (page.includes('${') || !page.includes('./bridge.js') || !page.includes('./main.js')) {
	throw Error('Unsupported Drawcode webview resources');
}
await writeFile(join(out, 'index.html'), page);
for (const asset of ['bridge.js', 'theme.css']) await copyFile(join(here, asset), join(out, asset));
for (const asset of ['logic.js', 'cascade.js', 'groups.js', 'graph.js', 'style.css']) {
	await copyFile(join(editor, 'media', asset), join(out, asset));
}
const main = await readFile(join(editor, 'media/main.js'), 'utf8');
await writeFile(join(out, 'main.js'), main.replace('以默认编辑器打开', '重试')
	.replaceAll('请在保存对话框里选择位置', '请查看浏览器下载')
	.replace(/(fallback.addEventListener\([^{}]*\{\s*vscode.postMessage\(\{ type: )"openDefault"/, '$1"reload"'));

// Only PE/CLI needs the framework-dependent tool. Keep all intermediate files outside the submodule.
const sdk = spawnSync('dotnet', ['--list-sdks'], { encoding: 'utf8' });
if (sdk.stdout?.match(/^10\./m)) {
	const result = spawnSync('dotnet', ['publish', join(upstream, 'tools/drawcode-metadata/DrawcodeMetadata.csproj'),
		'-c', 'Release', '--no-self-contained', '-p:UseAppHost=false', '-p:DebugType=None',
		'--artifacts-path', resolve(out, '../../../ws/drawcode-build'), '-o', join(out, 'metadata')], { stdio: 'inherit' });
	if (result.status !== 0) throw result.error ?? Error('Drawcode metadata publish failed');
} else {
	console.warn('Drawcode: .NET 10 SDK not found; building without PE/CLI metadata support.');
}
