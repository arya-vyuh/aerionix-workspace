import { api, notFound } from "@/lib/api";
import { one } from "@/lib/db";
import { can, canSeeProject, ApiError } from "@/lib/ctx";
import { projectFinancials } from "@/lib/services/finance";
export const GET = api<{ id: string }>(async (ctx, _req, { id }) => {
  const p = await one(`select id, owner_id, department_id from projects where id=$1 and company_id=$2`, [id, ctx.company.id]);
  if (!p || !canSeeProject(ctx, p)) throw notFound("Project");
  if (!(can(ctx, "finance.read") || p.owner_id === ctx.user.id || can(ctx, "reports.company"))) throw new ApiError(403, "You can't see this project's costs.");
  return projectFinancials(id);
}, { module: "projects" });
