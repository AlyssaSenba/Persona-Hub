/** 带 HTTP 状态码的业务错误；顶层 handler 用它决定响应码。 */
export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
