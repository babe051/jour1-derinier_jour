import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getDeps } from "@/server/deps";
import { errorResponse } from "@/server/http";
import { forbidden } from "@/server/errors";
import { runWorkerTick } from "@/server/worker";

/** Déclenché par Cloud Scheduler / cron avec l'en-tête x-worker-secret. Désactivé si WORKER_SECRET est vide. */
export async function POST(req: NextRequest) {
  try {
    const secret = process.env.WORKER_SECRET || "";
    const given = req.headers.get("x-worker-secret") || "";
    const a = Buffer.from(secret);
    const b = Buffer.from(given);
    if (!secret || a.length !== b.length || !timingSafeEqual(a, b)) throw forbidden("Secret du worker invalide.");
    return NextResponse.json({ ok: true, data: await runWorkerTick(await getDeps()) });
  } catch (e) {
    return errorResponse(e);
  }
}
