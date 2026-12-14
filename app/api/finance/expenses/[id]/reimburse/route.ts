import { api } from "@/lib/api";
import { tx } from "@/lib/db";
import { reimburseExpense } from "@/lib/services/finance";
export const POST = api<{ id: string }>(async (ctx, _req, { id }) => tx((c) => reimburseExpense(c, ctx, id)), { module: "finance" });
