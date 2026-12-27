// Real-VS Code acceptance driver. Installed only into an isolated --extensions-dir /
// --user-data-dir; it opens fixtures through the public VS Code command API and
// records what the workbench actually does. The outer script takes CDP/UIA evidence.
//
// Phase 1 (default): views, 9 custom editors, subtree command, readonly toggle
//   (writes workbench.editorAssociations and shows the reload notification).
// Phase 2 (WISPKIT_PROBE_PHASE=2, same isolated user-data-dir): after the reload,
//   a native vscode.open of a *.txt must be intercepted by wispkit.text.
const vscode = require('vscode');
const fs = require('fs');
const path = require('path');

const OUT = process.env.WISPKIT_PROBE_OUT;
const PROGRESS = process.env.WISPKIT_PROBE_PROGRESS;
const WS = process.env.WISPKIT_PROBE_WS;
const PHASE = process.env.WISPKIT_PROBE_PHASE || '1';
const DWELL = Number(process.env.WISPKIT_PROBE_DWELL || 3500);

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const steps = [];

function progress(state) {
	if (!PROGRESS) return;
	try {
		fs.writeFileSync(PROGRESS, JSON.stringify({ ...state, phase: Number(PHASE), at: Date.now() }), 'utf8');
	} catch { /* ignore */ }
}

function describeTab(tab) {
	if (!tab) return null;
	const input = tab.input;
	let kind = 'other';
	let viewType = null;
	if (input instanceof vscode.TabInputCustom) { kind = 'custom'; viewType = input.viewType; }
	else if (input instanceof vscode.TabInputWebview) { kind = 'webview'; viewType = input.viewType; }
	else if (input instanceof vscode.TabInputText) { kind = 'text'; viewType = 'text'; }
	else if (input && input.constructor) { kind = input.constructor.name; }
	return {
		label: String(tab.label),
		kind,
		viewType,
		isActive: Boolean(tab.isActive),
		isDirty: Boolean(tab.isDirty),
	};
}

function allTabs() {
	return vscode.window.tabGroups.all.flatMap(group => group.tabs.map(describeTab));
}

async function openFixture(viewType, fileName, waitMs) {
	const file = path.join(WS, fileName);
	progress({ state: 'opening', viewType, file });
	await vscode.commands.executeCommand('vscode.openWith', vscode.Uri.file(file), viewType, vscode.ViewColumn.Active);
	await sleep(waitMs);
	const active = vscode.window.tabGroups.activeTabGroup.activeTab;
	const entry = { viewType, file: fileName, tab: describeTab(active), tabs: allTabs().length };
	steps.push({ name: `openWith:${viewType}`, ok: Boolean(entry.tab && entry.tab.viewType === viewType), detail: entry });
	progress({ state: 'opened', viewType, file: fileName, tab: entry.tab });
	await sleep(DWELL);
	try { await vscode.commands.executeCommand('workbench.action.closeActiveEditor'); } catch { /* ignore */ }
	await sleep(700);
	return entry;
}

