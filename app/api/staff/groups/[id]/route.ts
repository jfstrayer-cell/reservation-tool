import { NextRequest } from "next/server";
import { GROUP_STATUSES, GroupStatus, markGroupRequest } from "../../../../../src/groups";
import { followUpNow } from "../../../../../src/server/groupFollowUp";
import { getPool, getRestaurant } from "../../../../../src/server/context";
import { fail, json, staffOnly } from "../../../../../src/server/http";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return staffOnly(async () => {
    const { id } = await ctx.params;
    if (!UUID.test(id)) return fail(400, "bad_id", "Demande invalide");
    const { status } = await req.json().catch(() => ({}));
    if (!(GROUP_STATUSES as readonly string[]).includes(status)) return fail(400, "bad_status", "Statut invalide");
    const r = await getRestaurant();
    await markGroupRequest(getPool(), r.id, id, status as GroupStatus, "staff");
    await followUpNow(getPool(), r.config.restaurant.timeZone, id, 5000); // calendar event follows the status
    return json({ ok: true });
  });
}
