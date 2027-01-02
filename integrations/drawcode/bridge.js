window.addEventListener('pagehide', event => {
	if (!event.persisted) navigator.sendBeacon('./_release');
});

// Implement the VS Code webview contract locally: no parent messages or arbitrary file operations.
window.acquireVsCodeApi = function () {
	const key = `drawcode:${location.pathname}`;
	const jsonButton = document.getElementById('default-button');
	let generation = 0;
	let title = 'artifact';
	function read(name) {
		try { return JSON.parse(sessionStorage.getItem(`${key}:${name}`)); } catch { return null; }
	}
	function save(name, value) {
		try { sessionStorage.setItem(`${key}:${name}`, JSON.stringify(value)); return true; } catch { return false; }
	}
	function notify(data) {
		window.dispatchEvent(new MessageEvent('message', { data }));
	}
	function download(fileName, content) {
		const link = document.createElement('a');
		link.download = fileName.replace(/[\\/:*?"<>|]/g, '_');
		link.href = URL.createObjectURL(new Blob([content], { type: 'application/octet-stream' }));
		link.click();
		setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
	}
	async function fetchText(url) {
		const response = await fetch(url);
		const text = await response.text();
		if (!response.ok) throw Error(text);
		return text;
	}
	async function postMessage(message) {
		const { type } = message;
		try {
			switch (type) {
				case 'ready':
				case 'reload': {
					const ticket = ++generation;
					notify({ type: 'loading' });
					jsonButton.disabled = true;
					const init = JSON.parse(await fetchText(type === 'ready' ? './model' : './model?reload=1'));
					if (ticket !== generation) return;
					title = init.model.info.path || title;
					jsonButton.disabled = false;
					init.grouping = { config: read('grouping'), path: '当前会话' };
					notify(init);
					if (!init.model.modules.length && init.model.diagnostics.length) document.querySelector('[data-tab="overview"]').click();
					break;
				}
				case 'requestNode':
				case 'select':
				case 'filter': {
					const ticket = generation;
					const result = JSON.parse(await fetchText(`./slice?${new URLSearchParams(message)}`));
					if (ticket === generation) notify(result);
					break;
				}
				case 'saveGrouping':
					notify({ type: 'groupingSaved', ok: save('grouping', message.config), path: '当前会话', message: '无法保存会话配置' });
					break;
				case 'openDefault':
					download(`${title}.json`, await fetchText('./artifact.json'));
					break;
				case 'exportDrawio':
				case 'exportMermaid':
				case 'exportMarkdown':
					download(message.fileName, message.xml ?? message.content);
					break;
			}
		} catch (error) {
			notify({ type: 'error', kind: 'inspect', message: error.message });
		}
	}
	return { getState: () => read('state'), setState: value => save('state', value), postMessage };
};
