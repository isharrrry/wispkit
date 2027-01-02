import { copyFile, mkdir, readFile, readdir, unlink } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { paletteRefs, themedHeatmap, themedRenderer, themedStyles } from './palette.mjs';

const upstream = fileURLToPath(new URL('../../submodules/flow-scope/', import.meta.url));
const out = fileURLToPath(new URL(process.argv.includes('--portable-test')
	? '../../out/flowscope-portable-test/'
	: '../../out/integrations/flowscope/', import.meta.url));
const portable = process.argv.includes('--portable-test') || process.env.WISPKIT_FLOWSCOPE_PORTABLE === '1';
const fromFlow = createRequire(join(upstream, 'package.json'));
const vite = await import(pathToFileURL(join(dirname(fromFlow.resolve('vite/package.json')), 'dist/node/index.js')));
const vue = fromFlow('@vitejs/plugin-vue');

// Adapt the pinned SFC sources in memory. A changed upstream layout should fail
// the build rather than silently shipping controls for unsupported operations.
function replace(source, pattern, replacement = '') {
	const next = source.replace(pattern, replacement);
	if (next === source) throw new Error(`FlowScope embed contract changed: ${pattern}`);
	return next;
}

const embed = {
	name: 'wispkit-single-dataset',
	enforce: 'pre',
	resolveId(id) {
		if (id === 'virtual:wispkit-theme') return '\0virtual:wispkit-theme';
	},
	load(id) {
		if (id === '\0virtual:wispkit-theme') return readFile(new URL('./theme.js', import.meta.url), 'utf8');
	},
	transformIndexHtml(html) {
		return html.replace(/<link rel="manifest"[^>]*>/, '');
	},
	transform(source, id) {
		if (id.endsWith('/web/main.ts')) {
			return `import 'virtual:wispkit-theme';\n${source}\nwindow.addEventListener('pagehide', e => { if (!e.persisted) navigator.sendBeacon('./_release'); });`;
		}
		if (id.endsWith('/web/styles.css')) return themedStyles(source);
		if (id.endsWith('/plot/render.ts')) return themedRenderer(source);
		if (id.endsWith('/plot/geometry.ts')) return themedHeatmap(source);
		if (id.endsWith('/components/PlotPanel.vue')) {
			const code = replace(paletteRefs(source), '<script setup lang="ts">',
				`<script setup lang="ts">\nimport { light } from 'virtual:wispkit-theme';`);
			return replace(code, 'function redrawAll(): void {', `watch(light, () => {
  hover.value = null;
  redrawAll();
}, { flush: 'post' });
function redrawAll(): void {`);
		}
		if (id.endsWith('/restClient.ts')) return replace(source, /(["`])\/api\//g, '$1./api/');
		if (id.endsWith('/App.vue')) {
			let code = replace(source, /\{ id: "(?:scripts|extensions)", label: "[^"]+" \},/g);
			code = replace(code, 'const service = ref<ServiceState>', 'const portable = ref(false);\nconst service = ref<ServiceState>');
			code = replace(code, 'await getHealth(AbortSignal.timeout(3500));',
				'portable.value = Boolean((await getHealth(AbortSignal.timeout(3500))).portable);');
			code = replace(code, '{{ SERVICE_LABELS[service] }}',
				`{{ portable && service === 'online' ? '兼容模式 · CSV / TSV' : SERVICE_LABELS[service] }}`);
			code = replace(code, /<ScriptsPanel\b[^]*?<ExtensionsPanel[^>]*\/>/);
			code = replace(code, /<ConfirmDialog\b[^]*?<LocalFileDialog\b[^]*?\/>/);
			code = replace(code, /<input\s+ref="fileInput"[^]*?<EmptyState\b[^]*?\/>/,
				`<main v-if="!activeDataset" class="panel empty-inline" role="status">
					{{ datasetError || '正在加载数据…' }}
					<button v-if="datasetError" class="small-button" @click="loadDatasets">重试</button>
				</main>`);
			return replace(code, /import (?:EmptyState|ConfirmDialog|ExtensionsPanel|LocalFileDialog|ScriptsPanel) from [^;]+;/g);
		}
		if (id.endsWith('/DatasetSidebar.vue')) {
			const code = replace(source, /<div\s+class="sidebar-import"[^]*?(?=<ul class="dataset-list")/);
			return replace(code, /<button\s+type="button"\s+class="icon-button dataset-delete"[^]*?<\/button>/);
		}
	},
};

await vite.build({
	configFile: false,
	root: join(upstream, 'src/adapters/inbound/web'),
	base: './',
	plugins: [embed, vue()],
	build: { outDir: join(out, 'web'), emptyOutDir: true },
});

// Resolve the native binding once on the build platform. Keep the adjacent
// shared library and the lazy mf4-rs WASM next to the bundle, not in node_modules.
const licenses = {
	FlowScope: join(upstream, 'LICENSE'),
	Vue: join(upstream, 'node_modules/vue/LICENSE'),
};
let platform = 'portable';
if (portable) {
	// A previous desktop build must not ship its native files in a portable package.
	for (const name of await readdir(out)) {
		if (/^(?:duckdb\.node|(?:lib)?duckdb\.(?:dll|dylib|so(?:\.\d+)*)|mf4_rs_bg\.wasm|read_mat_v5\.py)$/.test(name)) {
			await unlink(join(out, name));
		}
	}
} else {
	const bindings = createRequire(fromFlow.resolve('@duckdb/node-api')).resolve('@duckdb/node-bindings');
	const nativeRequire = createRequire(bindings);
	const musl = process.platform === 'linux' && nativeRequire('detect-libc').familySync() === 'musl';
	platform = `${process.platform}-${process.arch}${musl ? '-musl' : ''}`;
	const nativeDir = dirname(nativeRequire.resolve(`@duckdb/node-bindings-${platform}/duckdb.node`));
	for (const name of await readdir(nativeDir)) {
		if (/\.(node|dll|dylib|so(?:\.\d+)*)$/.test(name)) await copyFile(join(nativeDir, name), join(out, name));
	}
	const mf4 = join(dirname(fromFlow.resolve('mf4-rs')), '../../pkg-node');
	await copyFile(join(mf4, 'mf4_rs_bg.wasm'), join(out, 'mf4_rs_bg.wasm'));
	await copyFile(join(upstream, 'src/adapters/outbound/data/mat/read_mat_v5.py'), join(out, 'read_mat_v5.py'));
	Object.assign(licenses, {
		DuckDB: join(nativeDir, 'LICENSE'),
		'duckdb-node': join(dirname(bindings), 'LICENSE'),
		'mf4-rs': join(mf4, 'LICENSE'),
		h5wasm: join(upstream, 'node_modules/h5wasm/LICENSE.txt'),
	});
}
await mkdir(join(out, 'licenses'), { recursive: true });
for (const [name, license] of Object.entries(licenses)) await copyFile(license, join(out, 'licenses', `${name}.txt`));

await build({
	entryPoints: [fileURLToPath(new URL('./session.mjs', import.meta.url))],
	outfile: join(out, 'index.mjs'),
	platform: 'node', target: 'node22', format: 'esm', bundle: true,
	define: { WISPKIT_PORTABLE_BUILD: JSON.stringify(portable) },
	banner: { js: `import {createRequire} from 'node:module';
const require = createRequire(import.meta.url), __dirname = import.meta.dirname;` },
	plugins: [{
		name: 'native-duckdb',
		setup(builder) {
			builder.onResolve({ filter: /^@duckdb\/node-bindings$/ }, () => ({ path: './duckdb.node', external: true }));
		},
	}],
});
console.log(`FlowScope: ${platform} → ${out}`);
