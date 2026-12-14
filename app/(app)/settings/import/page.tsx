import { need } from "@/lib/page";
import { PageHead, Card } from "@/components/ui";
import { CsvImport } from "@/components/settings-client";
import { SettingsTabs, requireSetting } from "../tabs";
export const metadata = { title: "Import people" };
export default async function Page() {
  const ctx = await need(); requireSetting(ctx, "users.manage");
  return <div className="content">
    <PageHead title="Import people from CSV" meta="Preview checks every row first. Nothing is saved until all rows are valid." />
    <SettingsTabs ctx={ctx} current="/settings/import" />
    <Card><CsvImport /></Card>
  </div>;
}
