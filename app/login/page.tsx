import { OwnerLogin } from "@/components/personal/OwnerLogin";
import { safeReturnPath } from "@/lib/personalRoutes";
export default async function Login({searchParams}: {searchParams: Promise<{next?: string}>}) {
  return <OwnerLogin destination={safeReturnPath((await searchParams).next || "/")} />;
}
