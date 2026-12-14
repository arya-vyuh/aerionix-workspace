import { getCtx } from "@/lib/ctx";
import { one } from "@/lib/db";
export const dynamic = "force-dynamic";
/** Server-sent events: pushes unread count when it changes (checked every 5s server-side). */
export async function GET(req: Request) {
  const ctx = await getCtx();
  if (!ctx) return new Response("unauthorised", { status: 401 });
  const enc = new TextEncoder();
  let last = -1, timer: any;
  const stream = new ReadableStream({
    async start(ctrl) {
      const tick = async () => {
        try {
          const r = await one(`select count(*)::int n from notifications where user_id=$1 and read_at is null`, [ctx.user.id]);
          if (r.n !== last) { last = r.n; ctrl.enqueue(enc.encode(`data: ${JSON.stringify({ unread: r.n })}\n\n`)); }
          else ctrl.enqueue(enc.encode(`: ping\n\n`));
        } catch { clearInterval(timer); try { ctrl.close(); } catch {} }
      };
      await tick(); timer = setInterval(tick, 5000);
      req.signal.addEventListener("abort", () => { clearInterval(timer); try { ctrl.close(); } catch {} });
    },
    cancel() { clearInterval(timer); },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive" } });
}
