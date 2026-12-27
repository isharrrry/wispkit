import { describe, expect, it, vi } from 'vitest';
import { BinaryPresenter, MAX_BINARY_BYTES } from '../../../../../../src/adapters/inbound/vscode/binary-view/binary-presenter.js';
import type {
	BinaryFileGateway,
	BinaryPathProbe,
	ShellLinkSettings,
	ShortcutWriter,
	SystemOpener,
} from '../../../../../../src/application/shell-link/index.js';

const CLSID = [0x01, 0x14, 0x02, 0x00, 0x00, 0x00, 0x00, 0x00, 0xc0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46];

function cstr(text: string): Buffer {
	return Buffer.from(`${text}\0`, 'latin1');
}

function buildVolumeId(serial: number, label: string): Buffer {
	const labelBytes = cstr(label);
	const out = Buffer.alloc(0x10 + labelBytes.length);
	out.writeUInt32LE(out.length, 0);
	out.writeUInt32LE(3, 4);
	out.writeUInt32LE(serial >>> 0, 8);
	out.writeUInt32LE(0x10, 12);
	labelBytes.copy(out, 0x10);
	return out;
}

/** 拼一个只含 Header + ANSI LinkInfo 的最小 .lnk，targetPath 可解析出来。 */
function makeLnk(targetPath: string): Uint8Array {
	const header = Buffer.alloc(0x4c);
	header.writeUInt32LE(0x4c, 0);
	Buffer.from(CLSID).copy(header, 4);
	header.writeUInt32LE(0x2, 20); // FLAG_HAS_LINK_INFO
	header.writeUInt32LE(0x20, 24);

	const volume = buildVolumeId(0x1a2b3c4d, 'DATA');
	const base = cstr(targetPath);
	const headerSize = 0x1c;
	const volumeIdOffset = headerSize;
	const localBasePathOffset = volumeIdOffset + volume.length;
	const size = localBasePathOffset + base.length;

	const head = Buffer.alloc(headerSize);
	head.writeUInt32LE(size, 0);
	head.writeUInt32LE(headerSize, 4);
	head.writeUInt32LE(1, 8);
	head.writeUInt32LE(volumeIdOffset, 12);
	head.writeUInt32LE(localBasePathOffset, 16);
	head.writeUInt32LE(0, 20);
	head.writeUInt32LE(0, 24); // 无后缀

	return Buffer.concat([header, head, volume, base]);
}

const SETTINGS: ShellLinkSettings = {
	openBehavior: 'system',
	folderTarget: 'subtree',
	allowEdit: true,
	executableOpenBehavior: 'system',
};

function fakeGateway(lnk: Uint8Array): BinaryFileGateway {
	return {
		read: vi.fn(async () => lnk),
		stat: vi.fn(async () => ({ size: lnk.length, isDirectory: false })),
		probe: vi.fn(async (): Promise<BinaryPathProbe> => ({ exists: true, isDirectory: false })),
	};
}

function presenter(overrides: {
	platform?: NodeJS.Platform;
	systemOpener?: SystemOpener;
	shortcutWriter?: ShortcutWriter;
	fileGateway?: BinaryFileGateway;
} = {}): BinaryPresenter {
	return new BinaryPresenter({
		platform: overrides.platform ?? 'win32',
		settings: SETTINGS,
		systemOpener: overrides.systemOpener ?? { openWithSystem: vi.fn(async () => undefined) },
		shortcutWriter: overrides.shortcutWriter ?? { rewrite: vi.fn(async () => undefined) },
		fileGateway: overrides.fileGateway ?? fakeGateway(makeLnk('C:\\a\\b.exe')),
	});
}

