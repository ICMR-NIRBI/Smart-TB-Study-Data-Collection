import { apiHandler, readJson } from '../../../../server/http';
import { ApiError } from '../../../../server/errors';
import { withTransaction } from '../../../../server/mongo/tx';
import { setAnnouncement, setDemo, setMaintenance } from '../../../../server/siteSettings';
import { assertSystemAdmin } from '../../../../server/system';
import { setDemoState, wipeDemo } from '../../../../server/demo';
import { realUploadDir } from '../../../../server/images';
import { publishSite } from '../../../../server/live';

/**
 * Maintenance mode: `{ kind: 'maintenance', on, message, reason }`.
 * Announcement banner: `{ kind: 'announcement', text, tone: 'info' | 'warn', hours }` (empty text clears it).
 * Demo mode (every role can try every module in a sandbox that is wiped on each switch): `{ kind: 'demo', on }`.
 */
export async function POST(req: Request) {
  return apiHandler(
    async (user) => {
      assertSystemAdmin(user);
      const body = await readJson(req);
      if (body.kind === 'maintenance') {
        return withTransaction({ userId: user.id, reason: String(body.reason ?? '') }, (tx) => setMaintenance(tx, user, body));
      }
      if (body.kind === 'announcement') {
        return withTransaction({ userId: user.id, reason: 'Announcement banner' }, (tx) => setAnnouncement(tx, user, body));
      }
      if (body.kind === 'demo') {
        const site = await withTransaction(
          { userId: user.id, reason: body.on === true ? 'Demo mode on: every role can try every module (demo sandbox)' : 'Demo mode off: demo data wiped' },
          (tx) => setDemo(tx, user, body),
        );
        // Switch over at once, then empty the sandbox: each demo starts clean and ends leaving nothing behind.
        setDemoState(site.demo.on);
        await wipeDemo(realUploadDir());
        publishSite();
        return site;
      }
      throw new ApiError(400, 'Unknown setting');
    },
    { mutating: true },
  );
}
