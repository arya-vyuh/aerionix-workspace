import { api, audit, notFound } from "@/lib/api";
import { one, tx } from "@/lib/db";
import { ApiError } from "@/lib/ctx";
import { putObject } from "@/lib/storage";
import { sha256 } from "@/lib/crypto";
import { loadDocument, canWriteFolder } from "@/lib/services/documents";
export const POST = api<{ id: string }>(async (ctx, req, { id }) => {
  const d = await loadDocument(ctx, id);
  if (!d) throw notFound("Document");
  if (d.owner_id !== ctx.user.id && !canWriteFolder(ctx, { kind: d.folder_kind, project_id: d.project_id, department_id: d.department_id, employee_id: d.employee_id })) throw new ApiError(403, "You can view but not update this document.");
  const fd = await req.formData(); const file = fd.get("file");
  if (!(file instanceof File) || !file.size) throw new ApiError(422, "Choose a file.");
  const buf = Buffer.from(await file.arrayBuffer());
  const key = await putObject(ctx.company.id, buf);
  return tx(async (c) => {
    const r = await one(`update documents set current_version=current_version+1, updated_at=now(), status=case when status='approved' then 'draft' else status end where id=$1 returning current_version`, [id], c);
    await one(`insert into document_versions(document_id, version, storage_key, filename, mime, size_bytes, sha256, uploaded_by, note) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [id, r.current_version, key, file.name, file.type || "application/octet-stream", file.size, sha256(buf), ctx.user.id, fd.get("note") || null], c);
    await audit(c, ctx, "document", id, "new_version", { version: r.current_version });
    return { version: r.current_version };
  });
}, { module: "documents" });
