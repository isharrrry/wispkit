import {
	ClipboardError,
	FileAccessError,
	PathNotAllowedError,
	ProcessError,
} from '../../../application/standalone/index.js';
import { UsageError } from '../cli/args.js';
import { jsonResponse } from './types.js';

/** 业务异常不带 HTTP 状态码，统一在这里映射成 4xx / 5xx 响应。 */
export function presentError(error: unknown) {
	if (error instanceof PathNotAllowedError) {
		return jsonResponse(403, { error: error.message });
	}
	if (error instanceof FileAccessError) {
		return jsonResponse(404, { error: error.message });
	}
	if (error instanceof UsageError) {
		return jsonResponse(400, { error: error.message });
	}
	if (error instanceof ProcessError || error instanceof ClipboardError) {
		return jsonResponse(500, { error: error.message });
	}
	const message = error instanceof Error ? error.message : String(error);
	return jsonResponse(500, { error: message });
}
