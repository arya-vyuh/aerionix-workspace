import { notFound } from "next/navigation";
import { need, needModule } from "@/lib/page";
import { q } from "@/lib/db";
import { PageHead, Status, Table, Card } from "@/components/ui";
import { ActionButton } from "@/components/client";
import { UploadForm } from "@/components/docs-client";
import { ApprovalPanel } from "@/components/approval-panel";
import { loadDocument, canWriteFolder } from "@/lib/services/documents";
import { dateTime } from "@/lib/format";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await need(); needModule(ctx, "documents");
  const { id } = await params;
  const d = await loadDocument(ctx, id).catch(() => null);
  if (!d) notFound(); // same answer whether it doesn't exist or isn't yours
  const versions = await q(`select v.*, u.name uploader from document_versions v left join users u on u.id=v.uploaded_by where v.document_id=$1 order by v.version desc`, [id]);
  const cur = versions[0];
  const canWrite = d.owner_id === ctx.user.id || canWriteFolder(ctx, { kind: d.folder_kind, project_id: d.project_id, department_id: d.department_id, employee_id: d.employee_id });
  const previewable = cur && /^(image\/|application\/pdf|text\/plain)/.test(cur.mime);
  const kb = (n: number) => n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
  return <div className="content">
    <PageHead title={d.title} crumbs={[{ href: "/documents", label: "Documents" }, { href: `/documents?folder=${d.folder_id}`, label: d.folder_name }]}
      meta={<>{d.folder_kind === "employee" ? "Private HR file. Visible only to the employee and authorised HR." : `Folder: ${d.folder_name}`} · Owner {d.owner_name}</>}
      actions={<>{cur && <a className="btn primary" href={`/api/documents/${id}/download`}>Download v{cur.version}</a>}
        {previewable && <a className="btn" href={`/api/documents/${id}/download?inline=1`} target="_blank" rel="noopener">Preview</a>}</>} />
    <div className="split">
      <div className="stack">
        <Card title="Details">
          <dl className="props">
            <dt>Status</dt><dd><Status s={d.status} /></dd>
            <dt>Current version</dt><dd>v{d.current_version}{cur && ` · ${cur.filename} · ${kb(Number(cur.size_bytes))}`}</dd>
            {d.description && <><dt>Description</dt><dd>{d.description}</dd></>}
            {d.project_id && <><dt>Project</dt><dd><a href={`/projects/${d.project_id}?tab=documents`}>Open project</a></dd></>}
            {cur && <><dt>SHA-256</dt><dd><code style={{ fontSize: 12, wordBreak: "break-all" }}>{cur.sha256}</code></dd></>}
          </dl>
          {d.owner_id === ctx.user.id && ["draft", "rejected"].includes(d.status) && <div style={{ marginTop: 12 }}>
            <ActionButton url={`/api/documents/${id}/submit`} label="Submit for approval" variant="primary" confirm="Send the current version for approval? Your department head will review it." done="Submitted for approval." /></div>}
        </Card>
        <Card title="Version history">
          <Table head={["Version", "File", "Uploaded by", "When", "Note", ""]}>
            {versions.map((v) => <tr key={v.id}><td>v{v.version}</td><td>{v.filename}<div className="subtle">{kb(Number(v.size_bytes))}</div></td><td>{v.uploader}</td><td>{dateTime(v.uploaded_at)}</td><td>{v.note ?? "—"}</td>
              <td><a href={`/api/documents/${id}/download?v=${v.version}`}>Download<span className="sr-only"> version {v.version}</span></a></td></tr>)}
          </Table>
        </Card>
        {canWrite && <Card title="Upload a new version"><p className="muted" style={{ marginTop: 0 }}>Earlier versions are kept. An approved document goes back to draft when replaced.</p><UploadForm action={`/api/documents/${id}/versions`} versionMode /></Card>}
      </div>
      <div className="stack"><ApprovalPanel ctx={ctx} id={d.approval_request_id} /></div>
    </div>
  </div>;
}
