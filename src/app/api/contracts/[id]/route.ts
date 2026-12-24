import { contractAccess, protect } from "@/lib/auth/guard";
import { contractDetail, deleteContract } from "@/lib/domain/contracts";
import { respond, type RouteContext } from "@/lib/http";

function handleGET(request: Request, context: RouteContext): Promise<Response> {
  return respond(async () => {
    const { id } = await context.params;
    const query = new URL(request.url).searchParams;
    const detail = contractDetail(id, query.get("baseVersionId") ?? undefined, query.get("versionId") ?? undefined);
    return Response.json({ ...detail, accessLevel: contractAccess(id) ?? "viewer" });
  });
}

function handleDELETE(_request: Request, context: RouteContext): Promise<Response> {
  return respond(async () => {
    return Response.json(deleteContract((await context.params).id));
  });
}

export const GET = protect("contract", handleGET);

export const DELETE = protect("contract", handleDELETE);
