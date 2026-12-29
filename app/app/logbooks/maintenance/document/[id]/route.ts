import { getScheduleSession } from "@/features/scheduling/models/access";
import { logbookLogo } from "@/features/logbooks/logbook-logo";
import { maintenancePdf, type MaintenanceDocument } from "@/features/logbooks/maintenance-pdf";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const missing = () => new Response(null, { status: 404, headers });
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

async function documentResponse(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const query = new URL(request.url).searchParams;
  const revision = query.get("revision") ?? "";
  const latest = query.get("latest") ?? "";
  if (![id, revision, latest].every(value => uuid.test(value))) return missing();
  const session = await getScheduleSession();
  if (!session?.access.isAccount) return missing();

  // Recheck access and the current revision before printing or saving the exact preview bytes.
  if (request.method === "HEAD") {
    const { data, error } = await session.client.rpc("maintenance_print_history", { report_id: id });
    if (error || !Array.isArray(data) || data[0]?.id !== latest ||
        !data.some(item => item.id === revision)) return missing();
    return new Response(null, { headers });
  }
  const { data, error } = await session.client.rpc("maintenance_document", {
    report_id: id, print_revision: revision,
  });
  if (error || !data || data.latest !== latest) return missing();
  const book: MaintenanceDocument = data;
  const pdf = await maintenancePdf(book, await logbookLogo(session, book.logo));
  const filename = (book.registration + "-" + book.folio + "-v" + book.version).replace(/[^a-z0-9_-]/gi, "_");
  return new Response(new Uint8Array(pdf), { headers: {
    ...headers, "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="' + filename + '.pdf"',
  } });
}

export { documentResponse as GET, documentResponse as HEAD };
