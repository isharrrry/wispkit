// Injected inside the TreeMD application closure by build.mjs.
window.addEventListener('pagehide', event => { if (!event.persisted) navigator.sendBeacon('./_release'); });
let hostDirty = state.dirty;
Object.defineProperty(state, 'dirty', {
	get() { return hostDirty; },
	set(value) {
		if (hostDirty === value) return;
		hostDirty = value;
		if (window.parent !== window) {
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