async function runPhase1(result) {
	const extension = vscode.extensions.all.find(e => e.packageJSON && e.packageJSON.name === 'wispkit');
	steps.push({ name: 'extension.installed', ok: Boolean(extension), detail: extension ? `${extension.id} @ ${extension.extensionPath}` : null });
	if (extension && !extension.isActive) await extension.activate();
	steps.push({ name: 'extension.active', ok: Boolean(extension && extension.isActive), detail: extension ? extension.packageJSON.version : null });

	const commands = await vscode.commands.getCommands(true);
	const wispkitCommands = commands.filter(c => c.startsWith('wispkit.')).sort();
	steps.push({ name: 'commands.registered', ok: wispkitCommands.length >= 20, detail: wispkitCommands });

	// Activity-bar container + both contributed tree views.
	progress({ state: 'views-focusing' });
	await vscode.commands.executeCommand('workbench.view.extension.wispkit');
	await sleep(2500);
	try { await vscode.commands.executeCommand('wispkit.storage.refresh'); } catch (e) { steps.push({ name: 'storage.refresh', ok: false, detail: String(e) }); }
	await sleep(1500);
	progress({ state: 'views-ready' });
	steps.push({ name: 'views.focused', ok: commands.includes('workbench.view.extension.wispkit'), detail: 'workbench.view.extension.wispkit' });
	await sleep(DWELL + 1500);

	// 9 custom editors.
	await openFixture('wispkit.markdown', 'sample.md', 4500);
	await openFixture('wispkit.mermaid', 'sample.mmd', 3500);
	await openFixture('wispkit.image', 'sample.png', 2500);
	await openFixture('wispkit.video', 'sample.mp4', 3000);
	await openFixture('wispkit.html', 'sample.html', 3000);
	await openFixture('wispkit.xaml', 'sample.xaml', 6000);
	await openFixture('wispkit.shellLink', 'sample.lnk', 3500);
	await openFixture('wispkit.executable', 'sample.exe', 3500);
	await openFixture('wispkit.text', 'sample.txt', 3000);

	// Subtree webview panel via its public command.
	progress({ state: 'opening', viewType: 'wispkit.subtree.open', file: WS });
	try {
		await vscode.commands.executeCommand('wispkit.subtree.open', vscode.Uri.file(WS));
		await sleep(4000);
		const subtreeTabs = allTabs();
		steps.push({ name: 'command:wispkit.subtree.open', ok: subtreeTabs.some(t => t.kind === 'webview' || t.kind === 'custom'), detail: subtreeTabs });
		progress({ state: 'opened', viewType: 'wispkit.subtree.open', file: WS, tab: describeTab(vscode.window.tabGroups.activeTabGroup.activeTab) });
		await sleep(DWELL);
		await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
		await sleep(700);
	} catch (e) {
		steps.push({ name: 'command:wispkit.subtree.open', ok: false, detail: String(e) });
	}

	// Read-only toggle: writes workbench.editorAssociations and shows the reload
	// notification. Do NOT await executeCommand here: it resolves only after the
	// notification is dismissed/reloaded.
	progress({ state: 'readonly-start' });
	try {
		void vscode.commands.executeCommand('wispkit.toggleReadOnly').catch(() => {});
		await sleep(1800);
		const assoc = vscode.workspace.getConfiguration('workbench').get('editorAssociations') || {};
		const hasTxt = assoc['*.txt'] === 'wispkit.text';
		steps.push({ name: 'readonly.associations', ok: hasTxt, detail: assoc });
		progress({
			state: 'opened',
			viewType: 'readonly-associations',
			file: 'settings',
			tab: describeTab(vscode.window.tabGroups.activeTabGroup.activeTab),
			associations: assoc,
		});
		await sleep(DWELL + 1200);
	} catch (e) {
		steps.push({ name: 'readonly.flow', ok: false, detail: String(e) });
	}
	result.tabs = allTabs();
}

async function runPhase2(result) {
	const extension = vscode.extensions.all.find(e => e.packageJSON && e.packageJSON.name === 'wispkit');
	steps.push({ name: 'extension.installed', ok: Boolean(extension), detail: extension ? extension.id : null });
	if (extension && !extension.isActive) await extension.activate();
	steps.push({ name: 'extension.active', ok: Boolean(extension && extension.isActive) });
	const assoc = vscode.workspace.getConfiguration('workbench').get('editorAssociations') || {};
	steps.push({ name: 'readonly.associationsAfterReload', ok: assoc['*.txt'] === 'wispkit.text', detail: assoc });
	progress({ state: 'phase2-opening' });
	await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(path.join(WS, 'sample.txt')));
	await sleep(3200);
	const active = describeTab(vscode.window.tabGroups.activeTabGroup.activeTab);
	steps.push({ name: 'readonly.nativeInterceptAfterReload', ok: Boolean(active && active.kind === 'custom' && active.viewType === 'wispkit.text'), detail: active });
	progress({ state: 'opened', viewType: 'readonly-native-intercept', file: 'sample.txt', tab: active });
	await sleep(DWELL);
	// Restore the setting (fire-and-forget; the notification is expected).
	try { void vscode.commands.executeCommand('wispkit.toggleReadOnly').catch(() => {}); } catch { /* ignore */ }
	await sleep(1200);
	result.tabs = allTabs();
}

async function run() {
	const result = { phase: Number(PHASE), codeVersion: vscode.version, steps, tabs: [] };
	try {
		if (PHASE === '2') await runPhase2(result);
		else await runPhase1(result);
	} catch (e) {
		steps.push({ name: 'fatal', ok: false, detail: String((e && e.stack) || e) });
	}
	if (OUT) fs.writeFileSync(OUT, JSON.stringify(result, null, 2), 'utf8');
	progress({ state: 'done' });
	await sleep(2000);
	try { await vscode.commands.executeCommand('workbench.action.quit'); } catch { /* ignore */ }
}

exports.activate = function () {
	setTimeout(() => { run(); }, 4000);
};
