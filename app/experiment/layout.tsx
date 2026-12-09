import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { privateTodoAccess } from "@/lib/privateTodoAccess";

export default async function ExperimentLayout({children}: {children: ReactNode}) {
  const owner = await privateTodoAccess(false);
  if (owner.kind !== "owner") redirect("/login?next=/experiment");
  return children;
}
