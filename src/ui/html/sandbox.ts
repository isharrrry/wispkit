import { escapeAttribute, escapeHtml } from '../shared/html.js';

/**
 * Standalone HTML sandbox host (used when `WISPKIT_SANDBOX_HTML=1`, e.g. the
 * Android wrapper).
 *
 * The user's HTML is inlined (CSS/JS/images become data: URLs) and loaded into
 * an opaque-origin `srcdoc` iframe without `allow-same-origin`. It can run its
 * own scripts, but cannot read the Wispkit cookie or call the Wispkit HTTP API
 * as the app origin. The parent page keeps only a same-origin message bridge;
 * link clicks are resolved by the existing `/api/message` `wispkit.openLink`
 * handler so relative file links keep working in-app.
 *
 * The parent CSP deliberately allows inline scripts/styles because every
 * srcdoc document inherits its parent's CSP. The parent DOM contains no
 * untrusted markup: the HTML payload sits in an inert application/json block
 * and the only script is this module's fixed bootstrap.
 */
export interface SandboxedHtmlPageOptions {
	readonly title: string;
	readonly language: string;
	readonly html: string;
	readonly basePath: string;
	readonly pagePath: string;
	/** Query string (`?lang=zh-CN&theme=dark`) for the in-app message bridge. */
	readonly messageQuery: string;
}

function jsonForScript(value: string): string {
	return JSON.stringify(value).replace(/</g, '\\u003c');
}

export function renderSandboxedHtmlPage(options: SandboxedHtmlPageOptions): string {
	const title = escapeHtml(options.title);
	const language = escapeAttribute(options.language);
	const payload = jsonForScript(options.html);
	const base = jsonForScript(options.basePath);
	const pagePath = jsonForScript(options.pagePath);
	const messageQuery = jsonForScript(options.messageQuery);
	return `<!DOCTYPE html>
<html lang="${language}" data-theme="auto">
<head>
	<meta charset="UTF-8">
	<meta name="viewport" content="width=device-width, initial-scale=1.0">
	<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' data: https: http: 'self'; style-src 'unsafe-inline' data: https: http: 'self'; img-src 'self' data: blob: https: http:; media-src 'self' data: blob: https: http:; font-src 'self' data: https: http:; connect-src 'self' https: http:; frame-src 'none'; object-src 'none'; form-action 'self' https: http:; base-uri 'none';">
	<title>${title}</title>
	<link rel="icon" href="data:,">
	<style>
		html, body { width: 100%; height: 100%; margin: 0; padding: 0; overflow: hidden; background: #fff; }
		#wispkit-html-frame { display: block; width: 100%; height: 100%; border: 0; background: transparent; }
	</style>
</head>
<body>
	<iframe id="wispkit-html-frame" title="${title}" sandbox="allow-scripts allow-forms allow-modals allow-popups allow-downloads" referrerpolicy="no-referrer"></iframe>
	<script type="application/json" id="wispkit-sandbox-payload">${payload}</script>
	<script>
	(function () {
		var frame = document.getElementById('wispkit-html-frame');
		var payload = document.getElementById('wispkit-sandbox-payload');
		var base = ${base};
		var pagePath = ${pagePath};
		var messageQuery = ${messageQuery};
		if (!frame || !payload) return;
		frame.srcdoc = JSON.parse(payload.textContent || '""');
		window.addEventListener('message', function (event) {
			if (event.source !== frame.contentWindow) return;
			var data = event.data || {};
			if (data.source !== 'wispkit-dsh' || data.type !== 'openLink') return;
			var href = typeof data.href === 'string' ? data.href.trim() : '';
			if (!href || href.charAt(0) === '#') return;
			if (/^(javascript|data|blob|about|vbscript):/i.test(href)) return;
			if (/^(https?|mailto|tel):/i.test(href)) {
				window.location.href = href;
				return;
			}
			// Relative/file links are resolved by Wispkit against the real HTML
			// document path. Never trust a path constructed inside the sandbox.
			fetch(base + '/api/message' + messageQuery, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ type: 'wispkit.openLink', href: href, path: pagePath })
			}).then(function (response) { return response.json(); }).then(function (reply) {
				if (reply && typeof reply.navigate === 'string' && reply.navigate) {
					window.location.href = reply.navigate;
				}
			}).catch(function () {});
		}, false);
	})();
	</script>
</body>
</html>`;
}
