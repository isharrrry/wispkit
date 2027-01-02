import esbuild from 'esbuild';
import * as fs from 'node:fs';
import * as path from 'node:path';

// 所有浏览器运行时的产物统一落在 out/web；media/ 只保留手写源码（JS 入口、CSS、图标）。
const targets = [
	{ entry: 'media/markdown.js', out: 'out/web/markdown.js' },
	{ entry: 'media/html.js', out: 'out/web/html.js' },
	{ entry: 'media/image.js', out: 'out/web/image.js' },
	{ entry: 'media/video.js', out: 'out/web/video.js' },
	{ entry: 'media/xaml.js', out: 'out/web/xaml.js' },
	{ entry: 'media/readonly.js', out: 'out/web/readonly.js' },
	{ entry: 'media/mermaid.js', out: 'out/web/mermaid.js' },
	{ entry: 'media/binary.js', out: 'out/web/binary.js' },
	{ entry: 'media/compare.js', out: 'out/web/compare.js' },
	{ entry: 'media/subtree.js', out: 'out/web/subtree.js' },
	{ entry: 'media/standalone.js', out: 'out/web/standalone.js' },
	{ entry: 'media/android-shell.js', out: 'out/web/android-shell.js' },
	{ entry: 'media/shared/resource-manager.js', out: 'out/web/resource-manager.js' },
	{ entry: 'media/mmd.js', out: 'out/web/mmd.js' },
	// three.js 体积较大，这个 bundle 单独压缩；其余 webview 保持未压缩便于排查。
	{ entry: 'media/graph3d.js', out: 'out/web/graph3d.js', minify: true },
];

await Promise.all(targets.map(target => esbuild.build({
	entryPoints: [target.entry],
	bundle: true,
	format: 'iife',
	platform: 'browser',
	target: 'es2020',
	outfile: target.out,
	sourcemap: false,
	minify: target.minify === true,
	logLevel: 'warning',
})));

console.log(`esbuild: built ${targets.length} webview bundles`);

// VS Code 扩展宿主：与 tsc 编译的是同一份 ESM 源码，这里额外打成 CJS 单文件产物。
// `vscode` 由扩展宿主在运行时注入，必须外置；其余代码（含 application/adapters）全部内联，
// 产物自包含，不依赖 out/ 下的 ESM 分片或 node_modules。
const extension = { entry: 'src/adapters/inbound/vscode/entry.ts', out: 'out/extension.cjs' };
await esbuild.build({
	entryPoints: [extension.entry],
	bundle: true,
	format: 'cjs',
	platform: 'node',
	target: 'node18',
	outfile: extension.out,
	external: ['vscode'],
	sourcemap: false,
	logLevel: 'warning',
});

console.log(`esbuild: built ${extension.out} (cjs, node18, external: vscode)`);

// 独立本地 Web / CLI 工具：与 tsc 编译的是同一份 ESM 源码，打包成自包含 CJS 单文件。
// markdown-it / diff 等运行时依赖全部内联，产物不依赖 out/ ESM 分片与 node_modules。
const cli = { entry: 'src/main.ts', out: 'out/wispkit.cjs' };
await esbuild.build({
	entryPoints: [cli.entry],
	bundle: true,
	format: 'cjs',
	platform: 'node',
	target: 'node18',
	outfile: cli.out,
	banner: { js: '#!/usr/bin/env node' },
	sourcemap: false,
	logLevel: 'warning',
});
console.log(`esbuild: built ${cli.out} (cjs, node18, self-contained)`);

// 静态资源只复制非 JS 文件；JS 一律经上面的 bundle 进入 out/web，源码不随包分发。
function copyStatic(sourceDir, targetDir) {
	for (const entry of fs.readdirSync(sourceDir, { withFileTypes: true })) {
		const source = path.join(sourceDir, entry.name);
		const target = path.join(targetDir, entry.name);
		if (entry.isDirectory()) {
			copyStatic(source, target);
		} else if (!entry.name.endsWith('.js')) {
			fs.mkdirSync(path.dirname(target), { recursive: true });
			fs.copyFileSync(source, target);
		}
	}
}
fs.mkdirSync('out/web', { recursive: true });
copyStatic('media', 'out/web');
console.log('esbuild: copied media static assets -> out/web');

// mermaid 浏览器 bundle：复制到 out/web 供 mermaid 视图客户端渲染（不经 Node 端 DOM）。
const mermaidSrc = 'node_modules/mermaid/dist/mermaid.min.js';
const mermaidOut = 'out/web/mermaid-lib.js';
try {
	fs.copyFileSync(mermaidSrc, mermaidOut);
	console.log(`esbuild: copied ${mermaidSrc} -> ${mermaidOut}`);
} catch {
	console.log(`esbuild: mermaid 库未复制（${mermaidSrc} 不存在），mermaid 视图降级为源码`);
}
