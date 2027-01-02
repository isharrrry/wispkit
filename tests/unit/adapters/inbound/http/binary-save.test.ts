import { describe, expect, it, vi } from 'vitest';
import { createPosixPathOps } from '../../../../../src/application/shared/path-ops.js';
import type { ShortcutEdits, ShortcutWriter } from '../../../../../src/application/shell-link/index.js';
import { GuardPath, ResolveView, type StandaloneRuntime, type SystemOpener } from '../../../../../src/application/standalone/index.js';
import { handleMessage, type MessageState } from '../../../../../src/adapters/inbound/http/handlers/message.js';
import type { HttpContext, HttpResponse } from '../../../../../src/adapters/inbound/http/types.js';

function bodyText(res: HttpResponse): string {
	return new TextDecoder().decode(res.body);
}

/** 最小有效 Shell Link：76 字节 header，LinkFlags=0（无额外结构）。 */
function minimalLnk(): Uint8Array {
	const header = new Uint8Array(76);
	const view = new DataView(header.buffer);
	view.setUint32(0, 0x4c, true); // HeaderSize
	const clsid = [0x01, 0x14, 0x02, 0x00, 0x00, 0x00, 0x00, 0x00, 0xc0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46];
	clsid.forEach((byte, index) => { header[4 + index] = byte; });
	view.setUint32(20, 0, true); // LinkFlags
	view.setUint32(60, 1, true); // ShowCommand
	return header;
}

function makeRuntime(platform: NodeJS.Platform, bytes: Uint8Array, writer: ShortcutWriter): StandaloneRuntime {
	const fileSystem = {
		readFile: vi.fn(async () => bytes),
		readText: vi.fn(async () => ''),
		readDirectory: vi.fn(async () => []),
		stat: vi.fn(async () => ({ size: bytes.length, mtimeMs: 0, isDirectory: false })),
		writeFile: vi.fn(async () => {}),
		rename: vi.fn(async () => {}),
		delete: vi.fn(async () => {}),
		copy: vi.fn(async () => {}),
		realpath: vi.fn(async (p: string) => p),
		createDirectory: vi.fn(async () => {}),
		exists: vi.fn(async () => true),
	};
	const systemOpener: SystemOpener = { openPath: vi.fn(async () => {}) };
	return {
		fileSystem,
		processRunner: { exec: vi.fn(async () => ({ ok: true, code: 0, stdout: '', stderr: '' })) },
		systemOpener,
		clipboard: { writeText: vi.fn(async () => {}) },
		shortcutWriter: writer,
		pathOps: createPosixPathOps('/'),
		resolveView: new ResolveView(),
		guardPath: new GuardPath(createPosixPathOps('/')),
		listStorage: { execute: vi.fn(async () => ({ devices: [] })) } as never,
	};
}

function makeCtx(runtime: StandaloneRuntime, platform: NodeJS.Platform, root: string): HttpContext {
	return {
		method: 'POST',
		url: new URL('http://127.0.0.1/api/message'),
		headers: {},
		query: new URLSearchParams(),
		runtime,
		config: { platform, host: '127.0.0.1', port: 0, root, token: 't', open: false, mediaRoot: '/media' },
		realRoot: root,
		roots: [root],
	};
}

describe('wispkit.binary.save', () => {
	it('非 Windows 返回明确错误', async () => {
		const runtime = makeRuntime('linux', minimalLnk(), { rewrite: vi.fn(async () => {}) });
		const res = await handleMessage(makeCtx(runtime, 'linux', '/root'), { type: 'wispkit.binary.save', path: '/root/a.lnk', fields: { targetPath: 'x' } }, {} as MessageState);
		expect(bodyText(res)).toContain('只有 Windows');
	});

	it('越界路径被拒绝', async () => {
		const runtime = makeRuntime('win32', minimalLnk(), { rewrite: vi.fn(async () => {}) });
		const res = await handleMessage(makeCtx(runtime, 'win32', '/root'), { type: 'wispkit.binary.save', path: '/etc/a.lnk', fields: { targetPath: 'x' } }, {} as MessageState);
		expect(bodyText(res)).toContain('不在允许的根目录');
	});

	it('坏字节解析失败返回错误', async () => {
		const runtime = makeRuntime('win32', new Uint8Array([1, 2, 3]), { rewrite: vi.fn(async () => {}) });
		const res = await handleMessage(makeCtx(runtime, 'win32', '/root'), { type: 'wispkit.binary.save', path: '/root/a.lnk', fields: { targetPath: 'x' } }, {} as MessageState);
		expect(bodyText(res)).toContain('无法读取现有快捷方式');
	});

	it('成功：writer 收到目标路径改动', async () => {
		const rewrite = vi.fn(async (_path: string, _edits: ShortcutEdits) => {});
		const runtime = makeRuntime('win32', minimalLnk(), { rewrite });
		const res = await handleMessage(makeCtx(runtime, 'win32', '/root'), { type: 'wispkit.binary.save', path: '/root/a.lnk', fields: { targetPath: 'C:\\x.exe', arguments: '', workingDirectory: '', description: '' } }, {} as MessageState);
		expect(bodyText(res)).toContain('已保存');
		expect(rewrite).toHaveBeenCalledTimes(1);
		const edits = rewrite.mock.calls[0]?.[1] as ShortcutEdits | undefined;
		expect(edits?.targetPath).toBe('C:\\x.exe');
	});

	it('无改动返回 info（fields 与原值一致）', async () => {
		const rewrite = vi.fn(async () => {});
		const runtime = makeRuntime('win32', minimalLnk(), { rewrite });
		const res = await handleMessage(makeCtx(runtime, 'win32', '/root'), { type: 'wispkit.binary.save', path: '/root/a.lnk', fields: { targetPath: '', arguments: '', workingDirectory: '', description: '' } }, {} as MessageState);
		expect(bodyText(res)).toContain('没有需要保存的改动');
		expect(rewrite).not.toHaveBeenCalled();
	});
});
