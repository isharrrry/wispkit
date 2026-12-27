import { describe, expect, it } from 'vitest';
import { iconRelativePath, mergeLanguageIcons, parseIconTheme } from '../../../../src/ui/subtree/icon-theme.js';

function svgTheme(overrides: Record<string, unknown> = {}): unknown {
	return {
		iconDefinitions: {
			_file: { iconPath: './images/file.svg' },
			_folder: { iconPath: './images/folder.svg' },
			_folderOpen: { iconPath: './images/folder-open.svg' },
			_typescript: { iconPath: './images/typescript.svg' },
			_markdown: { iconPath: './images/markdown.svg' },
		},
		file: '_file',
		folder: '_folder',
		folderExpanded: '_folderOpen',
		fileExtensions: { ts: '_typescript', md: '' },
		fileNames: { readme: '_markdown' },
		languageIds: { markdown: '_markdown' },
		...overrides,
	};
}

describe('ui/subtree/icon-theme 纯解析', () => {
	it('解析 SVG 形态的主题', () => {
		const theme = parseIconTheme(svgTheme());
		expect(theme?.file).toBe('_file');
		expect(theme?.byExtension.ts).toBe('_typescript');
		expect(theme?.byFileName.readme).toBe('_markdown');
	});

	it('字体形态（fonts）或混入 fontCharacter 一律放弃', () => {
		expect(parseIconTheme(svgTheme({ fonts: [{ id: 'x', src: [] }] }))).toBeUndefined();
		expect(parseIconTheme(svgTheme({ iconDefinitions: { _file: { iconPath: './images/file.svg' }, _folder: { iconPath: './images/folder.svg' }, _g: { fontCharacter: '\\E001' } } }))).toBeUndefined();
	});

	it('缺默认图标 / 非对象输入都放弃', () => {
		expect(parseIconTheme(svgTheme({ file: undefined }))).toBeUndefined();
		expect(parseIconTheme(undefined)).toBeUndefined();
	});

	it('扩展名映射为空时靠 languageIds 拿到图标（真机 .md 场景）', () => {
		const theme = parseIconTheme(svgTheme())!;
		expect(theme.byExtension.md).toBeUndefined();
		const merged = mergeLanguageIcons(theme, { md: 'markdown' });
		expect(merged.md).toBe('_markdown');
	});

	it('fileExtensions 优先级高于 languageIds，且结果按小写归一', () => {
		const theme = parseIconTheme(svgTheme())!;
		const merged = mergeLanguageIcons(theme, { MD: 'markdown', ts: 'typescript' });
		expect(merged.ts).toBe('_typescript');
		expect(merged.md).toBe('_markdown');
		expect(merged.MD).toBeUndefined();
	});

	it('图标路径规整：去 ./ 前缀、反斜杠转正斜杠', () => {
		expect(iconRelativePath('./images/file.svg')).toBe('images/file.svg');
		expect(iconRelativePath('images\\sub\\x.svg')).toBe('images/sub/x.svg');
	});
});
