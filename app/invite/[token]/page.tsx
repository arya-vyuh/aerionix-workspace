import { InviteForm } from "@/components/auth-forms";
import { one } from "@/lib/db";
import { sha256 } from "@/lib/crypto";
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const u = await one(`select name from users where invite_token_hash=$1 and invite_expires_at > now() and status='invited'`, [sha256(token)]);
  if (!u) return <main className="content"><div className="alert bad" role="alert">This invitation link is invalid or has expired.</div></main>;
  return <InviteForm token={token} name={u.name} />;
}
