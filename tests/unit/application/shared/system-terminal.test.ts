import { describe, expect, it } from 'vitest';
import { decodeBase64, decodeUtf16Le, encodeUtf16LeBase64 } from '../../../../src/application/shared/bytes.js';
import {
	encodePowerShell,
	planSystemTerminal,
	powerShellLiteral,
	systemTerminalOptions,
	WINDOWS_CWD_ENV,
} from '../../../../src/application/shared/system-terminal.js';

describe('application/shared/system-terminal：新路径直接可用', () => {
	it('encodePowerShell 用纯 bytes helper 生成 UTF-16LE Base64，无需 Buffer', () => {
		const folder = "D:\\Work Space\\项目's $docs%";
		const script = `Set-Location -LiteralPath ${powerShellLiteral(folder)}`;
		const encoded = encodePowerShell(script);
		expect(encoded).toBe(encodeUtf16LeBase64(script));
		expect(encoded).toBe(Buffer.from(script, 'utf16le').toString('base64'));
		expect(decodeUtf16Le(decodeBase64(encoded))).toBe(script);
	});

	it('Windows PowerShell 计划通过 -EncodedCommand 传递脚本', () => {
		const folder = 'C:\\项目 目录';
		const plans = planSystemTerminal('windows-powershell', folder, 'win32');
		expect(plans).toHaveLength(1);
		const args = plans[0]?.args ?? [];
		const encoded = args[args.indexOf('-EncodedCommand') + 1];
		expect(encoded).toBeDefined();
		expect(decodeUtf16Le(decodeBase64(encoded ?? ''))).toBe(`Set-Location -LiteralPath ${powerShellLiteral(folder)}`);
		expect(plans[0]?.windowsVerbatimArguments).toBe(true);
	});

	it('选项与 Linux 启动计划保持原语义', () => {
		expect(systemTerminalOptions('win32').map(option => option.kind)).toEqual([
			'windows-cmd', 'windows-powershell', 'windows-cmd-admin', 'windows-powershell-admin',
		]);
		const plans = planSystemTerminal('linux-terminal', '/tmp/a b', 'linux');
		expect(plans.map(plan => plan.command)).toEqual(['gnome-terminal', 'konsole', 'xfce4-terminal', 'xterm']);
		expect(plans[0]?.args).toEqual(['--working-directory', '/tmp/a b']);
		const cmd = planSystemTerminal('windows-cmd', 'C:\\a b', 'win32')[0];
		expect(cmd?.env?.[WINDOWS_CWD_ENV]).toBe('C:\\a b');
	});
});
