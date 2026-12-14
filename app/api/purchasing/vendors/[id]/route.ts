import { api, body } from "@/lib/api";
import { requirePerm } from "@/lib/ctx";
import { updateRow } from "@/lib/services/crud";
import { VendorSchema, VENDOR_COLS } from "@/lib/schemas";
export const PATCH = api<{ id: string }>(async (ctx, req, { id }) => { requirePerm(ctx, "purchasing.buy"); return updateRow(ctx, "vendors", id, VENDOR_COLS, await body(req, VendorSchema.partial())); }, { module: "purchasing" });
