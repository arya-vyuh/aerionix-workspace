import { z } from "zod";
import { api, body, zOptDate, zOptId, zOptText } from "@/lib/api";
import { tx } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
import { inviteUser } from "@/lib/services/users";
import { checkRefs } from "@/lib/services/crud";
export const POST = api(async (ctx, req) => {
  requireAdmin(ctx, "users.manage");
  const b = await body(req, z.object({ name: z.string().min(2), email: z.string().email(), title: zOptText, department_id: zOptId, manager_id: zOptId, roles: z.array(z.string()).default([]), start_date: zOptDate, employee_id: zOptId }));
  await checkRefs(ctx, { department_id: b.department_id, manager_id: b.manager_id });
  return tx((c) => inviteUser(c, ctx, b));
});
