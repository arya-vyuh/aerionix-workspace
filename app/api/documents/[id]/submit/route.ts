import { api, notFound } from "@/lib/api";
import { one, tx } from "@/lib/db";
import { ApiError } from "@/lib/ctx";
import { createApproval } from "@/lib/approvals";
import { loadDocument } from "@/lib/services/documents";
/** Send a document for approval. */
export const POST = api<{ id: string }>(async (ctx, _req, { id }) => {
  const d = await loadDocument(ctx, id);
  if (!d) throw notFound("Document");
  if (d.owner_id !== ctx.user.id) throw new ApiError(403, "Only the owner can submit this document for approval.");
  if (!["draft", "rejected"].includes(d.status)) throw new ApiError(409, `Document is ${d.status}.`);
  return tx(async (c) => {
    const ar = await createApproval(c, ctx, { kind: "document", entityType: "document", entityId: id, title: `Document: ${d.title} v${d.current_version}`, link: `/documents/${id}`, departmentId: d.department_id, projectId: d.project_id });
    await one(`update documents set status='in_review', approval_request_id=$2 where id=$1`, [id, ar.id], c);
    return { approval_request_id: ar.id };
  });
}, { module: "documents" });
