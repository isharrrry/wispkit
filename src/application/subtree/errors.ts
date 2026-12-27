/** 子树浏览的业务异常：只带消息，不带 HTTP 状态 / 退出码 / 宿主类型。 */
export class SubtreeError extends Error {
	public constructor(message: string) {
		super(message);
		this.name = 'SubtreeError';
	}
}
