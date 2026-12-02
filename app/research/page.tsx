import type { Metadata } from "next";
import { privateTodoAccess } from "@/lib/privateTodoAccess";
import { PrivateTodoLogin } from "@/components/todo/PrivateTodoLogin";
import ResearchLibrary from "@/components/research/ResearchLibrary";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "科研论文库 · Context Reader",
  robots: { index: false, follow: false },
};
export default async function ResearchPage() {
  const access = await privateTodoAccess(false);
  return access.kind === "owner" ? (
    <ResearchLibrary owner={access.id} />
  ) : (
    <PrivateTodoLogin research access={access.kind} />
  );
}
