/** 资源树域的业务异常。 */
export class ResourceTreeError extends Error {
	public constructor(message: string) {
		super(message);
		this.name = 'ResourceTreeError';
	}
}
