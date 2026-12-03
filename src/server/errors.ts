export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code: string = "error",
  ) {
    super(message);
  }
}
export const badRequest = (m: string) => new HttpError(400, m, "bad_request");
export const unauthorized = (m = "Connexion requise.") => new HttpError(401, m, "unauthenticated");
export const forbidden = (m = "Action non autorisée.") => new HttpError(403, m, "forbidden");
export const notFound = (m = "Introuvable.") => new HttpError(404, m, "not_found");
export const conflict = (m: string) => new HttpError(409, m, "conflict");
export const tooMany = (m = "Trop de requêtes, réessayez dans un instant.") => new HttpError(429, m, "rate_limited");
