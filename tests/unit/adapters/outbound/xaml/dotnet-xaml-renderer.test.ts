import { describe, expect, it } from 'vitest';
import {
	DotnetXamlRenderer,
	parseRendererOutput,
	type XamlExecOutcome,
	type XamlProcessRunner,
} from '../../../../../src/adapters/outbound/xaml/dotnet-xaml-renderer.js';

function runner(outcome: XamlExecOutcome): { readonly run: XamlProcessRunner; readonly calls: () => string[][] } {
	const calls: string[][] = [];
	return {
		run: (executable, args) => {
			calls.push([executable, ...args]);
			return Promise.resolve(outcome);
		},
		calls: () => calls,
	};
}

describe('parseRendererOutput', () => {
	it('解析成功结果，跳过前面的日志与无关 JSON，取最后一条带 ok 的结果', () => {
		const stdout = [
			'MSBuild version 17.9.0',
			'{"version":"1.2.3"}',
			'{"ok":true,"png":"C:\\\\out\\\\a.png","width":1280,"height":800,"root":"MainWindow","mode":"rootObjectInstance"}',
		].join('\n');
		expect(parseRendererOutput(stdout)).toEqual({
			ok: true,
			pngPath: 'C:\\out\\a.png',
			width: 1280,
			height: 800,
			root: 'MainWindow',
			mode: 'rootObjectInstance',
		});
	});

	it('失败结果带出 error 与 errorType', () => {
		const result = parseRendererOutput('{"ok":false,"error":"Cannot create type","errorType":"XamlParseException"}');
		expect(result.ok).toBe(false);
		expect(result.error).toContain('Cannot create type');
		expect(result.errorType).toBe('XamlParseException');
	});

	it('完全不是 JSON → 失败且可诊断', () => {
		const result = parseRendererOutput('boom: something went wrong');
		expect(result.ok).toBe(false);
		expect(result.error).toContain('没有输出可解析的结果 JSON');
	});

	it('空 stdout → 失败', () => {
		expect(parseRendererOutput('').ok).toBe(false);
		expect(parseRendererOutput('   \n\t\n').ok).toBe(false);
	});

	it('非法 JSON 行被跳过，报告成功但缺 png 视为失败', () => {
		expect(parseRendererOutput(['{ not json', '{"ok":true,"png":"x.png"}'].join('\n')).pngPath).toBe('x.png');
		expect(parseRendererOutput('{"ok":true,"width":10}').ok).toBe(false);
	});

	it('最后一行是无关 JSON 对象（如版本信息）时，继续往前找真正的结果', () => {
		const stdout = [
			'{"ok":true,"png":"C:/out/a.png","width":1280,"height":800}',
			'{"version":"1.7.0","commit":"abc123"}',
		].join('\n');
		expect(parseRendererOutput(stdout)).toMatchObject({ ok: true, pngPath: 'C:/out/a.png', width: 1280 });
	});
});

describe('DotnetXamlRenderer（注入 fake exec）', () => {
	it('进程正常退出且给出成功 JSON → ok:true，并携带程序集参数', async () => {
		const spy = runner({ error: null, stdout: '{"ok":true,"png":"a.png"}', stderr: '' });
		const result = await new DotnetXamlRenderer('renderer.exe', spy.run).render({
			xamlPath: 'in.xaml',
			pngPath: 'a.png',
			extraAssemblies: ['App.dll'],
		});
		expect(result).toMatchObject({ ok: true, pngPath: 'a.png' });
		expect(spy.calls()).toEqual([['renderer.exe', 'render', 'in.xaml', 'a.png', '--json', '--assembly', 'App.dll']]);
	});

	it('非零退出 → 失败，error 里带退出码与渲染器自报原因', async () => {
		const spy = runner({
			error: { message: 'Command failed', code: 1 },
			stdout: '{"ok":false,"error":"Cannot create unknown type","errorType":"XamlParseException"}',
			stderr: '',
		});
		const result = await new DotnetXamlRenderer('renderer.exe', spy.run).render({
			xamlPath: 'in.xaml', pngPath: 'a.png', extraAssemblies: [],
		});
		expect(result.ok).toBe(false);
		expect(result.error).toContain('退出码 1');
		expect(result.error).toContain('Cannot create unknown type');
		expect(result.errorType).toBe('XamlParseException');
	});

	it('超时 / 进程被终止 → 失败，error 提示超时', async () => {
		const spy = runner({
			error: { message: 'ETIMEDOUT', killed: true, signal: 'SIGTERM' },
			stdout: '',
			stderr: '',
		});
		const result = await new DotnetXamlRenderer('renderer.exe', spy.run).render({
			xamlPath: 'in.xaml', pngPath: 'a.png', extraAssemblies: [],
		});
		expect(result.ok).toBe(false);
		expect(result.error).toContain('渲染超时');
	});

	it('找不到可执行文件（ENOENT）→ 失败且提示路径', async () => {
		const spy = runner({ error: { message: 'spawn ENOENT', code: 'ENOENT' }, stdout: '', stderr: '' });
		const result = await new DotnetXamlRenderer('missing.exe', spy.run).render({
			xamlPath: 'in.xaml', pngPath: 'a.png', extraAssemblies: [],
		});
		expect(result.ok).toBe(false);
		expect(result.error).toContain('找不到渲染器可执行文件：missing.exe');
	});
});
