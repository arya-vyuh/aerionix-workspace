import { need } from "@/lib/page";
import { q } from "@/lib/db";
import { PageHead, Card, Status } from "@/components/ui";
import { ActionButton } from "@/components/client";
import { SettingsTabs, requireSetting } from "../tabs";
import { MODULES, MODULE_IMPACT } from "@/lib/catalog";
import { dateTime } from "@/lib/format";
export const metadata = { title: "Modules" };
export default async function Page() {
  const ctx = await need(); requireSetting(ctx, "settings.manage");
  const rows = new Map((await q(`select m.*, u.name by_name from company_modules m left join users u on u.id=m.updated_by where m.company_id=$1`, [ctx.company.id])).map((r) => [r.module, r]));
  const on = (k: string) => rows.get(k)?.enabled !== false;
  return <div className="content">
    <PageHead title="Modules" meta="Turning a module off hides its pages and blocks its API. Records and history are kept and come back when it is turned on again." />
    <SettingsTabs ctx={ctx} current="/settings/modules" />
    <div className="grid g2">
      {MODULES.map((m) => {
        const r = rows.get(m.key);
        const dependents = MODULES.filter((x) => x.dependsOn.includes(m.key));
        const blockedBy = m.dependsOn.filter((d) => !on(d)).map((d) => MODULES.find((x) => x.key === d)!.name);
        return <Card key={m.key} title={m.name} actions={on(m.key) ? <Status s="active" text="On" /> : <Status s="cancelled" text="Off" />}>
          <p style={{ marginTop: 0 }}>{m.description}</p>
          {m.dependsOn.length > 0 && <p className="subtle">Needs: {m.dependsOn.map((d) => MODULES.find((x) => x.key === d)!.name).join(", ")}.</p>}
          {dependents.length > 0 && <p className="subtle">Used by: {dependents.map((d) => d.name).join(", ")}.</p>}
          {r?.updated_at && <p className="subtle">Last changed {dateTime(r.updated_at)}{r.by_name ? ` by ${r.by_name}` : ""}.</p>}
          {on(m.key)
            ? <ActionButton url="/api/settings/modules" body={{ module: m.key, enabled: false }} label={`Turn off ${m.name}`} variant="danger"
                confirm={`Turning off ${m.name}: ${MODULE_IMPACT[m.key].join(" ")} Nothing is deleted.`} done="Turned off." />
            : blockedBy.length ? <p className="alert warn">Turn on {blockedBy.join(" and ")} first.</p>
            : <ActionButton url="/api/settings/modules" body={{ module: m.key, enabled: true }} label={`Turn on ${m.name}`} variant="primary" done="Turned on." />}
        </Card>;
      })}
    </div>
  </div>;
}
