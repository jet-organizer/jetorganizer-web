import { logbookLogo } from "@/features/logbooks/logbook-logo";
import { getScheduleSession } from "@/features/scheduling/models/access";
import { tripPdf, type TripDocument } from "@/features/logbooks/trip-pdf";

export async function GET(_request: Request, { params }: { params: Promise<{ revision: string }> }) {
  const { revision } = await params;
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  const missing = () => new Response(null, { status: 404, headers });
  const session = await getScheduleSession();
  if (!session || !/^[a-f0-9-]{36}$/i.test(revision)) return missing();
  const { data, error } = await session.client.rpc("logbook_document", { book_revision: revision });
  if (error || !data) return missing();
  const book: TripDocument = data;
  const logo = await logbookLogo(session, book.logo, book.ownerLogo);
  const pdf = await tripPdf(book, logo);
  const filename = (book.registration + "-" + book.number + "-v" + book.version).replace(/[^a-z0-9_-]/gi, "_");
  return new Response(new Uint8Array(pdf), { headers: {
    ...headers, "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="' + filename + '.pdf"',
  } });
}
