import { transferSchema } from "@/domain/validation";
import { transferResponsibility } from "@/server/continuity";
import { parseBody, route } from "@/server/http";

/** Transfert confirmé d'une responsabilité vers un successeur autorisé. L'autorisation est vérifiée côté serveur. */
export const POST = route({ limit: 20 }, async (req, { deps, principal }) => {
  const body = await parseBody(req, transferSchema);
  return transferResponsibility(deps, principal, body);
});
