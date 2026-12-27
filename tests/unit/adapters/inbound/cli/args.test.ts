import { describe, expect, it } from 'vitest';
import { parseArgs, UsageError } from '../../../../../src/adapters/inbound/cli/args.js';

describe('parseArgs', () => {
	it('空参数与 --help 返回 help', () => {
		expect(parseArgs([], '/cwd')).toEqual({ kind: 'help' });
		expect(parseArgs(['--help'], '/cwd')).toEqual({ kind: 'help' });
		expect(parseArgs(['-h'], '/cwd')).toEqual({ kind: 'help' });
	});

	it('--version 返回 version', () => {
		expect(parseArgs(['--version'], '/cwd')).toEqual({ kind: 'version' });
		expect(parseArgs(['-V'], '/cwd')).toEqual({ kind: 'version' });
	});

	it('web 默认值', () => {
		expect(parseArgs(['web'], '/cwd')).toEqual({ kind: 'web', root: '/cwd', port: 0, host: '127.0.0.1', open: false, token: undefined });
	});

	it('web 显式选项', () => {
		expect(parseArgs(['web', '--root', '/x', '--port', '8080', '--host', 'localhost', '--open', '--token', 't1'], '/cwd')).toEqual({
			kind: 'web',
			root: '/x',
			port: 8080,
			host: 'localhost',
			open: true,
			token: 't1',
		});
	});

	it('open 与 serve', () => {
		expect(parseArgs(['open', '/f.md'], '/cwd')).toEqual({ kind: 'open', filePath: '/f.md', view: undefined, web: false });
		expect(parseArgs(['open', '/f.md', '--view', 'markdown'], '/cwd')).toEqual({ kind: 'open', filePath: '/f.md', view: 'markdown', web: false });
		expect(parseArgs(['serve', '/d'], '/cwd')).toEqual({ kind: 'serve', target: '/d', view: undefined });
	});

	it('未知子命令抛 UsageError', () => {
		expect(() => parseArgs(['bogus'], '/cwd')).toThrow(UsageError);
	});

	it('非法端口抛 UsageError', () => {
		expect(() => parseArgs(['web', '--port', '99999'], '/cwd')).toThrow(UsageError);
		expect(() => parseArgs(['web', '--port', '-1'], '/cwd')).toThrow(UsageError);
	});

	it('非法 host 抛 UsageError', () => {
		expect(() => parseArgs(['web', '--host', '0.0.0.0'], '/cwd')).toThrow(UsageError);
		expect(() => parseArgs(['web', '--host', 'example.com'], '/cwd')).toThrow(UsageError);
	});

	it('未知选项抛 UsageError', () => {
		expect(() => parseArgs(['web', '--bogus'], '/cwd')).toThrow(UsageError);
	});

	it('open 缺少文件路径抛 UsageError', () => {
		expect(() => parseArgs(['open'], '/cwd')).toThrow(UsageError);
	});
});
