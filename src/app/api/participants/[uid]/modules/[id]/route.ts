import { withTransaction } from '../../../../../../server/mongo/tx';
import { apiHandler, parseModuleId, readJson } from '../../../../../../server/http';
import {
  ApiError,
  completeModule,
  currentEditReason,
  patchModule,
  reopenModule,
  saveDraft,
  setCompletedAt,
} from '../../../../../../server/participants';

type Ctx = { params: Promise<{ uid: string; id: string }> };

/** Save field changes: `{ patch: { field: value, ... } }` (shallow merge into the module). */
export async function PATCH(req: Request, { params }: Ctx) {
  const { uid, id: rawId } = await params;
  return apiHandler(
    async (user) => {
      const id = parseModuleId(rawId);
      const body = await readJson(req);
      await withTransaction({ userId: user.id }, async (c) => {
        const reason = await currentEditReason(c, uid, id);
        if (reason) c.setReason(reason);
        await patchModule(c, user, uid, id, body.patch);
      });
      return { ok: true };
    },
    { mutating: true },
  );
}

/** Module actions: `{ action: 'draft' | 'complete' | 'reopen' | 'completedAt', reason?, completedAt? }` */
export async function POST(req: Request, { params }: Ctx) {
  const { uid, id: rawId } = await params;
  return apiHandler(
    async (user) => {
      const id = parseModuleId(rawId);
      const body = await readJson(req);
      const action = body.action;
      const reasonText = typeof body.reason === 'string' ? body.reason.trim() : '';

      const participant = await withTransaction({ userId: user.id, reason: action === 'reopen' ? reasonText : undefined }, async (c) => {
        if (action === 'draft') return saveDraft(c, user, uid, id);
        if (action === 'complete') {
          const reason = await currentEditReason(c, uid, id);
          if (reason) c.setReason(reason);
          return completeModule(c, user, uid, id);
        }
        if (action === 'reopen') return reopenModule(c, user, uid, id, reasonText);
        if (action === 'completedAt') return setCompletedAt(c, user, uid, id, body.completedAt, reasonText);
        throw new ApiError(400, 'Unknown action');
      });
      return { participant };
    },
    { mutating: true },
  );
}
