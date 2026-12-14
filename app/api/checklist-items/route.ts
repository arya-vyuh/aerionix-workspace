import { z } from "zod";
import { api, audit, body, notFound } from "@/lib/api";
import { one } from "@/lib/db";
import { can } from "@/lib/ctx";
export const POST = api(async (ctx, req) => {
  const b = await body(req, z.object({ id: z.string().uuid(), done: z.boolean() }));
  const it = await one(`select i.*, c.company_id, c.employee_id from checklist_items i join checklists c on c.id=i.checklist_id where i.id=$1 and c.company_id=$2`, [b.id, ctx.company.id]);
  if (!it || !(can(ctx, "employees.manage") || it.owner_id === ctx.user.id)) throw notFound("Checklist item");
  await one(`update checklist_items set done_at = case when $2 then now() else null end, done_by = case when $2 then $3::uuid else null end where id=$1`, [b.id, b.done, ctx.user.id]);
  await audit(undefined as any, ctx, "checklist_item", b.id, b.done ? "done" : "undone");
  return { ok: true };
}, { module: "people" });
