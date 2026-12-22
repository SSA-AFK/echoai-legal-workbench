import { z } from "zod";
import { getDb, transaction } from "@/lib/db/client";
import { formats, nonempty, readJson, respond, stance } from "@/lib/http";
import { audit, encode, preferences } from "@/lib/db/store";

const writable = z.object({
  name: nonempty.max(100), email: z.union([z.literal(""), z.string().email()]), company: z.string().max(300),
  stance, exportFmt: formats, fontFamily: nonempty.max(100), fontSize: nonempty.max(20),
  headerFooter: z.boolean(), lang: nonempty.max(30), notify: z.boolean(),
}).partial();

export function GET(): Response {
  return Response.json({ preferences: preferences() });
}

export function PATCH(request: Request): Promise<Response> {
  return respond(async () => {
    const changes = await readJson(request, writable);
    return transaction(getDb(), () => {
      const updated = { ...preferences(), ...changes };
      if (Object.keys(changes).length) {
        getDb().prepare("UPDATE user_preferences SET data = ? WHERE id = 1").run(encode(updated));
        audit(null, "preferences_updated", { fields: Object.keys(changes) });
      }
      return Response.json({ preferences: updated });
    });
  });
}
