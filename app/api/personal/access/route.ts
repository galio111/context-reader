import { privateTodoAccess, todoPrivateHeaders } from "@/lib/privateTodoAccess";
export const dynamic = "force-dynamic";
export async function GET() {
  const access = await privateTodoAccess();
  const status = { owner: 204, guest: 401, denied: 403, unavailable: 503 }[access.kind];
  return new Response(null, { status, headers: todoPrivateHeaders });
}
