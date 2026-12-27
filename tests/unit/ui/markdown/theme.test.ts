import { describe, expect, it } from 'vitest';
import {
	DEFAULT_MARKDOWN_THEME_MODE,
	MARKDOWN_THEME_MODES,
	isMarkdownThemeMode,
	normalizeMarkdownThemeMode,
} from '../../../../src/ui/markdown/theme.js';
import {
	DEFAULT_MARKDOWN_MERMAID_THEME,
	isMarkdownMermaidTheme,
	normalizeMarkdownMermaidTheme,
	applyMermaidThemeToBodyHtml,
} from '../../../../src/ui/markdown/mermaid-theme.js';

describe('ui/markdown 主题纯函数', () => {
	it('主题三态常量与收敛', () => {
		expect(MARKDOWN_THEME_MODES).toEqual(['light', 'auto', 'dark']);
		expect(DEFAULT_MARKDOWN_THEME_MODE).toBe('auto');
		expect(normalizeMarkdownThemeMode('dark')).toBe('dark');
		expect(normalizeMarkdownThemeMode('nope')).toBe('auto');
		expect(isMarkdownThemeMode('light')).toBe(true);
		expect(isMarkdownThemeMode(42)).toBe(false);
	});

	it('Mermaid 主题收敛到 vscode 默认', () => {
		expect(DEFAULT_MARKDOWN_MERMAID_THEME).toBe('vscode');
		expect(normalizeMarkdownMermaidTheme('forest')).toBe('forest');
		expect(normalizeMarkdownMermaidTheme('solarized')).toBe('vscode');
		expect(isMarkdownMermaidTheme('base')).toBe(true);
		expect(isMarkdownMermaidTheme('Forest')).toBe(false);
	});

	it('applyMermaidThemeToBodyHtml 改写配置 span 的明暗主题', () => {
		const html = '<span id="markdown-mermaid" data-config="{&quot;lightModeTheme&quot;:&quot;default&quot;,&quot;darkModeTheme&quot;:&quot;default&quot;}"></span>';
		const patched = applyMermaidThemeToBodyHtml(html, 'forest');
		expect(patched).toContain('&quot;lightModeTheme&quot;:&quot;forest&quot;');
		expect(patched).toContain('&quot;darkModeTheme&quot;:&quot;forest&quot;');
	});

	it('没有配置 span 时原样返回', () => {
		const html = '<h1>A</h1>';
		expect(applyMermaidThemeToBodyHtml(html, 'dark')).toBe(html);
	});
});
