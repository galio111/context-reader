import "server-only";
import { accountFetch } from "@/lib/accountStore";
export async function isSiteOwner(userId: string) {
  return await accountFetch<boolean>("rpc/personal_todo_owner_active", {
    method: "POST", body: JSON.stringify({ p_user_id: userId }),
  }) === true;
}
