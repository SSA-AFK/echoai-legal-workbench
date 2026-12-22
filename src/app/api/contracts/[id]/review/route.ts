import { protect } from "@/lib/auth/guard";
import { z } from "zod";
import { contractById } from "@/lib/domain/contracts";
import { getDb, transaction } from "@/lib/db/client";
import { category, readJson, respond, stance, type RouteContext } from "@/lib/http";
import { persistReview, prepareReview } from "@/lib/domain/review";

const schema = z.object({ category: category.optional(), stance: stance.optional() });

function handlePOST(request: Request, context: RouteContext): Promise<Response> {
  return respond(async () => {
    const { id } = await context.params;
    const input = request.body ? await readJson(request, schema) : {};
    const review = await prepareReview(contractById(id), input);
    return Response.json(transaction(getDb(), () => persistReview(review)));
  });
}

export const POST = protect("contract-edit", handlePOST);
