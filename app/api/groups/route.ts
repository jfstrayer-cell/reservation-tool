import { NextRequest } from "next/server";
import { createGroupRequest, validateGroupRequest } from "../../../src/groups";
import { enabledJobKinds } from "../../../src/jobs";
import { getPool, getRestaurant, todayIn } from "../../../src/server/context";
import { followUpNow } from "../../../src/server/groupFollowUp";
import { fail, json } from "../../../src/server/http";

// Public: anyone can send a group request. Light protections against spam.
const recent = new Map<string, number[]>();

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  const now = Date.now();
  const hits = (recent.get(ip) ?? []).filter((t) => now - t < 3_600_000);
  const body = await req.json().catch(() => null);
  const en = !!body && typeof body === "object" && (body as Record<string, unknown>).language === "en";
  if (hits.length >= 5)
    return fail(429, "too_many", en ? "Too many requests sent. Please try again later or write to us at info@lesoiseaux.ca." : "Trop de demandes envoyées. Réessayez plus tard ou écrivez-nous à info@lesoiseaux.ca.");

  if (!body || typeof body !== "object") return fail(400, "bad_request", "Requête invalide / Invalid request");
  if (typeof body.website === "string" && body.website.trim()) return json({ ok: true }); // honeypot: silently ignore bots

  try {
    const r = await getRestaurant();
    const zone = r.config.restaurant.timeZone;
    const result = validateGroupRequest(body, { today: todayIn(zone), zone });
    if (!result.ok || !result.value) return json({ ok: false, errors: result.errors }, 400);
    hits.push(now);
    recent.set(ip, hits);
    const created = await createGroupRequest(getPool(), r.id, result.value, "formulaire web", enabledJobKinds());
    await followUpNow(getPool(), zone, created.id);
    return json({ ok: true, reference: created.registreId, notices: result.notices }, 201);
  } catch (e) {
    console.error(e);
    return fail(500, "server_error", en ? "Server error. Please write to us at info@lesoiseaux.ca." : "Erreur du serveur. Écrivez-nous à info@lesoiseaux.ca.");
  }
}
