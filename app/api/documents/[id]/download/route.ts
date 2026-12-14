import { api, audit, notFound } from "@/lib/api";
import { one } from "@/lib/db";
import { getObject } from "@/lib/storage";
import { loadDocument } from "@/lib/services/documents";
/** Download or preview (?inline=1) a version. Same access rule as lists and search. */
export const GET = api<{ id: string }>(async (ctx, req, { id }) => {
  const d = await loadDocument(ctx, id);
  if (!d) throw notFound("Document");
  const v = Number(req.nextUrl.searchParams.get("v") ?? d.current_version);
  const ver = await one(`select * from document_versions where document_id=$1 and version=$2`, [id, v]);
  if (!ver) throw notFound("Version");
  const data = await getObject(ver.storage_key);
  await audit(undefined as any, ctx, "document", id, "download", { version: v, folder_kind: d.folder_kind });
  const inline = req.nextUrl.searchParams.get("inline") === "1" && /^(image\/|application\/pdf|text\/plain)/.test(ver.mime);
  return new Response(new Uint8Array(data), { headers: {
    "content-type": inline ? ver.mime : "application/octet-stream",
    "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(ver.filename)}`,
    "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-security-policy": "sandbox",
  } });
}, { module: "documents" });
