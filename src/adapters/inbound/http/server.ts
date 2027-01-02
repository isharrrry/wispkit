import * as http from 'node:http';
import { createRouter, type RouterDeps } from './router.js';

export interface RunningServer {
	readonly server: http.Server;
	readonly url: string;
	readonly port: number;
	close(): Promise<void>;
}

/** 启动本地 HTTP 服务（仅回环），返回可观察端口与访问 URL。 */
export function startServer(deps: RouterDeps): Promise<RunningServer> {
	const handler = createRouter(deps);
	const server = http.createServer(handler);
	server.once('close', handler.dispose);
	return new Promise<RunningServer>((resolve, reject) => {
		server.once('error', reject);
		server.listen(deps.config.port, deps.config.host, () => {
			const address = server.address();
			const port = typeof address === 'object' && address !== null ? address.port : deps.config.port;
			const host = deps.config.host === '0.0.0.0' ? '127.0.0.1' : deps.config.host;
			const url = `http://${host}:${port}/?token=${deps.config.token}`;
			resolve({
				server,
				url,
				port,
				close: () => new Promise<void>(resolveClose => server.close(() => resolveClose())),
			});
		});
	});
}

export function shutdown(server: http.Server): Promise<void> {
	return new Promise<void>(resolve => {
		server.close(() => resolve());
	});
}
