/**
 * Cloudflare Pages Function: `POST /api/sync`. Pages looks for `functions/` at the project root, so the file lives here;
 * the logic is in `worker/handler.ts` (tested without Cloudflare). Needs a D1 binding named `DB` (see wrangler.toml).
 */
import { handleSync, type Env } from '../../worker/handler';

export const onRequest = ({ request, env }: { request: Request; env: Env }): Promise<Response> =>
  handleSync(request, env, Date.now());
