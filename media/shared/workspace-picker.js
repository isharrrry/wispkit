// Browser-only directory picker. Paths refer to the local Wispkit service, not browser file handles.
export function openWorkspacePicker({ path, root, roots, tr, icon, normalizePath, compareKey, isInside, dirname, basename, toNativePath, read, select }) {
	const dialog = document.createElement('dialog');
	dialog.className = 'wk-picker';
	dialog.setAttribute('aria-labelledby', 'wk-picker-title');
	dialog.innerHTML = `<header><h2 id="wk-picker-title"></h2><button type="button" class="wk-picker-close">${icon('close')}</button></header>
		<form><label for="wk-picker-path"></label><div class="wk-picker-bar">
		<input id="wk-picker-path" autocomplete="off" spellcheck="false" aria-describedby="wk-picker-message" autofocus>
		<button class="wk-btn" type="submit"></button></div></form>
		<div id="wk-picker-message" role="status"></div>
		<div class="wk-picker-tree" role="tree"></div>
		<footer><button type="button" class="wk-btn"></button><button type="button" class="wk-btn wk-btn-primary"></button></footer>`;
	const get = selector => dialog.querySelector(selector);
	const input = get('input'), tree = get('[role=tree]'), status = get('[role=status]'), confirm = get('.wk-btn-primary');
	get('h2').textContent = tr('openWorkspace').replace(/…$/, '');
	get('label').textContent = tr('folderPath');
	get('form button').textContent = tr('locate');
	get('header button').setAttribute('aria-label', tr('close'));
	get('footer button').textContent = tr('cancel');
	confirm.textContent = tr('useWorkspace');
	tree.setAttribute('aria-label', tr('allowedRootsTitle'));
	const close = () => { cancelRequest(); dialog.close(); };
	dialog.oncancel = cancelRequest;
	get('header button').onclick = get('footer button').onclick = close;
	const nodes = new Map();
	let selected, request;
	function message(text, invalid = false) {
		status.textContent = text;
		input.setAttribute('aria-invalid', String(invalid));
		confirm.disabled = invalid || !input.value.trim();
	}
	function cancelRequest() {
		request?.abort();
		request = null;
		tree.removeAttribute('aria-busy');
	}
	function mark(node) {
		if (selected) selected.row.setAttribute('aria-selected', 'false');
		selected = node;
		node.row.setAttribute('aria-selected', 'true');
		input.value = toNativePath(node.path);
		input.scrollLeft = input.scrollWidth;
		message(tr('folderHint'));
	}
	function expand(node, open) {
		node.group.hidden = !open;
		if (node.group.childElementCount) node.row.setAttribute('aria-expanded', String(open));
		else node.row.removeAttribute('aria-expanded');
	}
	function add(parent, dir) {
		const row = document.createElement('button');
		row.type = 'button';
		row.setAttribute('role', 'treeitem');
		row.setAttribute('aria-selected', 'false');
		row.setAttribute('aria-expanded', 'false');
		row.title = toNativePath(dir);
		row.innerHTML = `<span class="wk-picker-arrow" aria-hidden="true">›</span>${icon('folder')}<span></span>`;
		row.lastElementChild.textContent = parent ? basename(dir) : toNativePath(dir);
		const group = document.createElement('div');
		group.setAttribute('role', 'group');
		group.hidden = true;
		const node = { row, group, path: dir, loaded: false };
		nodes.set(compareKey(dir), node);
		(parent?.group || tree).append(row, group);
		row.onclick = () => {
			cancelRequest();
			mark(node);
			if (!node.loaded) void locate(dir);
			else expand(node, node.group.hidden);
		};
		row.onkeydown = event => {
			const visible = [...tree.querySelectorAll('button')].filter(el => el.getClientRects().length);
			const index = visible.indexOf(row);
			switch (event.key) {
				case 'ArrowDown': visible[index + 1]?.focus(); break;
				case 'ArrowUp': visible[index - 1]?.focus(); break;
				case 'ArrowLeft': if (group.hidden) parent?.row.focus(); else expand(node, false); break;
				case 'ArrowRight': if (group.hidden) row.click(); else group.firstElementChild?.focus(); break;
				default: return;
			}
			event.preventDefault();
		};
		return node;
	}
	const top = roots.filter(dir => !roots.some(other => compareKey(other) !== compareKey(dir) && isInside(other, dir)));
	for (const dir of top) if (!nodes.has(compareKey(dir))) add(null, dir);
	async function locate(value, accept = false) {
		cancelRequest();
		const target = normalizePath(value.trim().replace(/^"(.*)"$/, '$1'));
		if (!target) { message(tr('invalidFolder'), true); return; }
		const controller = new AbortController();
		request = controller;
		const { signal } = controller;
		message(tr('loading'));
		confirm.disabled = true;
		tree.setAttribute('aria-busy', 'true');
		try {
			const absolute = /^(?:[A-Za-z]:\/|\/)/.test(target) ? target : normalizePath(root + '/' + target);
			const data = await read(absolute, signal);
			if (signal.aborted) return;
			const dir = normalizePath(data.path);
			const base = top.find(item => isInside(item, dir));
			if (!base || /(?:^|\/)\.(?:git|wispkit|wispkitview)(?:\/|$)/i.test(dir.slice(base.length))) throw Error();
			if (accept) { close(); await select(dir); return; }
			const chain = [dir];
			while (compareKey(chain[0]) !== compareKey(base)) {
				const upper = dirname(chain[0]);
				if (!isInside(base, upper) || upper === chain[0]) throw Error();
				chain.unshift(upper);
			}
			let node;
			for (const ancestor of chain) {
				node = nodes.get(compareKey(ancestor));
				if (!node) throw Error();
				if (!node.loaded || ancestor === dir) {
					const listing = ancestor === dir ? data : await read(ancestor, signal);
					if (signal.aborted) return;
					for (const entry of listing.entries) {
						if (!entry.isDirectory || /^\.(git|wispkit|wispkitview)$/i.test(entry.name)) continue;
						if (!nodes.has(compareKey(entry.path))) add(node, normalizePath(entry.path));
					}
					node.loaded = true;
				}
				expand(node, true);
			}
			mark(node);
			node.row.scrollIntoView({ block: 'nearest' });
		} catch {
			if (!signal.aborted) message(tr('invalidFolder'), true);
		} finally {
			if (request === controller) cancelRequest();
		}
	}
	input.oninput = () => {
		cancelRequest();
		if (selected) selected.row.setAttribute('aria-selected', 'false');
		message(tr('folderHint'));
	};
	get('form').onsubmit = event => { event.preventDefault(); void locate(input.value); };
	confirm.onclick = () => locate(input.value, true);
	dialog.onclose = () => { cancelRequest(); dialog.remove(); };
	document.body.appendChild(dialog);
	input.value = toNativePath(path);
	dialog.showModal();
	input.select();
	void locate(path);
}
