// Render every main page as several roles and report HTTP status and server errors.
import { User, val } from "../tests/helpers";
const users = (process.argv[2] ?? "admin").split(",");
async function main() {
  const ids = await val(`select (select id from documents where title ilike '%' order by created_at limit 1) doc, (select id from vendors limit 1) vendor, (select id from parts limit 1) part, (select id from purchase_orders limit 1) po,
    (select id from invoices limit 1) inv, (select id from vendor_bills limit 1) bill, (select id from roles where key='dept_manager' limit 1) role, (select id from users where email='priya@aerionix.demo') priya`);
  const pages = ["/", "/my-work", "/approvals", "/documents", "/documents?upload=1", `/documents/${ids.doc}`, "/finance", "/finance/invoices", "/finance/invoices/new", `/finance/invoices/${ids.inv}`, "/finance/bills", ...(ids.bill ? [`/finance/bills/${ids.bill}`] : []),
    "/finance/expenses", "/finance/expenses/new", "/purchasing/vendors", "/purchasing/vendors/new", `/purchasing/vendors/${ids.vendor}`, "/purchasing/parts", "/purchasing/parts/new", `/purchasing/parts/${ids.part}`, ...(ids.po ? [`/purchasing/orders/${ids.po}/print`] : []),
    "/settings", "/settings/modules", "/settings/users", `/settings/users/${ids.priya}`, "/settings/import", "/settings/roles", `/settings/roles/${ids.role}`, "/settings/departments", "/settings/approvals", "/settings/audit", "/settings/jobs", "/settings/integrations",
    "/setup", "/setup?step=3", "/setup?step=5", "/setup?step=6", "/me", "/more", "/reports"];
  for (const name of users) {
    const u = await User.login(`${name}@aerionix.demo`);
    const out: string[] = [];
    for (const p of pages) {
      const r = await u.page(p);
      const err = /Application error|Internal Server Error|__next_error__|digest/.test(r.text) && r.status >= 500;
      out.push(`${r.status}${err ? "!" : ""} ${p}`);
    }
    console.log(`== ${name}\n` + out.join("\n"));
  }
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
