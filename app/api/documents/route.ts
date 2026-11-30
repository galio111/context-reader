import { documentUpload } from "@/lib/documentUpload";
export const runtime = "nodejs";
export function POST(request: Request) {
  return documentUpload(request, false);
}
