import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ spawn: vi.fn() }));
vi.mock('node:child_process', () => ({ spawn: mocks.spawn }));

import { launchSystemTerminal } from '../../../../../src/adapters/outbound/system/system-terminal-launcher.js';

type Handler = (arg: unknown) => void;

function childWithHandlers() {
	const handlers = new Map<string, Handler>();
	const child = {
		once(name: string, handler: Handler) {
			handlers.set(name, handler);
			return child;
		},
		unref() { /* 终端窗口由子进程接管 */ },
		stderr: { on() { /* 忽略 */ } },
	};
	return { child, handlers };
}

describe('system-terminal-launcher 启动', () => {
	it('平台与终端类型不匹配时返回可读错误，且不 spawn', async () => {
		const outcome = await launchSystemTerminal('windows-cmd', '/x', 'darwin');
		expect(outcome).toEqual({ ok: false, message: '当前平台不支持这种系统终端。' });
		expect(mocks.spawn).not.toHaveBeenCalled();
	});

	it('非提权终端 spawn 成功后返回 ok', async () => {
		mocks.spawn.mockImplementation(() => {
			const { child, handlers } = childWithHandlers();
			queueMicrotask(() => handlers.get('spawn')?.({}));
			return child;
		});
		const outcome = await launchSystemTerminal('windows-cmd', 'D:\\x', 'win32');
		expect(outcome).toEqual({ ok: true });
		expect(mocks.spawn).toHaveBeenCalled();
	});

	it('Linux 候选全部 ENOENT 时给出含候选的回退消息', async () => {
		mocks.spawn.mockImplementation(() => {
			const { child, handlers } = childWithHandlers();
			queueMicrotask(() => handlers.get('error')?.({ code: 'ENOENT' }));
			return child;
		});
		const outcome = await launchSystemTerminal('linux-terminal', '/x', 'linux');
		expect(outcome.ok).toBe(false);
		if (!outcome.ok) {
			expect(outcome.message).toContain('没有找到可用的系统终端');
			expect(outcome.message).toContain('gnome-terminal');
		}
	});
});
