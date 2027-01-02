import { createHash, randomInt } from 'node:crypto';
import { accessSync, constants, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, isAbsolute, relative, resolve, sep } from 'node:path';
import { TreeApplication } from '../../submodules/tree.md/backends/node/src/application/tree/index.ts';
import { FileSystemDocumentRepository } from '../../submodules/tree.md/backends/node/src/adapters/outbound/filesystem/index.ts';
import { handlePutFile } from '../../submodules/tree.md/backends/node/src/adapters/inbound/http/routes/file.ts';
import { HttpError, sendMappedError } from '../../submodules/tree.md/backends/node/src/adapters/inbound/http/errors.ts';
import { sendJson, sendMethodNotAllowed } from '../../submodules/tree.md/backends/node/src/adapters/inbound/http/response.ts';

const page = readFileSync(new URL('./treemd.html', import.meta.url), 'utf8');
const scripts = Array.from(page.matchAll(/<script>([\s\S]*?)<\/script>/g), ([, text]) =>
	`'sha256-${createHash('sha256').update(text.replace(/\r\n?/g, '\n')).digest('base64')}'`);
const policy = `default-src 'none'; script-src ${scripts.join(' ')}; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'self'; base-uri 'none'; form-action 'none'`;

function inside(root, target) {
	const part = relative(root, target);
	return part !== '..' && !part.startsWith(`..${sep}`) && !isAbsolute(part);
}

// The host owns authentication and routing. Pin the canonical document, never
// resolve client-supplied paths, and check it again after reading the PUT body
// and at the repository's compare-and-swap boundary.
export async function createSession({ filePath, root, readOnly = true }) {
	const base = realpathSync.native(root);
	const abs = realpathSync.native(resolve(root, filePath));
	const denied = () => new HttpError(403, 'E_FORBIDDEN', 'TreeMD 文件不在授权范围内');
	if (!inside(base, abs) || !/\.tree\.md$/i.test(abs) || !/\.tree\.md$/i.test(filePath)) throw denied();
	let disposed = false;
	function guard(write = false) {
		if (disposed) throw new HttpError(410, 'E_CLOSED', 'TreeMD 会话已关闭');
		if (realpathSync.native(abs) !== abs) throw denied();
		const stat = statSync(abs);
		if (!stat.isFile() || stat.nlink !== 1) throw denied();
		if (stat.size > 64 * 1024 * 1024) throw new HttpError(413, 'E_TOO_LARGE', 'TreeMD 文件超过 64 MiB');
		if (write) {
			if (readOnly !== false || !(stat.mode & 0o222)) throw denied();
			accessSync(abs, constants.W_OK);
		}
	}
	guard();
	const storage = new FileSystemDocumentRepository();
	const tree = new TreeApplication({
		repository: {
			read() { guard(); return storage.read(abs); },
			write(_path, content, revision) { guard(true); return storage.write(abs, content, revision); },
		},
		runtime: { randomInt, clock: { nowEpochSeconds: () => Math.floor(Date.now() / 1000), nowDate: () => new Date() } },
	});
	const fileName = basename(abs);
	async function handle(req, res, relativeUrl) {
		try {
			guard();
			const route = relativeUrl.split('?', 1)[0];
			if (route === '/') {
				if (req.method !== 'GET') return sendMethodNotAllowed(res, 'GET', {});
				res.writeHead(200, {
					'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
					'Content-Security-Policy': policy, 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
				});
				return res.end(page);
			}
			if (route !== '/api/file') throw new HttpError(404, 'E_NOT_FOUND', '未知 TreeMD 接口');
			if (req.method === 'GET') {
				const { content, hash, mtime } = tree.inspectDocument(abs);
				return sendJson(res, 200, { ok: true, content, hash, mtime, path: fileName, fileName, readOnly }, {});
			}
			if (req.method !== 'PUT') return sendMethodNotAllowed(res, 'GET, PUT', {});
			if (req.headers['sec-fetch-site'] === 'cross-site') throw denied();
			await handlePutFile(req, res, { tree, abs, fileName, readOnly, cors: null });
		} catch (error) {
			if (sendMappedError(res, error, {})) return;
			const status = { ENOENT: 404, ENOTDIR: 404, EPERM: 403, EACCES: 403 }[error.code] ?? 500;
			sendJson(res, status, { ok: false, code: 'E_IO', message: 'TreeMD 文件不可用' }, {});
		}
	}
	return { handle, dispose() { disposed = true; } };
}
