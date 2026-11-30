import { documentDownload } from "@/lib/documentDownload";
export const runtime = "nodejs";
export function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return documentDownload(request, context, false);
}
