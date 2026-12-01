import { isUniqueViolation, withTransaction } from '../../db/tx.js';
import { diff, recordAudit } from '../../lib/audit.js';
import { conflict, notFound } from '../../lib/errors.js';
import * as queries from './lookups.queries.js';

// Names are unique in all three lists; report the row that already has it.
async function asDuplicate(pool, err, lookup, name) {
  if (!isUniqueViolation(err)) return err;
  const existingId = await queries.findIdByName(pool, lookup, name);
  return conflict(`A ${lookup.entityType} with that name already exists`, { existing_id: existingId });
}

export async function createRow(pool, staffUser, lookup, input) {
  try {
    return await withTransaction(pool, async (client) => {
      const row = await queries.insertRow(client, lookup, input);
      await recordAudit(client, {
        staffUserId: staffUser.id,
        action: `${lookup.entityType}.create`,
        entityType: lookup.entityType,
        entityId: row.id,
        changes: diff(null, row, lookup.columns),
      });
      return row;
    });
  } catch (err) {
    throw await asDuplicate(pool, err, lookup, input.name);
  }
}

export async function updateRow(pool, staffUser, lookup, id, input) {
  try {
    return await withTransaction(pool, async (client) => {
      const before = await queries.lockRow(client, lookup, id);
      if (!before) throw notFound(`No such ${lookup.entityType}`);

      const merged = { ...before, ...input };
      const changes = diff(before, merged, lookup.columns);
      if (Object.keys(changes).length === 0) return before;

      const row = await queries.updateRow(client, lookup, id, merged);
      await recordAudit(client, {
        staffUserId: staffUser.id,
        action: `${lookup.entityType}.update`,
        entityType: lookup.entityType,
        entityId: id,
        changes,
      });
      return row;
    });
  } catch (err) {
    throw await asDuplicate(pool, err, lookup, input.name);
  }
}
