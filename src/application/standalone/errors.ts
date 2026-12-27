export class PathNotAllowedError extends Error {
	public constructor(message: string) {
		super(message);
		this.name = 'PathNotAllowedError';
	}
}

export class FileAccessError extends Error {
	public constructor(message: string) {
		super(message);
		this.name = 'FileAccessError';
	}
}

export class ProcessError extends Error {
	public constructor(message: string) {
		super(message);
		this.name = 'ProcessError';
	}
}

export class ClipboardError extends Error {
	public constructor(message: string) {
		super(message);
		this.name = 'ClipboardError';
	}
}
