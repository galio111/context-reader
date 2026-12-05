import { redirect } from "next/navigation";
import { PersonalHome } from "@/components/personal/PersonalHome";
export const dynamic = "force-dynamic";
export default async function Home({ searchParams }: { searchParams: Promise<Record<string,string|string[]|undefined>> }) {
  const params = await searchParams;
  if (params.study === "1") redirect("/english?study=1");
  // Bookmarks created by the English reader still open their original surface.
  if (Object.keys(params).some(k => !["study","cr-perf"].includes(k))) {
    const q = new URLSearchParams();
    for (const [key,v] of Object.entries(params)) for (const val of Array.isArray(v)?v:[v]) if (val !== undefined) q.append(key,val);
    redirect("/english?" + q);
  }
  return <PersonalHome />;
}
