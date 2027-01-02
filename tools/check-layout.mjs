// Final repository layout guard: one source home, out/ for build output, dist/ for releases.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];
const fail = message => problems.push(message);

for (const old of ['.selftest', 'dsh-plugin', 'media/dist', 'out/test', 'tools/selftest', 'src/adapters/inbound/dsh/host/pure.js', 'src/adapters/inbound/dsh/client.js']) {
	if (existsSync(join(root, old))) fail(`旧位置或生成物仍在仓库源码树：${old}`);
}

for (const required of ['archive/selftest/extension.js', 'archive/selftest/package.json']) {
	if (!existsSync(join(root, required))) fail(`缺少归档的历史自检扩展：${required}`);
}

// No stale pre-final-layout paths in user-facing docs, READMEs or config.
const stalePattern = /(?<!out\/)(?<!packages\/)(?<!archive\/)dsh-plugin\/|media\/dist|\.verify(?:-v2)?\/|assets\/dist\/|mediaRoot = path\.join\(__dirname, '\.\.', 'media'\)|(?<![\w-])\.selftest\//;
const docCandidates = [
	'README.md', 'README.zh-CN.md', 'README.es.md', 'CONTRIBUTING.md', 'SECURITY.md', 'tsconfig.tests.json', '.vscodeignore',
	'packages/wispkit-dsh/README.md',
	'packages/wispkit-cli/package.json',
	'packages/wispkit-cli/README.md',
	'packages/wispkit-cli/scripts/build.mjs', 'demo/README.md',
	...walk(join(root, 'docs')).map(file => relative(root, file).replaceAll('\\', '/')),
];
for (const rel of docCandidates) {
	const file = join(root, rel);
	if (!existsSync(file)) continue;
	const lines = readFileSync(file, 'utf8').split(/\r?\n/);
	lines.forEach((line, index) => {
		// The .vscodeignore exclusion list may name archived/legacy locations on purpose.
		if (rel === '.vscodeignore' && /^\s*#/.test(line)) return;
		if (stalePattern.test(line)) fail(`旧路径残留：${rel}:${index + 1}: ${line.trim().slice(0, 120)}`);
	});
}

for (const name of readdirSync(root)) {
	if (name.endsWith('.vsix')) fail(`发布物不应落在仓库根：${name}（应输出到 dist/）`);
}

for (const required of [
	'src/adapters/inbound/dsh/index.js',
	'src/adapters/inbound/dsh/host/main.ts',
	'src/adapters/inbound/dsh/client/index.js',
	'packages/wispkit-dsh/package.json',
	'packages/wispkit-dsh/cordis.patch.yml',
	'packages/wispkit-dsh/scripts/build.mjs',
	'packages/wispkit-dsh/README.md',
	'packages/wispkit-cli/package.json',
	'packages/wispkit-cli/README.md',
	'packages/wispkit-cli/scripts/build.mjs',
	'tests/dsh/selftest.mjs',
	'tests/dsh/fixtures/demo.md',
	'tests/dsh/fixtures/demo.mmd',
	'tools/acceptance/run-gates.mjs',
	'tools/acceptance/vscode-gui.mjs',
	'tools/acceptance/standalone-visible.mjs',
	'tools/acceptance/dsh-visible.mjs',
	'tools/acceptance/uia-windows.ps1',
]) {
	if (!existsSync(join(root, required))) fail(`缺少最终布局文件：${required}`);
}

function walk(dir) {
	const files = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const full = join(dir, entry.name);
		if (entry.isDirectory()) files.push(...walk(full));
		else files.push(full);
	}
	return files;
}

for (const file of walk(join(root, 'packages', 'wispkit-dsh'))) {
	const rel = relative(root, file).replaceAll('\\', '/');
	if (/(^|\/)(client\.js|pure\.js|graph3d\.js|graph3d\.css|\.verify[^/]*)(\/|$)/.test(rel)) {
		fail(`发布壳不应混入生成物/证据：${rel}`);
	}
}

