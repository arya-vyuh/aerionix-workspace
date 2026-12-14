import { z } from "zod";
import { api, body, zOptDate, zOptId, zOptText } from "@/lib/api";
import { tx } from "@/lib/db";
import { hireCandidate } from "@/lib/services/people";
export const POST = api<{ id: string }>(async (ctx, req, { id }) => {
  const b = await body(req, z.object({ department_id: zOptId, manager_id: zOptId, title: zOptText, start_date: zOptDate }));
  return tx((c) => hireCandidate(c, ctx, id, b));
}, { module: "hr" });
