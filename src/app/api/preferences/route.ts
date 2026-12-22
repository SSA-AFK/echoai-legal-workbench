import { current } from "@/lib/auth/context";
import { protect } from "@/lib/auth/guard";
import { z } from "zod";
import { getDb, transaction } from "@/lib/db/client";
import { formats, nonempty, readJson, respond, stance } from "@/lib/http";
import { audit, encode, preferences } from "@/lib/db/store";

const writable = z.object({
  name: nonempty.max(100), email: z.union([z.literal(""), z.string().email()]),
  stance, exportFmt: formats, fontFamily: nonempty.max(100), fontSize: nonempty.max(20),
  headerFooter: z.boolean(), lang: nonempty.max(30), notify: z.boolean(),
}).partial();

function handleGET(_request: Request): Response {
  return Response.json({ preferences: preferences() });
}

function handlePATCH(request: Request): Promise<Response> {
  return respond(async () => {
    const changes = await readJson(request, writable);
    return transaction(getDb(), () => {
      const updated = { ...preferences(), ...changes };
      if (Object.keys(changes).length) {
        const user = current();
        if (user.role !== "demo") getDb().prepare("UPDATE accounts SET profile=? WHERE uid=?").run(encode(updated), user.uid);
        user.profile = updated;
        audit(null, "preferences_updated", { fields: Object.keys(changes) });
      }
      return Response.json({ preferences: updated });
    });
  });
}

export const GET = protect("account", handleGET);

export const PATCH = protect("account", handlePATCH);
