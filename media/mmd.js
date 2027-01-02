import { t } from './shared/i18n.js';
import { buildMermaidConfig } from './shared/mermaid-theme.js';

const diagram = document.getElementById('wispkit-mmd-diagram');
const sourceEl = document.getElementById('wispkit-mmd-source');
const card = document.getElementById('wispkit-mmd-card');
const errorEl = document.getElementById('wispkit-mmd-error');
const sourceButton = document.getElementById('wispkit-mmd-source-toggle');
const refreshButton = document.getElementById('wispkit-mmd-refresh');
const source = (sourceEl?.textContent ?? '').trim();
let sourceMode = false;
let renderToken = 0;

function isDark() {
	const theme = document.documentElement?.dataset?.theme;
	if (theme === 'dark') return true;
	if (theme === 'light') return false;
	return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function setError(message) {
	if (!errorEl) return;
	errorEl.textContent = message || '';
	errorEl.hidden = !message;
}

function setSourceMode(next) {
	sourceMode = next;
	if (diagram) diagram.hidden = next;
	if (card) card.hidden = next;
	if (sourceEl) sourceEl.hidden = !next;
	if (sourceButton) {
		sourceButton.textContent = next ? t('图表') : t('源码');
		sourceButton.setAttribute('aria-pressed', next ? 'true' : 'false');
	}
}

async function render() {
	const token = ++renderToken;
	setError('');
	if (!diagram) return;
	diagram.innerHTML = '';
	if (!source) {
		setError(t('渲染失败'));
		return;
	}
	if (typeof window.mermaid === 'undefined' || typeof window.mermaid.render !== 'function') {
		setError(t('渲染失败') + '：Mermaid 库未加载');
		setSourceMode(true);
		return;
	}
	try {
		window.mermaid.initialize(buildMermaidConfig({ theme: 'vscode', dark: isDark() }));
		const result = await window.mermaid.render('wispkit-mmd-' + Date.now(), source);
		if (token !== renderToken) return;
		const svg = result && typeof result.svg === 'string' ? result.svg : '';
		if (!svg) throw new Error('empty svg');
		diagram.innerHTML = svg;
		setSourceMode(false);
	} catch (error) {
		if (token !== renderToken) return;
		setError(t('渲染失败') + '：' + String(error && error.message ? error.message : error));
		// Rendering failed: keep the source readable instead of leaving a blank page.
		setSourceMode(true);
	}
}

sourceButton?.addEventListener('click', () => setSourceMode(!sourceMode));
refreshButton?.addEventListener('click', () => {
	setSourceMode(false);
	void render();
});

// Mermaid colors depend on the effective light/dark theme. Re-render when the
// system preference changes while this page is in auto mode.
if (typeof window.matchMedia === 'function') {
	const query = window.matchMedia('(prefers-color-scheme: dark)');
	query.addEventListener?.('change', () => {
		if (document.documentElement?.dataset?.theme === 'auto' && !sourceMode) {
			void render();
		}
	});
}

void render();

Object.defineProperty(window, '__wispkitMmdSelftest', {
	value: {
		sourceMode: () => sourceMode,
		diagramCount: () => diagram?.querySelectorAll('svg').length ?? 0,
		error: () => errorEl?.hidden ? '' : errorEl?.textContent ?? '',
		render: () => render(),
	},
});
