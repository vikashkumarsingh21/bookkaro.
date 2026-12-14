import { timingSafeEqual, createHash } from 'node:crypto';
import { scheduledTick } from '@bookkaro/worker/tick';

export const runtime = 'nodejs';
export const maxDuration = 60;
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32)
    return new Response('Scheduler is not configured', { status: 503 });
  const digest = (value: string) => createHash('sha256').update(value).digest();
  if (!timingSafeEqual(digest(req.headers.get('authorization') ?? ''), digest('Bearer ' + secret)))
    return new Response(null, { status: 401 });
  await scheduledTick();
  return new Response(null, { status: 204 });
}
