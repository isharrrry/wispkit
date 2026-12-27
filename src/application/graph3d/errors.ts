/** 3D 图业务包的领域异常。 */
export class Graph3dError extends Error {
	public constructor(message: string) {
		super(message);
		this.name = 'Graph3dError';
	}
}
