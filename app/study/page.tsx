import { HomeClient } from "@/components/HomeClient";

// The reader stays mounted behind the study dialog to handle jumps to a word's original article.
export default function StudyPage() {
  return <HomeClient initialPublicArticles={[]} initialCatalogueComplete={false} homeVariant="book" />;
}
