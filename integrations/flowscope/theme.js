// Bundled into the Vue workbench, not the Node session or the host shell.
import { ref } from 'vue';

const system = window.matchMedia('(prefers-color-scheme: dark)');
const initial = new URLSearchParams(location.search).get('theme');
const valid = mode => mode === 'dark' || mode === 'light';
let managed = valid(initial);
export const light = ref(false);

function apply(mode) {
	document.documentElement.dataset.theme = mode;
	document.querySelector('meta[name="theme-color"]').content = mode === 'light' ? '#ffffff' : '#0b141c';
	light.value = mode === 'light';
}

const preferred = () => system.matches ? 'dark' : 'light';
apply(managed ? initial : preferred());
system.addEventListener('change', () => { if (!managed) apply(preferred()); });
window.addEventListener('message', ({ source, origin, data }) => {
	if (source !== window.parent || window.parent === window) return;
	if (origin !== location.origin && !/^vscode-webview:\/\/[a-z0-9-]+$/i.test(origin)) return;
	if (data?.type !== 'wispkit.theme' || !valid(data.mode)) return;
	managed = true;
	apply(data.mode);
});
