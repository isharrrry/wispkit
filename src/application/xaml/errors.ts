export class XamlRenderError extends Error {
	public constructor(message: string) {
		super(message);
		this.name = 'XamlRenderError';
	}
}
