import { ApiError } from "@/lib/api";

export function errMsg(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error && e.message) return e.message;
  return "Une erreur inattendue est survenue. Réessayez.";
}
