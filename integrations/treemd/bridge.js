// Injected inside the TreeMD application closure by build.mjs.
window.addEventListener('pagehide', event => { if (!event.persisted) navigator.sendBeacon('./_release'); });
let hostDirty = state.dirty;
let vscodePort;
function notifyEditor() {
	if (vscodePort && state.mode === 'server' && !state.server.readOnly) {
		vscodePort.postMessage({ type: 'dirty', dirty: !!hostDirty });
	}
}
Object.defineProperty(state, 'dirty', {
	get() { return hostDirty; },
	set(value) {
		if (hostDirty === value) {
			// A second edit still needs a fresh VS Code hot-exit backup.
			if (value) notifyEditor();
			return;
		}
		hostDirty = value;
		notifyEditor();
		if (!vscodePort && window.parent !== window) {
			window.parent.postMessage({ source: 'wispkit-dsh', type: 'dirty', dirty: !!value }, location.origin);
		}
	},
});
window.__wispkitBridge = {
	async saveNow() {
		if (!state.loaded || state.mode !== 'server' || state.server.readOnly) {
			return { ok: false, error: 'TreeMD 文档不可写' };
		}
		document.activeElement?.blur();
		if (await saveDocument() && !state.dirty) return { ok: true };
		return { ok: false, error: 'TreeMD 尚未保存，请检查页面中的校验或冲突提示' };
	},
};

// Only a VS Code webview with this frame's one-use fragment can transfer a
// private channel. Other hosts keep the original same-origin DSH protocol.
const vscodeKey = /^#vscode=([a-f0-9]{48})$/.exec(location.hash)?.[1];
if (vscodeKey) {
	window.addEventListener('message', function connect(event) {
		if (event.source !== window.parent || !/^vscode-webview:\/\/[\w-]+$/i.test(event.origin)
			|| event.data?.key !== vscodeKey || event.ports.length !== 1) return;
		window.removeEventListener('message', connect);
		vscodePort = event.ports[0];
		const send = message => vscodePort.postMessage(message);
		const editable = () => state.loaded && state.mode === 'server' && !state.server.readOnly;
		const inspector = '#inspector [data-field], #inspector textarea, #inspector [contenteditable=true]';
		// Inspector controls normally commit on blur. Mark pending typing early
		// enough for the tab's close confirmation and conflict detection.
		document.addEventListener('input', event => {
			if (editable() && event.target.matches(inspector)) state.dirty = true;
		});
		const requestSave = event => {
			if (!editable()) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			if (state.dirty) send({ type: 'requestSave' });
		};
		document.addEventListener('click', event => {
			if (event.target.closest('#saveBtn')) requestSave(event);
		}, true);
		window.addEventListener('keydown', event => {
			if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's' && !event.shiftKey) requestSave(event);
		}, true);
		vscodePort.onmessage = async ({ data }) => {
			const { op, id, draft } = data || {};
			if (!Number.isSafeInteger(id)) return;
			try {
				if (!editable() || ui.saveInFlight) throw Error('TreeMD 文档不可写或正在保存');
				if (op === 'restore') {
					const clean = state.cleanSig;
					if (!applyLoadedText(draft.content, { mode: 'server', preserveUi: true }).ok) throw Error('无法恢复 TreeMD 草稿');
					state.cleanSig = clean;
					state.server.hash = draft.hash; // Never replace an externally changed revision.
					state.dirty = true;
					updateSyncUi();
				} else if (op === 'revert') {
					await loadLatestFromServer();
					if (state.dirty) throw Error('无法重新载入磁盘文件');
				} else if (op === 'save' || op === 'snapshot') {
					const active = document.activeElement;
					if ($('#inspector [aria-invalid=true]')) throw Error('请先修正字段错误');
					if (op === 'save') {
						if (active?.matches('#inspector [data-field]')) handleInspectorFieldChange(active);
						if ($('#inspector [aria-invalid=true]')) throw Error('请先修正字段错误');
						if (state.dirty) {
							const saved = await window.__wispkitBridge.saveNow();
							if (!saved.ok) throw Error(saved.error);
						}
					} else {
						// Hot-exit backups must not commit a control, steal focus or mutate undo history.
						const model = currentModel();
						if (active?.matches('#inspector [data-field]')) {
							const key = active.getAttribute('data-field');
							const read = readControlValue(active);
							if (!read.ok) throw Error(read.message);
							model.entries = model.entries.map(entry => entry.id === state.selectedId ? { ...entry, [key]: read.value } : entry);
						}
						if ($('#inspector [data-prose-save][data-pending]') || C.validateModel(model).errors.length) throw Error('请先应用正文更改或修正字段错误');
						return send({ id, draft: { content: C.serializeDocument(model, state.baseText), hash: state.server.hash } });
					}
				} else return;
				send({ id, ok: true });
			} catch (error) { send({ id, error: String(error.message || error) }); }
		};
		const ready = () => {
			if (state.booted) { observer.disconnect(); send({ type: 'ready' }); }
		};
		const observer = new MutationObserver(ready);
		observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
		ready();
	});
}
