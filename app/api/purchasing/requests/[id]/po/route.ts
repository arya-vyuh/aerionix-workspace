import { z } from "zod";
import { api, body, zOptDate, zOptText } from "@/lib/api";
import { tx } from "@/lib/db";
import { issuePO } from "@/lib/services/purchasing";
export const POST = api<{ id: string }>(async (ctx, req, { id }) => {
  const b = await body(req, z.object({ expected_date: zOptDate, ship_to: zOptText }));
  return tx((c) => issuePO(c, ctx, id, b));
}, { module: "purchasing" });