describe('BinaryPresenter（.lnk/.exe 属性页核心，fake 注入）', () => {
	it('openWithSystem 委托给 SystemOpener 端口', async () => {
		const openWithSystem = vi.fn(async () => undefined);
		const p = presenter({ systemOpener: { openWithSystem } });
		await p.openWithSystem('D:\\x.lnk');
		expect(openWithSystem).toHaveBeenCalledWith('D:\\x.lnk');
	});

	it('buildPage 读取并解析 lnk 后渲染出属性页', async () => {
		const p = presenter();
		const html = await p.buildPage('lnk', 'C:\\a\\b.lnk', {
			title: 'b.lnk',
			nonce: 'n',
			csp: "default-src 'none'",
			runtimeScript: 'rs.js',
			runtimeStyle: 'rs.css',
		});
		expect(html).toContain('b.lnk');
		expect(html).toContain('data-kind="lnk"');
		expect(html).toContain('wispkit-binary-sections');
	});

	it('buildPage 读取失败时渲染错误页', async () => {
		const p = presenter({ fileGateway: { read: vi.fn(async () => { throw new Error('EACCES'); }), stat: vi.fn(async () => ({ size: 1, isDirectory: false })), probe: vi.fn(async () => ({ exists: false, isDirectory: false })) } });
		const html = await p.buildPage('lnk', 'C:\\a\\b.lnk', {
			title: 'b.lnk', nonce: 'n', csp: '', runtimeScript: 'rs.js', runtimeStyle: 'rs.css',
		});
		expect(html).toContain('无法读取');
		expect(html).toContain('EACCES');
		expect(html).not.toContain('wispkit-binary-sections');
	});

	it('buildPage 解析失败（不是 lnk）时给出明确提示', async () => {
		const p = presenter({ fileGateway: fakeGateway(new Uint8Array([1, 2, 3, 4])) });
		const html = await p.buildPage('lnk', 'C:\\a\\b.lnk', {
			title: 'b.lnk', nonce: 'n', csp: '', runtimeScript: 'rs.js', runtimeStyle: 'rs.css',
		});
		expect(html).toContain('不是可识别的 Windows 快捷方式');
	});

	it('buildPage 超过解析上限时拒绝读取', async () => {
		const p = presenter({ fileGateway: { read: vi.fn(async () => new Uint8Array(0)), stat: vi.fn(async () => ({ size: MAX_BINARY_BYTES + 1, isDirectory: false })), probe: vi.fn(async () => ({ exists: false, isDirectory: false })) } });
		const html = await p.buildPage('lnk', 'C:\\a\\big.lnk', {
			title: 'big.lnk', nonce: 'n', csp: '', runtimeScript: 'rs.js', runtimeStyle: 'rs.css',
		});
		expect(html).toContain('文件太大');
		expect(html).toContain('解析上限');
	});

	it('saveShortcut 非 Windows 平台直接拒绝', async () => {
		const p = presenter({ platform: 'linux' });
		const result = await p.saveShortcut('C:\\a\\b.lnk', { targetPath: '', arguments: '', workingDirectory: '', description: '' });
		expect(result.level).toBe('error');
		expect(result.text).toContain('只有 Windows 能改写快捷方式');
	});

	it('saveShortcut 成功时写回 diff 出的字段并返回成功文案', async () => {
		const rewrite = vi.fn(async () => undefined);
		const p = presenter({ shortcutWriter: { rewrite } });
		const result = await p.saveShortcut('C:\\a\\b.lnk', { targetPath: 'C:\\new.exe', arguments: '', workingDirectory: '', description: '' });
		expect(result.level).toBe('ok');
		expect(result.text).toContain('已保存');
		expect(rewrite).toHaveBeenCalledOnce();
		const args = rewrite.mock.calls[0] as unknown as [string, { targetPath?: string }];
		expect(args[0]).toBe('C:\\a\\b.lnk');
		expect(args[1].targetPath).toBe('C:\\new.exe');
	});

	it('saveShortcut 没有改动时返回 info，不调用 writer', async () => {
		const rewrite = vi.fn(async () => undefined);
		const p = presenter({ shortcutWriter: { rewrite } });
		const result = await p.saveShortcut('C:\\a\\b.lnk', { targetPath: 'C:\\a\\b.exe', arguments: '', workingDirectory: '', description: '' });
		expect(result.level).toBe('info');
		expect(result.text).toContain('没有需要保存的改动');
		expect(rewrite).not.toHaveBeenCalled();
	});

	it('saveShortcut writer 抛错时返回错误文案而不抛异常', async () => {
		const p = presenter({ shortcutWriter: { rewrite: vi.fn(async () => { throw new Error('access denied'); }) } });
		const result = await p.saveShortcut('C:\\a\\b.lnk', { targetPath: 'C:\\new.exe', arguments: '', workingDirectory: '', description: '' });
		expect(result.level).toBe('error');
		expect(result.text).toContain('保存失败');
		expect(result.text).toContain('access denied');
	});
});
