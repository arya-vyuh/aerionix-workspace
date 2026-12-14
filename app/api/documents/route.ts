import { api, audit, notFound } from "@/lib/api";
import { one, tx } from "@/lib/db";
import { ApiError } from "@/lib/ctx";
import { putObject, storageStatus } from "@/lib/storage";
import { sha256 } from "@/lib/crypto";
import { canWriteFolder } from "@/lib/services/documents";
import { activity } from "@/lib/api";
import { ensureFolder } from "@/lib/company";

const MAX = 25 * 1024 * 1024;
/** Upload a new document (multipart: file, folder_id, title, description). */
export const POST = api(async (ctx, req) => {
  const st = storageStatus();
  if (!st.configured) throw new ApiError(503, `File storage isn't configured: ${st.note}`);
  const fd = await req.formData();
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) throw new ApiError(422, "Choose a file.", { file: "Required" });
  if (file.size > MAX) throw new ApiError(413, "Files are limited to 25 MB.");
  let folderId = String(fd.get("folder_id") ?? "");
  const projectId = String(fd.get("project_id") ?? ""), employeeId = String(fd.get("employee_id") ?? "");
  if (!folderId && (projectId || employeeId)) {
    // Project and employee folders are created on first upload, after checking the uploader may write there.
    const kind = projectId ? "project" : "employee";
    const ref = await one(kind === "project" ? `select id, code||' '||name nm from projects where id=$1 and company_id=$2` : `select id, name nm from employees where id=$1 and company_id=$2`, [projectId || employeeId, ctx.company.id]).catch(() => null);
    if (!ref) throw notFound(kind === "project" ? "Project" : "Employee");
    const probe = kind === "project" ? { kind, project_id: ref.id } : { kind, employee_id: ref.id };
    if (!canWriteFolder(ctx, probe)) throw notFound("Folder");
    folderId = await tx((c) => ensureFolder(c, ctx.company.id, kind, ref.id, kind === "project" ? ref.nm : `HR file: ${ref.nm}`));
  }
  const folder = await one(`select * from folders where id=$1 and company_id=$2`, [folderId, ctx.company.id]).catch(() => null);
  if (!folder || !canWriteFolder(ctx, folder)) throw notFound("Folder");
  const buf = Buffer.from(await file.arrayBuffer());
  const key = await putObject(ctx.company.id, buf);
  const title = String(fd.get("title") || file.name).slice(0, 200);
  return tx(async (c) => {
    const d = await one(`insert into documents(company_id, folder_id, title, description, owner_id, current_version, entity_type, entity_id) values ($1,$2,$3,$4,$5,1,$6,$7) returning *`,
      [ctx.company.id, folder.id, title, fd.get("description") || null, ctx.user.id, fd.get("entity_type") || null, fd.get("entity_id") || null], c);
    await one(`insert into document_versions(document_id, version, storage_key, filename, mime, size_bytes, sha256, uploaded_by, note) values ($1,1,$2,$3,$4,$5,$6,$7,'Initial upload')`,
      [d.id, key, file.name, file.type || "application/octet-stream", file.size, sha256(buf), ctx.user.id], c);
    if (folder.project_id) await activity(c, ctx, folder.project_id, "document", d.id, `${ctx.user.name} uploaded ${title}`, `/documents/${d.id}`);
    await audit(c, ctx, "document", d.id, "upload", { title, size: file.size });
    return { id: d.id };
  });
}, { module: "documents" });
