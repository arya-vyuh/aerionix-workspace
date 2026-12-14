import { need, needModule } from "@/lib/page";
import { can } from "@/lib/ctx";
import { Forbidden, PageHead, Card } from "@/components/ui";
import { Form } from "@/components/client";
import { VENDOR_FIELDS } from "../fields";
export const metadata = { title: "Add vendor" };
export default async function Page() {
  const ctx = await need(); needModule(ctx, "purchasing");
  if (!can(ctx, "purchasing.buy")) return <Forbidden what="adding vendors" />;
  return <div className="content narrow"><PageHead title="Add vendor" crumbs={[{ href: "/purchasing/vendors", label: "Vendors" }]} />
    <Card><Form action="/api/purchasing/vendors" redirect="/purchasing/vendors/{id}" submitLabel="Add vendor" cancelHref="/purchasing/vendors" initial={{ status: "active" }} fields={VENDOR_FIELDS} /></Card></div>;
}
