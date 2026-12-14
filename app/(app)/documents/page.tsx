import { need, needModule, SP } from "@/lib/page";
import { q, one } from "@/lib/db";
import { PageHead, Status, Table, Empty, Card } from "@/components/ui";
import { FilterBar } from "@/components/client";
import { UploadForm } from "@/components/docs-client";
import { docScopeSql, canWriteFolder } from "@/lib/services/documents";
import { storageStatus } from "@/lib/storage";
import { canSeeProject } from "@/lib/ctx";
import { date, label } from "@/lib/format";
export const metadata = { title: "Documents" };

const KIND_LABEL: Record<string, string> = { company: "Company", department: "Department", project: "Project", employee: "HR (private)", personal: "Personal" };

export default async function Page({ searchParams }: { searchParams: SP }) {
  const ctx = await need(); needModule(ctx, "documents");
  const sp = await searchParams;
  const params: unknown[] = [ctx.company.id];
  let where = `d.company_id=$1 and ${docScopeSql(ctx, params)}`;
  if (sp.folder) { params.push(sp.folder); where += ` and d.folder_id=$${params.length}`; }
  if (sp.kind) { params.push(sp.kind); where += ` and f.kind=$${params.length}`; }
  if (sp.status) { params.push(sp.status); where += ` and d.status=$${params.length}`; }
  if (sp.q) { params.push(`%${sp.q}%`); where += ` and (d.title ilike $${params.length} or d.description ilike $${params.length})`; }
  const rows = await q(`select d.*, f.name folder_name, f.kind folder_kind, u.name owner_name,
      (select filename from document_versions v where v.document_id=d.id and v.version=d.current_version) filename
      from documents d join folders f on f.id=d.folder_id left join users u on u.id=d.owner_id where ${where} order by d.updated_at desc limit 300`, params);

  // Folders the viewer may upload into.
  const all = await q(`select * from folders where company_id=$1 and kind in ('company','department','personal','project') order by kind, name`, [ctx.company.id]);
  const writable = all.filter((f) => canWriteFolder(ctx, f) && (f.kind !== "personal" || f.owner_id === ctx.user.id));
  const st = storageStatus();
  const hidden: Record<string, string> = {};
  let target: string | null = null;
  if (sp.project) {
    const p = await one(`select * from projects where id=$1 and company_id=$2`, [sp.project, ctx.company.id]).catch(() => null);
    if (p && canSeeProject(ctx, p) && canWriteFolder(ctx, { kind: "project", project_id: p.id })) { hidden.project_id = p.id; target = `project ${p.code} ${p.name}`; }
  }
  if (sp.employee) {
    const e = await one(`select id, name from employees where id=$1 and company_id=$2`, [sp.employee, ctx.company.id]).catch(() => null);
    if (e && canWriteFolder(ctx, { kind: "employee", employee_id: e.id })) { hidden.employee_id = e.id; target = `the private HR file of ${e.name}`; }
  }
  const folderOpts = writable.map((f) => ({ value: f.id, label: `${f.name} (${KIND_LABEL[f.kind]})` }));
  const showUpload = sp.upload === "1";

  return <div className="content">
    <PageHead title="Documents" meta="Only files you are allowed to open appear here. Search, preview and download use the same rule."
      actions={<>{!showUpload && <a className="btn primary" href="/documents?upload=1">Upload</a>}<a className="btn" href="/documents?kind=personal">My personal files</a></>} />
    {showUpload && <Card title={target ? `Upload to ${target}` : "Upload a document"}>
      {!st.configured ? <UploadForm action="/api/documents" storageNote={`File storage isn't configured: ${st.note}`} /> :
        target ? <UploadForm action="/api/documents" hidden={hidden} redirect /> :
        folderOpts.length ? <UploadForm action="/api/documents" folders={folderOpts} redirect /> :
        <p className="muted">There is no folder you can upload to. Ask an admin to create one or to grant document access.</p>}
    </Card>}
    <FilterBar values={sp as any} fields={[{ name: "q", label: "Search title" }, { name: "kind", label: "Folder type", options: Object.entries(KIND_LABEL).map(([value, l]) => ({ value, label: l })) },
      { name: "status", label: "Status", options: ["draft", "in_review", "approved", "rejected", "archived"].map((s) => ({ value: s, label: label(s) })) }]} />
    {rows.length === 0 ? <Empty title="No documents to show">Upload a file, or adjust filters. Files in private folders appear only to people with access.</Empty> :
      <Table head={["Title", "Folder", "Owner", "Version", "Updated", "Status"]}>
        {rows.map((d) => <tr key={d.id}><td><a className="row-link" href={`/documents/${d.id}`}>{d.title}</a>{d.is_demo && <span className="badge" style={{ marginLeft: 6 }}>Demo</span>}<div className="subtle">{d.filename}</div></td>
          <td>{d.folder_name} <span className="subtle">· {KIND_LABEL[d.folder_kind]}</span></td><td>{d.owner_name}</td><td>v{d.current_version}</td><td>{date(d.updated_at)}</td><td><Status s={d.status} /></td></tr>)}
      </Table>}
  </div>;
}
