/**
 * Wispkit 共享的 Mermaid 主题配置。
 *
 * 纯数据构建器：不读 DOM、不读全局状态，Node / 浏览器 / 单测都能直接 import。
 * 供独立 Markdown 页（media/markdown.js）和独立 `.mmd` 页（media/mermaid.js）复用，
 * 保证两处看到的图是同一套配色。
 *
 * 用法：
 *   import { buildMermaidConfig } from './shared/mermaid-theme.js';
 *   window.mermaid.initialize({ ...buildMermaidConfig({ theme: 'vscode', dark: isDark }) });
 *
 * API：
 *   buildMermaidConfig({ theme?, dark?, fontFamily? }) -> MermaidConfig
 *   - theme: 'vscode' | 'default' | 'forest' | 'dark' | 'neutral' | 'base'（默认 'vscode'）
 *   - dark:  boolean，仅 'vscode' 使用，决定浅色 / 深色两套调色板（默认 false）
 *   - fontFamily: 可选 CSS 字体栈覆盖；默认含中文 fallback
 *   返回的对象已带 `startOnLoad:false` 与 `securityLevel:'strict'`，直接展开给 initialize 即可；
 *   之后调用 `mermaid.render(id, source)` 并按需 `initialize` 重画。
 *
 * 'vscode' 是 Wispkit 自己的「跟随明暗」主题：使用 Mermaid 的 `base` 引擎 + 自定
 * themeVariables / 圆角 / 间距，浅色与深色都与 Wispkit 的 Light+ / Dark+ 变量协调。
 * 其余主题名原样交给 Mermaid 原生主题（保留 default / forest / dark / neutral / base），
 * 只叠加字体与适度的间距 / 自适应宽度，不覆盖它们自己的配色。
 *
 * 说明（Mermaid 13）：`themeCSS` 已被移除，这里不生成任何 CSS 字符串；所有视觉调整都通过
 * `themeVariables`（v13 的白名单字段）与各图类型的 config 完成。
 */

/** 与 `src/ui/markdown/mermaid-theme.ts` 的 MARKDOWN_MERMAID_THEMES 保持一致。 */
export const MERMAID_THEME_NAMES = ['vscode', 'default', 'forest', 'dark', 'neutral', 'base'];
export const DEFAULT_MERMAID_THEME = 'vscode';

/** 含中文 fallback 的字体栈；Markdown 正文和 Mermaid 图用同一套字。 */
export const DEFAULT_MERMAID_FONT_FAMILY =
	'"Segoe UI", "Microsoft YaHei", "Noto Sans SC", "PingFang SC", "Hiragino Sans GB", Arial, sans-serif';

/** 短别名（`.mmd` 页 / 旧草稿使用的名字）。 */
export const MERMAID_FONT_FAMILY = DEFAULT_MERMAID_FONT_FAMILY;

/** 图类型通用配置：宽度自适应 + 适度留白。各图类型自己的键在下面单独补。 */
const BASE_DIAGRAM_CONFIG = {
	flowchart: {
		useMaxWidth: true,
		curve: 'basis',
		padding: 14,
		nodeSpacing: 38,
		rankSpacing: 54,
		diagramPadding: 12,
		wrappingWidth: 240,
	},
	sequence: {
		useMaxWidth: true,
		diagramMarginX: 18,
		diagramMarginY: 12,
		actorMargin: 38,
		width: 140,
		height: 42,
		boxMargin: 8,
		noteMargin: 8,
		messageMargin: 32,
		mirrorActors: true,
		wrap: true,
		wrapPadding: 12,
	},
	class: { useMaxWidth: true, padding: 12, nodeSpacing: 36, rankSpacing: 48 },
	state: { useMaxWidth: true, padding: 10, nodeSpacing: 38, rankSpacing: 48 },
	er: {
		useMaxWidth: true,
		entityPadding: 12,
		nodeSpacing: 28,
		rankSpacing: 56,
		minEntityWidth: 100,
		fontSize: 12,
	},
	gantt: {
		useMaxWidth: true,
		fontSize: 12,
		sectionFontSize: 12,
		barHeight: 22,
		barGap: 4,
		topPadding: 44,
		leftPadding: 64,
		rightPadding: 28,
		gridLineStartPadding: 32,
	},
	journey: { useMaxWidth: true, taskFontSize: 12, taskMargin: 30, leftMargin: 110, width: 130 },
	pie: { useMaxWidth: true },
	mindmap: { useMaxWidth: true, padding: 8 },
	timeline: { useMaxWidth: true },
	quadrantChart: { useMaxWidth: true },
	xyChart: { useMaxWidth: true },
	gitGraph: { useMaxWidth: true },
	architecture: { useMaxWidth: true },
	requirement: { useMaxWidth: true },
	block: { useMaxWidth: true },
	c4: { useMaxWidth: true },
	sankey: { useMaxWidth: true },
	packet: { useMaxWidth: true },
};

