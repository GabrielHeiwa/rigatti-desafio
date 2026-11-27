/**
 * Erro de domínio com status HTTP e código estável.
 * Services lançam AppError; o errorHandler converte em resposta JSON padronizada.
 */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const badRequest = (message: string, details?: unknown) =>
  new AppError(400, "BAD_REQUEST", message, details);
export const unauthorized = (message = "Não autenticado") => new AppError(401, "UNAUTHORIZED", message);
export const forbidden = (message = "Sem permissão para esta ação") => new AppError(403, "FORBIDDEN", message);
export const notFound = (message = "Recurso não encontrado") => new AppError(404, "NOT_FOUND", message);
export const conflict = (message: string) => new AppError(409, "CONFLICT", message);
export const serviceUnavailable = (message: string) => new AppError(503, "SERVICE_UNAVAILABLE", message);
