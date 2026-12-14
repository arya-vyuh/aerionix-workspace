import { z } from "zod";
import { api, body, zOptText } from "@/lib/api";
import { can, ApiError, requirePerm } from "@/lib/ctx";
import { insertRow, listRows } from "@/lib/services/crud";
import { PartSchema, PART_COLS } from "@/lib/schemas";
export const GET = api(async (ctx, req) => {
  if (!can(ctx, "purchasing.read") && !can(ctx, "purchasing.request")) throw new ApiError(403, "No access to parts.");
  return { parts: await listRows(ctx, "parts", ["sku", "name", "material", "category"], req.nextUrl.searchParams.get("q"), "sku") };
}, { module: "purchasing" });
export const POST = api(async (ctx, req) => {
  if (!can(ctx, "purchasing.buy") && !can(ctx, "stores.issue")) requirePerm(ctx, "purchasing.buy");
  return insertRow(ctx, "parts", PART_COLS, await body(req, PartSchema));
}, { module: "purchasing" });
