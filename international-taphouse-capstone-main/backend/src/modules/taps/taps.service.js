import { isUniqueViolation, withTransaction } from '../../db/tx.js';
import { recordAudit } from '../../lib/audit.js';
import { conflict, notFound, unprocessable } from '../../lib/errors.js';
import * as beers from '../beers/beers.queries.js';

// Archives whatever is on the tap. Returns the beer's id, or undefined if
// the tap was empty.
async function clearTap(client, staffUser, tapNumber) {
  const occupant = await beers.lockBeerOnTap(client, tapNumber);
  if (!occupant) return undefined;

  await beers.setBeerLifecycle(client, occupant.id, { status: 'archived', tapNumber: null }, staffUser.id);
  await recordAudit(client, {
    staffUserId: staffUser.id,
    action: 'tap.remove',
    entityType: 'beer',
    entityId: occupant.id,
    changes: {
      tap_number: { before: tapNumber, after: null },
      status: { before: 'available', after: 'archived' },
    },
  });
  return occupant.id;
}

// The keg change (spec §4.2): the incoming beer goes on the tap and the beer
// it replaces is archived, in one transaction.
export async function assignTap(pool, staffUser, tapNumber, beerId) {
  try {
    return await withTransaction(pool, async (client) => {
      const incoming = await beers.lockBeer(client, beerId);
      if (!incoming) throw notFound('No such beer');
      if (incoming.serving_type !== 'draft') {
        throw unprocessable('Only draft beers can go on a tap', { beer_id: 'not a draft beer' });
      }
      if (incoming.tap_number === tapNumber) {
        return { incoming: await beers.getBeerById(client, beerId), outgoing: null };
      }
      if (incoming.tap_number !== null) {
        throw unprocessable(
          `This beer is already on tap ${incoming.tap_number}; empty that tap first`,
          { beer_id: `already on tap ${incoming.tap_number}` },
        );
      }

      // Clear first: the unique index allows one beer per tap.
      const outgoingId = await clearTap(client, staffUser, tapNumber);

      await beers.setBeerLifecycle(client, beerId, { status: 'available', tapNumber }, staffUser.id);
      const changes = { tap_number: { before: null, after: tapNumber } };
      if (incoming.status === 'archived') changes.status = { before: 'archived', after: 'available' };
      await recordAudit(client, {
        staffUserId: staffUser.id,
        action: 'tap.assign',
        entityType: 'beer',
        entityId: beerId,
        changes,
      });

      return {
        incoming: await beers.getBeerById(client, beerId),
        outgoing: outgoingId ? await beers.getBeerById(client, outgoingId) : null,
      };
    });
  } catch (err) {
    // Two staff assigned the same empty tap at the same moment.
    if (isUniqueViolation(err, 'beers_tap_number_key')) {
      throw conflict(`Tap ${tapNumber} was just assigned by someone else; reload and try again`);
    }
    throw err;
  }
}

export async function emptyTap(pool, staffUser, tapNumber) {
  return withTransaction(pool, async (client) => {
    const outgoingId = await clearTap(client, staffUser, tapNumber);
    return { outgoing: outgoingId ? await beers.getBeerById(client, outgoingId) : null };
  });
}
