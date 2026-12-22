import { protect } from "@/lib/auth/guard";
import { conversationById, messagesFor } from "@/lib/domain/conversations";
import { respond, type RouteContext } from "@/lib/http";

function handleGET(_request: Request, context: RouteContext): Promise<Response> {
  return respond(async () => {
    const { id } = await context.params;
    return Response.json({ conversation: conversationById(id), messages: messagesFor(id) });
  });
}

export const GET = protect("chat", handleGET);
