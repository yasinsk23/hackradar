import { handleApi } from "@/lib/server/router";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ path: string[] }> };

async function dispatch(request: Request, context: Context) {
  const { path } = await context.params;
  return handleApi(request, path ?? []);
}

export const GET = dispatch;
export const POST = dispatch;
export const PUT = dispatch;
export const PATCH = dispatch;
export const DELETE = dispatch;
