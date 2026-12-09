import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { privateTodoAccess } from "@/lib/privateTodoAccess";
import { JournalGate } from "@/components/personal/JournalGate";

export default async function JournalLayout({children}: {children: ReactNode}) {
  const owner = await privateTodoAccess(false);
  if (owner.kind !== "owner") redirect("/login?next=/experiment");
  return <JournalGate title="实验日志">{children}</JournalGate>;
}
