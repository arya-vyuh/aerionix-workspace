import { z } from "zod";
import { api, body, zDate, zOptDate, zOptId, zOptText } from "@/lib/api";
import { tx } from "@/lib/db";
import { createInvoice } from "@/lib/services/finance";
export const POST = api(async (ctx, req) => {
  const b = await body(req, z.object({ crm_company_id: zOptId, project_id: zOptId, issue_date: zDate, due_date: zOptDate, description: zOptText, subtotal: z.coerce.number().positive(), gst_rate: z.coerce.number().min(0).max(40).optional() }));
  const inv = await tx((c) => createInvoice(c, ctx, b));
  return { id: inv.id, number: inv.number };
}, { module: "finance" });
