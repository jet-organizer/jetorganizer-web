import { getDirectorySession } from "@/features/users/models/access";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getDirectorySession();
  if (!session || session.actor.level === "denied") return new Response(null, { status: 404 });
  const { data, error } = await session.client.rpc("crew_file", { file_id: (await params).id });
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