const LIGHT_PALETTE = {
	background: '#ffffff',
	primaryColor: '#eaf3fc',
	primaryBorderColor: '#6f9fc8',
	primaryTextColor: '#16293a',
	secondaryColor: '#eaf6f2',
	secondaryBorderColor: '#77ab9b',
	secondaryTextColor: '#1c3a33',
	tertiaryColor: '#f4f7fa',
	tertiaryBorderColor: '#bfcddb',
	tertiaryTextColor: '#243444',
	mainBkg: '#eaf3fc',
	nodeBorder: '#6f9fc8',
	nodeTextColor: '#16293a',
	lineColor: '#4f667a',
	defaultLinkColor: '#4f667a',
	arrowheadColor: '#4f667a',
	textColor: '#1f2933',
	titleColor: '#1f2933',
	clusterBkg: '#f6f9fc',
	clusterBorder: '#c2d2e0',
	edgeLabelBackground: '#ffffff',
	noteBkgColor: '#fff8db',
	noteTextColor: '#4a3914',
	noteBorderColor: '#d5bf7c',
	errorBkgColor: '#fdecec',
	errorTextColor: '#8c1d18',
};

const DARK_PALETTE = {
	background: '#1e1e1e',
	primaryColor: '#223447',
	primaryBorderColor: '#5d8ab5',
	primaryTextColor: '#e8f0f8',
	secondaryColor: '#253b35',
	secondaryBorderColor: '#5f9b8b',
	secondaryTextColor: '#dff0ea',
	tertiaryColor: '#252b33',
	tertiaryBorderColor: '#4b5867',
	tertiaryTextColor: '#dbe5ee',
	mainBkg: '#223447',
	nodeBorder: '#5d8ab5',
	nodeTextColor: '#e8f0f8',
	lineColor: '#a9bccd',
	defaultLinkColor: '#a9bccd',
	arrowheadColor: '#a9bccd',
	textColor: '#e6edf3',
	titleColor: '#e6edf3',
	clusterBkg: '#232b34',
	clusterBorder: '#3f5061',
	edgeLabelBackground: '#1e1e1e',
	noteBkgColor: '#3c321a',
	noteTextColor: '#f2e5bc',
	noteBorderColor: '#8a7740',
	errorBkgColor: '#4a2020',
	errorTextColor: '#f6b4ac',
};

/** 两套调色板共用的形状 / 间距 token（基础值按 v13 的 theme-variable 白名单）。 */
const SHAPE_TOKENS = {
	strokeWidth: '1.25px',
	clusterStrokeWidth: '1px',
	radius: '10px',
	nodePaddingX: '16px',
	nodePaddingY: '10px',
	fontWeight: '500',
	spacing1: '6px',
	spacing2: '14px',
	spacing3: '22px',
	useGradient: 'false',
};

/** 允许的非 vscode 原生主题；未知值回退到 vscode 自定义主题。 */
export function normalizeMermaidTheme(theme) {
	return typeof theme === 'string' && MERMAID_THEME_NAMES.includes(theme) ? theme : DEFAULT_MERMAID_THEME;
}

/**
 * 构建 Mermaid 初始化配置。纯函数、无副作用；每次调用返回新对象。
 *
 * @param {{ theme?: string, dark?: boolean, fontFamily?: string }} [options]
 * @returns {Record<string, unknown>} 可直接 `mermaid.initialize(config)` 的配置对象。
 */
export function buildMermaidConfig(options = {}) {
	const theme = normalizeMermaidTheme(options && options.theme);
	const dark = options && options.dark === true;
	const fontFamily = typeof options?.fontFamily === 'string' && options.fontFamily.trim()
		? options.fontFamily.trim()
		: DEFAULT_MERMAID_FONT_FAMILY;

	// 所有主题都带：关闭自动渲染（由调用方按需 render）与严格安全级别；`useMaxWidth` 由
	// 上面各图类型的 config 给出；字体在 themeVariables 里统一。
	const base = {
		startOnLoad: false,
		securityLevel: 'strict',
		theme,
		fontFamily,
		themeVariables: { fontFamily, fontSize: '14px' },
		...cloneDiagramConfig(),
	};

	if (theme !== 'vscode') {
		// 原生主题：保留它自己的完整配色，只统一字体与自适应宽度 / 间距。
		return base;
	}

	return {
		...base,
		theme: 'base',
		themeVariables: {
			...SHAPE_TOKENS,
			...(dark ? DARK_PALETTE : LIGHT_PALETTE),
			darkMode: dark,
			fontFamily,
			fontSize: '14px',
		},
	};
}

/** 深拷贝 diagram 配置，避免调用方改动共享对象。 */
function cloneDiagramConfig() {
	const out = {};
	for (const [key, value] of Object.entries(BASE_DIAGRAM_CONFIG)) {
		out[key] = { ...value };
	}
	return out;
}

/** 供测试 / 调试：读取 'vscode' 主题在当前明暗下的调色板（返回副本）。 */
export function getMermaidPalette(dark) {
	return { ...(dark ? DARK_PALETTE : LIGHT_PALETTE) };
}
