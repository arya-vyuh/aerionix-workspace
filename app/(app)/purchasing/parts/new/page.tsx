import { need, needModule } from "@/lib/page";
import { can } from "@/lib/ctx";
import { Forbidden, PageHead, Card } from "@/components/ui";
import { Form } from "@/components/client";
import { PART_FIELDS } from "../../vendors/fields";
export const metadata = { title: "Add part" };
export default async function Page() {
  const ctx = await need(); needModule(ctx, "purchasing");
  if (!(can(ctx, "purchasing.buy") || can(ctx, "stores.issue"))) return <Forbidden what="adding parts" />;
  return <div className="content narrow"><PageHead title="Add part" crumbs={[{ href: "/purchasing/parts", label: "Parts" }]} />
    <Card><Form action="/api/purchasing/parts" redirect="/purchasing/parts/{id}" submitLabel="Add part" cancelHref="/purchasing/parts" initial={{ uom: "pcs", reorder_level: 0 }} fields={PART_FIELDS} /></Card></div>;
}
