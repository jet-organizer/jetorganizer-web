import { getScheduleSession } from "@/features/scheduling/models/access";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getScheduleSession();
  if (!session?.access.isAccount) return new Response(null, { status: 404 });
  const { data, error } = await session.client.rpc("maintenance_attachment", { file_id: (await params).id });
  if (!data || error) return new Response(null, { status: 404 });
  const filename = encodeURIComponent(data.name).replace(/['()*]/g, (ch) => "%" + ch.charCodeAt(0).toString(16));
  return new Response(Buffer.from(data.data, "base64"), {
    headers: {
      "Content-Type": data.mime,
      "Content-Disposition": "attachment; filename*=UTF-8''" + filename,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
