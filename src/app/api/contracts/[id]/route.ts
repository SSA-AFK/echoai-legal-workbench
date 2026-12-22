import { protect } from "@/lib/auth/guard";
import { contractDetail, deleteContract } from "@/lib/domain/contracts";
import { respond, type RouteContext } from "@/lib/http";

function handleGET(request: Request, context: RouteContext): Promise<Response> {
  return respond(async () => {
    const query = new URL(request.url).searchParams;
    return Response.json(contractDetail((await context.params).id, query.get("baseVersionId") ?? undefined,
      query.get("versionId") ?? undefined));
  });
}

function handleDELETE(_request: Request, context: RouteContext): Promise<Response> {
  return respond(async () => {
    return Response.json(deleteContract((await context.params).id));
  });
}

export const GET = protect("contract", handleGET);

export const DELETE = protect("contract", handleDELETE);
