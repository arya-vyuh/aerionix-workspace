import { z } from "zod";
import { api, body, zOptText } from "@/lib/api";
import { requirePerm } from "@/lib/ctx";
import { insertRow, listRows } from "@/lib/services/crud";
import { VendorSchema, VENDOR_COLS } from "@/lib/schemas";

export const GET = api(async (ctx, req) => { requirePerm(ctx, "purchasing.read"); return { vendors: await listRows(ctx, "vendors", ["name", "city", "capabilities"], req.nextUrl.searchParams.get("q"), "name") }; }, { module: "purchasing" });
export const POST = api(async (ctx, req) => { requirePerm(ctx, "purchasing.buy"); return insertRow(ctx, "vendors", VENDOR_COLS, await body(req, VendorSchema)); }, { module: "purchasing" });
