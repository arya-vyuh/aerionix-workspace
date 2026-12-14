import { api, body } from "@/lib/api";
import { can, requirePerm } from "@/lib/ctx";
import { updateRow } from "@/lib/services/crud";
import { PartSchema, PART_COLS } from "@/lib/schemas";
export const PATCH = api<{ id: string }>(async (ctx, req, { id }) => {
  if (!can(ctx, "stores.issue")) requirePerm(ctx, "purchasing.buy");
  return updateRow(ctx, "parts", id, PART_COLS, await body(req, PartSchema.partial()));
}, { module: "purchasing" });
