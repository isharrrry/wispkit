// Build the VSIX into dist/ (the only release output directory; ignored by git).
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const vsce = join(root, 'node_modules', '@vscode', 'vsce', 'vsce');
const output = join('dist', `wispkit-${version}.vsix`);
mkdirSync(join(root, 'dist'), { recursive: true });

const result = spawnSync(process.execPath, [
	vsce,
	'package',
	'--out', output,
	'--baseContentUrl', 'https://github.com/isharrrry/wispkit/blob/master',
	'--baseImagesUrl', 'https://github.com/isharrrry/wispkit/raw/master',
], { cwd: root, stdio: 'inherit' });
process.exit(result.status ?? 1);
