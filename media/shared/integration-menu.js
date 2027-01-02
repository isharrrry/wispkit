// The host resolves the default viewer; only conversion is a separate, explicit tab.
const labels = {
	zh: { folder: '文档转换与源码出图…', document: '转换文档…', source: '生成 Drawio 图…' },
	en: { folder: 'Convert documents or diagram source…', document: 'Convert document…', source: 'Generate Drawio diagram…' },
	es: { folder: 'Convertir documentos o diagramar código…', document: 'Convertir documento…', source: 'Generar diagrama de Drawio…' },
};

export function conversionLabel(path, isDirectory, locale) {
	const text = labels[String(locale).toLowerCase().split('-')[0]] || labels.en;
	if (isDirectory) return text.folder;
	if (/\.(?:md|markdown|docx?)$/i.test(path) || /(?:^|[\\/])book\.ya?ml$/i.test(path)) return text.document;
	if (/\.(?:c|h|cpp|hpp|cc|hh|cs)$/i.test(path)) return text.source;
	return '';
}

export function viewerName(path) {
	if (/\.tree\.md$/i.test(path)) return 'TreeMD';
	if (/\.(?:dll|so|out|a|o)$/i.test(path)) return 'Drawcode';
	if (/\.(?:csv|tsv|parquet|mat|mf4)$/i.test(path)) return 'FlowScope';
	return '';
}

export function addConversionItem(items, entry, locale, openFileTab) {
	const label = conversionLabel(entry.path, entry.isDirectory, locale);
	if (label) items.splice(1, 0, { icon: 'convert', label, onClick: () => openFileTab(entry.path, 'convert') });
}

// Removing an iframe does not trigger its beforeunload confirmation.
const dirtyFrames = new WeakSet();

export function trackDocumentChange(event, frames) {
	if (event.origin !== location.origin || typeof event.data.dirty !== 'boolean') return;
	const frame = frames.find(item => item.contentWindow === event.source);
	if (!frame) return;
	if (event.data.dirty) dirtyFrames.add(frame);
	else dirtyFrames.delete(frame);
}

export function canDiscard(frame, locale) {
	if (!dirtyFrames.has(frame)) return true;
	const message = locale === 'zh-CN' ? '放弃尚未保存的更改？'
		: locale === 'es' ? '¿Descartar cambios sin guardar?' : 'Discard unsaved changes?';
	return window.confirm(`${frame.title}\n${message}`);
}
