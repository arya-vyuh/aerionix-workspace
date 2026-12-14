import { z } from "zod";
import { api, body } from "@/lib/api";
import { tx } from "@/lib/db";
import { addComment } from "@/lib/services/work";
export const POST = api<{ id: string }>(async (ctx, req, { id }) => {
  const b = await body(req, z.object({ body: z.string().min(1).max(5000) }));
  const c = await tx((cl) => addComment(cl, ctx, id, b.body)); return { id: c.id };
}, { module: "projects" });
