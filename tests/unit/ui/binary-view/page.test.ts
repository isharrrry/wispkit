import { describe, expect, it } from 'vitest';
import { renderBinaryPage } from '../../../../src/ui/binary-view/page.js';

const CHROME = {
	csp: "default-src 'none'",
	nonce: 'n0nce',
	runtimeScript: 'vscode-resource://binary.js',
	runtimeStyle: 'vscode-resource://binary.css',
};

describe('ui/binary-view：renderBinaryPage', () => {
	it('渲染分区与行并对内容做 HTML 转义', () => {
		const html = renderBinaryPage({
			...CHROME,
			title: '<script>alert(1)</script>',
			kind: 'pe',
			subtitle: 'PE32 · x86',
			sections: [{ title: '基本信息', rows: [{ label: '名称', value: '<b>x</b>' }] }],
			notices: [],
		});
		expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
		expect(html).not.toContain('<script>alert(1)</script>');
		expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
	});

	it('错误模式只显示错误卡片，不显示属性表', () => {
		const html = renderBinaryPage({
			...CHROME,
			title: 'a.lnk', kind: 'lnk', subtitle: '无法解析',
			sections: [{ title: '快捷方式', rows: [{ label: 'a', value: 'b' }] }],
			notices: [],
			error: '不是可识别的 Windows 快捷方式',
		});
		expect(html).toContain('不是可识别的 Windows 快捷方式');
		expect(html).not.toContain('快捷方式</h2>');
	});

	it('有 form 时出现编辑区与系统打开按钮', () => {
		const html = renderBinaryPage({
			...CHROME,
			title: 'a.lnk', kind: 'lnk', subtitle: 's', sections: [], notices: [],
			form: {
				note: '说明',
				fields: [
					{ key: 'targetPath', label: '目标路径', value: 'C:\\a.exe', placeholder: 'p', multiline: false },
					{ key: 'arguments', label: '参数', value: '', placeholder: 'p', multiline: true },
				],
			},
		});
		expect(html).toContain('id="wispkit-binary-form"');
		expect(html).toContain('data-wispkit-binary-action="openSystem"');
		expect(html).toContain('<textarea id="wispkit-binary-field-arguments"');
	});

	it('系统打开按钮在标题区且整页只出现一次', () => {
		const html = renderBinaryPage({
			...CHROME,
			title: 'a.lnk', kind: 'lnk', subtitle: 'C:\\a.pdf',
			sections: [{ title: '快捷方式', rows: [{ label: 'a', value: 'b' }] }],
			notices: [],
			form: { note: 'n', fields: [] },
		});
		expect(html.split('id="wispkit-binary-open-system"').length - 1).toBe(1);
		const headerStart = html.indexOf('wispkit-binary-head');
		const headerEnd = html.indexOf('</header>');
		const buttonAt = html.indexOf('id="wispkit-binary-open-system"');
		expect(buttonAt).toBeGreaterThan(headerStart);
		expect(buttonAt).toBeLessThan(headerEnd);
	});

	it('多个分区共用一个网格容器，没有分区时不渲染空容器', () => {
		const multi = renderBinaryPage({
			...CHROME,
			title: 'a.lnk', kind: 'lnk', subtitle: 's',
			sections: [
				{ title: '快捷方式', rows: [{ label: 'a', value: 'b' }] },
				{ title: '头部字段', rows: [{ label: 'c', value: 'd' }] },
			],
			notices: [],
		});
		expect(multi.split('class="wispkit-binary-sections"').length - 1).toBe(1);
		expect(multi.split('<section class="wispkit-binary-section">').length - 1).toBe(2);

		const none = renderBinaryPage({
			...CHROME, title: 'a.pe', kind: 'pe', subtitle: 's', sections: [], notices: [],
		});
		expect(none).not.toContain('wispkit-binary-sections');
	});
});
