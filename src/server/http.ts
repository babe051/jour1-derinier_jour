import { NextResponse, type NextRequest } from "next/server";
import type { ZodType } from "zod";
import type { Principal } from "@/domain/roles";
import { formatZodError } from "@/domain/validation";
import { principalFromToken } from "./auth";
import { getDeps, type Deps } from "./deps";
import { HttpError, badRequest, tooMany, unauthorized } from "./errors";

/** Limiteur en mémoire (par instance) : protection d'abus de premier niveau ; l'unicité reste garantie en base. */
const buckets = new Map<string, number[]>();
export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): void {
  const arr = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (arr.length >= limit) throw tooMany();
  arr.push(now);
  buckets.set(key, arr);
  if (buckets.size > 5000) buckets.clear();
}

export function bearer(req: NextRequest): string {
  const h = req.headers.get("authorization") ?? "";
  const m = /^Bearer (.+)$/.exec(h);
  if (!m) throw unauthorized();
  return m[1]!;
}

export async function parseBody<T>(req: NextRequest, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw badRequest("Corps JSON invalide.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw badRequest(formatZodError(parsed.error));
  return parsed.data;
}

export interface Ctx {
  deps: Deps;
  principal: Principal;
}

export function route<P = Record<string, string>>(
  opts: { limit?: number },
  handler: (req: NextRequest, ctx: Ctx, params: P) => Promise<unknown>,
) {
  return async (req: NextRequest, { params }: { params: Promise<P> }): Promise<NextResponse> => {
    try {
      const deps = await getDeps();
      const principal = await principalFromToken(deps, bearer(req));
      rateLimit(`${principal.uid}:${req.method}:${new URL(req.url).pathname}`, opts.limit ?? 30, 60_000);
      const data = await handler(req, { deps, principal }, await params);
      return NextResponse.json({ ok: true, data: data ?? null });
    } catch (e) {
      return errorResponse(e);
    }
  };
}

export function errorResponse(e: unknown): NextResponse {
  if (e instanceof HttpError) return NextResponse.json({ ok: false, error: e.message, code: e.code }, { status: e.status });
  console.error("[api] erreur interne", (e as Error)?.message);
  return NextResponse.json({ ok: false, error: "Erreur interne.", code: "internal" }, { status: 500 });
}
