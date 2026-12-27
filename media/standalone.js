/**
 * Wispkit 独立 Web shell 前端：能力切换、文件树、最近打开、主题。
 * 纯浏览器脚本（不经 esbuild），通过 `/assets/standalone.js` 提供。
 * 与后端交互走同源 fetch（cookie 自动带 token），不使用 acquireVsCodeApi。
 */
(function () {
	'use strict';

	const root = document.body.dataset.root || '';
	const iframe = document.getElementById('view');
	const tree = document.getElementById('tree');
	const banner = document.getElementById('banner');
	const capsRoot = document.getElementById('sidebar-capabilities');
	const recentRoot = document.getElementById('sidebar-recent');

	const VIEW_KINDS = [
		['markdown', 'Markdown'],
		['mermaid', 'Mermaid'],
		['image', '图片'],
		['video', '视频'],
		['html', 'HTML'],
		['xaml', 'XAML'],
		['readonly', '只读文本'],
		['binary', '.lnk / .exe'],
		['graph3d', '3D 图'],
		['subtree', '子树'],
		['compare', '对比'],
		['storage', '存储器'],
	];

	function showBanner(message, kind) {
		banner.textContent = message || '';
		banner.className = 'banner' + (message ? ' visible' : '');
		if (kind === 'error') {
			banner.style.background = 'var(--vscode-inputValidation-errorBackground)';
			banner.style.color = 'var(--vscode-errorForeground)';
		}
	}

	function navigate(filePath, view) {
		const query = '/view?path=' + encodeURIComponent(filePath) + (view ? '&view=' + encodeURIComponent(view) : '');
		iframe.src = query;
		remember(filePath);
	}

	function remember(filePath) {
		try {
			const list = JSON.parse(localStorage.getItem('wispkit.recent') || '[]');
			const next = [filePath].concat(list.filter(item => item !== filePath)).slice(0, 12);
			localStorage.setItem('wispkit.recent', JSON.stringify(next));
			renderRecent();
		} catch {
			/* localStorage 不可用时忽略 */
		}
	}

	function renderCapabilities() {
		const title = document.createElement('div');
		title.className = 'sidebar-title';
		title.textContent = '能力切换';
		capsRoot.appendChild(title);
		for (const [kind, label] of VIEW_KINDS) {
			const button = document.createElement('button');
			button.className = 'sidebar-item';
			button.textContent = label;
			button.addEventListener('click', () => navigate(root, kind));
			capsRoot.appendChild(button);
		}
	}

	function renderRecent() {
		recentRoot.querySelectorAll('.sidebar-item').forEach(item => item.remove());
		let list = [];
		try {
			list = JSON.parse(localStorage.getItem('wispkit.recent') || '[]');
		} catch {
			list = [];
		}
		for (const item of list) {
			const button = document.createElement('button');
			button.className = 'sidebar-item';
			button.textContent = item.split(/[\\/]/).pop() || item;
			button.title = item;
			button.addEventListener('click', () => navigate(item));
			recentRoot.appendChild(button);
		}
	}

	async function loadTree(directory) {
		tree.textContent = '加载中…';
		try {
			const response = await fetch('/api/tree?path=' + encodeURIComponent(directory));
			if (!response.ok) {
				tree.textContent = '无法读取目录';
				showBanner('无法读取目录', 'error');
				return;
			}
			const data = await response.json();
			renderTree(data.entries || []);
		} catch {
			tree.textContent = '读取目录失败';
			showBanner('读取目录失败', 'error');
		}
	}

	function renderTree(entries) {
		tree.textContent = '';
		for (const entry of entries) {
			const node = document.createElement('div');
			node.className = 'tree-node ' + (entry.isDirectory ? 'dir' : 'file');
			node.textContent = entry.name;
			node.title = entry.path;
			node.addEventListener('click', () => {
				if (entry.isDirectory) {
					navigate(entry.path, 'subtree');
				} else {
					navigate(entry.path);
				}
			});
			tree.appendChild(node);
		}
	}

	function applyTheme() {
		const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
		document.documentElement.dataset.theme = prefersDark ? 'dark' : 'light';
	}

	if (window.matchMedia) {
		window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
	}

	renderCapabilities();
	renderRecent();
	applyTheme();
	if (root) {
		loadTree(root);
	}
})();
