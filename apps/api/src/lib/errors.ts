/** Errors that are safe to show to clients. Anything else becomes a generic 500. */
export class AppError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string, public readonly detail?: unknown) {
    super(message);
  }
}
export const badRequest = (code: string, msg: string, detail?: unknown) => new AppError(400, code, msg, detail);
export const unauthorized = (msg = "Authentication required") => new AppError(401, "UNAUTHORIZED", msg);
export const forbidden = (msg = "Not allowed") => new AppError(403, "FORBIDDEN", msg);
export const notFound = (what = "Resource") => new AppError(404, "NOT_FOUND", `${what} not found`);
export const conflict = (code: string, msg: string) => new AppError(409, code, msg);
export const unprocessable = (code: string, msg: string, detail?: unknown) => new AppError(422, code, msg, detail);
