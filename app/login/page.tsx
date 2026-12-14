import { LoginForm } from "@/components/auth-forms";
import { q } from "@/lib/db";
export const metadata = { title: "Sign in" };
export default async function Page() {
  const demo = await q(`select u.email, string_agg(distinct r.name, ', ') role from users u join companies c on c.id=u.company_id and c.is_demo
                        join user_roles ur on ur.user_id=u.id join roles r on r.id=ur.role_id where r.key<>'employee' or true
                        group by u.email, u.created_at order by u.created_at limit 12`).catch(() => []);
  return <LoginForm demo={demo} />;
}
