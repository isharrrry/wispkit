import { createServer } from 'node:http';
import { integrationSessions, type OpenOptions } from '../adapters/inbound/http/integrations.js';
export { convertIntegration } from '../adapters/inbound/http/integrations.js';

/** VS Code owns a loopback listener per webview; no workspace-wide file API or cookies. */
export async function openIntegration(options: OpenOptions): Promise<{ url: string; dispose(): void }> {
	const sessions = integrationSessions(true);
	const route = await sessions.open(options);
	let host = '';
	const server = createServer(async (req, res) => {
		try {
			if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== `http://${host}`)) {
				res.writeHead(403).end();
				return;
			}
			await sessions.dispatch(req, res, new URL(req.url ?? '/', `http://${host}`), [options.root]);
		} catch (error) {
			if (res.headersSent) { res.destroy(); return; }
			res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
			res.end(error instanceof Error ? error.message : String(error));
		}
	});
	const dispose = () => {
		server.close();
		server.closeAllConnections();
		sessions.dispose();
	};
	try {
		await new Promise<void>((resolve, reject) => {
			server.once('error', reject);
			server.listen(0, '127.0.0.1', resolve);
		});
		const address = server.address();
		if (!address || typeof address === 'string') { throw new Error('无法启动文件视图'); }
		host = `127.0.0.1:${address.port}`;
		return { url: `http://${host}${route}`, dispose };
	} catch (error) {
		dispose();
		throw error;
	}
}
