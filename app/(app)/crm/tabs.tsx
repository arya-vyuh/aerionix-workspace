import { Tabs } from "@/components/ui";
export function CrmTabs({ current }: { current: string }) {
  return <Tabs current={current} items={[{ href: "/crm", label: "Pipeline" }, { href: "/crm/companies", label: "Companies & contacts" }, { href: "/crm/leads", label: "Leads" }]} />;
}
