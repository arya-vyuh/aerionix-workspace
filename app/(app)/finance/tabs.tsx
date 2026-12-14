import { Tabs } from "@/components/ui";
import { can, Ctx, scopeOf } from "@/lib/ctx";
export const financeCompanyWide = (ctx: Ctx) => scopeOf(ctx, "finance.read").all || scopeOf(ctx, "finance.write").all || scopeOf(ctx, "finance.bills").all;
export function FinanceTabs({ ctx, current }: { ctx: Ctx; current: string }) {
  const items = [] as { href: string; label: string }[];
  if (can(ctx, "finance.read")) items.push({ href: "/finance", label: "Overview" });
  if (financeCompanyWide(ctx)) items.push({ href: "/finance/invoices", label: "Customer invoices" }, { href: "/finance/bills", label: "Supplier bills" });
  items.push({ href: "/finance/expenses", label: "Expenses" });
  return <Tabs items={items} current={current} />;
}
