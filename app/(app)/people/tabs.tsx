import { Tabs } from "@/components/ui";
import { can, Ctx } from "@/lib/ctx";
export function PeopleTabs({ ctx, current }: { ctx: Ctx; current: string }) {
  const items = [{ href: "/people", label: "Directory" }, { href: "/people/org", label: "Org chart" }];
  if (ctx.modules.has("hr")) items.push({ href: "/people/leave", label: "Leave & holidays" });
  if (ctx.modules.has("attendance")) items.push({ href: "/people/attendance", label: "Attendance" });
  if (ctx.modules.has("hr") && can(ctx, "hr.recruit")) items.push({ href: "/people/hiring", label: "Hiring" });
  return <Tabs items={items} current={current} />;
}
