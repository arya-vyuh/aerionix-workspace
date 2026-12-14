import { Tabs } from "@/components/ui";
import { can, Ctx } from "@/lib/ctx";
export function PurchasingTabs({ ctx, current }: { ctx: Ctx; current: string }) {
  const items = [{ href: "/purchasing", label: "Requests" }];
  if (can(ctx, "purchasing.read")) items.push({ href: "/purchasing/orders", label: "Purchase orders" }, { href: "/purchasing/stock", label: "Stock" }, { href: "/purchasing/parts", label: "Parts" }, { href: "/purchasing/vendors", label: "Vendors" });
  if (can(ctx, "stores.receive")) items.push({ href: "/purchasing/receive", label: "Receive goods" });
  return <Tabs items={items} current={current} />;
}