const media = join(root, 'media');
for (const file of walk(media)) {
	if (file.endsWith('.map')) fail(`media/ 是手写源码目录，不应出现构建产物：${relative(root, file)}`);
}

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
if (pkg.main !== './out/extension.cjs') fail('package.json#main 必须指向 out/extension.cjs');
if (pkg.icon !== 'out/web/icon.png') fail('package.json#icon 必须指向 out/web/icon.png');
if (pkg.bin?.wispkit !== './out/wispkit.cjs') fail('package.json#bin.wispkit 必须指向 out/wispkit.cjs');
if (pkg.contributes?.viewsContainers?.activitybar?.[0]?.icon !== 'out/web/wispkit-activity.svg') {
	fail('视图容器图标必须指向 out/web/wispkit-activity.svg');
}

const gitignore = readFileSync(join(root, '.gitignore'), 'utf8');
for (const pattern of ['out/', '/dist/', '/tests/artifacts/']) {
	if (!gitignore.split(/\r?\n/).includes(pattern)) fail(`.gitignore 缺少忽略项：${pattern}`);
}

const tracked = spawnSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' });
if (tracked.status === 0) {
	const forbiddenTracked = tracked.stdout.split(/\r?\n/).filter(path =>
		/^(out|dist)\//.test(path) || /^tests\/artifacts\//.test(path) || /^archive\/vsix\//.test(path) || /^media\/dist\//.test(path) || /^dsh-plugin\//.test(path) || path.endsWith('.vsix'));
	for (const path of forbiddenTracked) fail(`生成物/发布物被 git 跟踪：${path}`);
} else {
	console.log('check-layout: 无法执行 git ls-files，跳过已跟踪产物检查');
}

const webDir = join(root, 'out', 'web');
if (!existsSync(webDir) || !statSync(webDir).isDirectory()) {
	fail('缺少 out/web：请先运行 npm run compile');
} else {
	for (const name of [
		'extension.cjs', 'wispkit.cjs',
	]) {
		if (!existsSync(join(root, 'out', name))) fail(`缺少构建产物：out/${name}`);
	}
	for (const name of ['markdown', 'mermaid', 'html', 'image', 'video', 'xaml', 'readonly', 'binary', 'graph3d', 'compare', 'subtree', 'standalone']) {
		if (!existsSync(join(webDir, `${name}.js`))) fail(`缺少浏览器 bundle：out/web/${name}.js`);
	}
	for (const name of ['markdown.css', 'mermaid.css', 'image.css', 'video.css', 'xaml.css', 'readonly.css', 'binary.css', 'graph3d.css', 'compare.css', 'subtree.css', 'icon.png', 'wispkit-activity.svg', 'mermaid-lib.js']) {
		if (!existsSync(join(webDir, name))) fail(`缺少浏览器静态产物：out/web/${name}`);
	}
}

const staged = join(root, 'out', 'dsh-plugin');
if (!existsSync(staged)) {
	fail('缺少 out/dsh-plugin：请先运行 npm run compile 或 npm run build:dsh');
} else {
	for (const name of [
		'package.json', 'cordis.patch.yml', 'README.md', 'index.js', 'client.js', 'host/pure.js', 'host/core.js',
		'media/graph3d.js', 'media/graph3d.css', 'media/markdown.js', 'media/markdown.css', 'media/mermaid-lib.js',
		'media/mermaid.js', 'media/image.js', 'media/video.js', 'media/html.js', 'media/xaml.js', 'media/readonly.js',
		'media/binary.js', 'media/subtree.js', 'media/compare.js',
		'demo/demo.md', 'demo/demo.mmd',
	]) {
		if (!existsSync(join(staged, name))) fail(`DSH 发布包缺少：${name}`);
	}
}

const cliStaged = join(root, 'out', 'wispkit-cli');
if (!existsSync(cliStaged)) {
	fail('缺少 out/wispkit-cli：请先运行 npm run compile 或 npm run build:cli');
} else {
	for (const name of ['package.json', 'README.md', 'wispkit.cjs', 'web/graph3d.js', 'web/mermaid-lib.js', 'web/markdown.css']) {
		if (!existsSync(join(cliStaged, name))) fail(`CLI 发布包缺少：${name}`);
	}
}

if (problems.length > 0) {
	console.error(`check-layout: 发现 ${problems.length} 个问题`);
	for (const problem of problems) console.error(` - ${problem}`);
	process.exit(1);
}
console.log('check-layout: OK（源码 / out / dist 分层与 DSH / CLI 发布壳无回潮）');
