import { protect } from "@/lib/auth/guard";
import { getDb } from "@/lib/db/client";
import { HttpError, respond, type RouteContext } from "@/lib/http";

function handleDELETE(_request: Request, context: RouteContext): Promise<Response> {
  return respond(async () => {
    const { id } = await context.params;
    const { changes } = getDb().prepare("DELETE FROM saved_turns WHERE id = ?").run(id);
    if (!changes) throw new HttpError(404, "收藏不存在");
    return new Response(null, { status: 204 });
  });
}

export const DELETE = protect("save", handleDELETE);
