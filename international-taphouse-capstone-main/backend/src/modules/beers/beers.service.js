import { isUniqueViolation, withTransaction } from '../../db/tx.js';
import { diff, recordAudit } from '../../lib/audit.js';
import { conflict, notFound, unprocessable } from '../../lib/errors.js';
import * as queries from './beers.queries.js';

const DETAIL_FIELDS = ['name', 'brewery_id', 'style_id', 'abv', 'history', 'serving_type', 'ingredient_ids'];
const DUPLICATE = 'beers_brewery_name_serving_key';

// A beer is complete when it has the three things the menu import cannot
// supply: a style, at least one ingredient, and a history.
const isComplete = (beer) =>
  beer.style_id !== null && beer.ingredient_ids.length > 0 && Boolean(beer.history?.trim());

const sorted = (ids) => [...ids].sort((a, b) => a - b);

// Checks that every referenced row exists. `existingIngredientIds` are the
// ones already on the beer: a retired ingredient may stay but not be added.
async function checkReferences(client, beer, existingIngredientIds = []) {
  if (!(await queries.breweryExists(client, beer.brewery_id))) {
    throw unprocessable('No such brewery', { brewery_id: 'no such brewery' });
  }
  if (beer.style_id !== null && !(await queries.styleExists(client, beer.style_id))) {
    throw unprocessable('No such style', { style_id: 'no such style' });
  }

  const found = await queries.findIngredients(client, beer.ingredient_ids);
  const byId = new Map(found.map((row) => [row.id, row]));
  for (const id of beer.ingredient_ids) {
    const ingredient = byId.get(id);
    if (!ingredient) {
      throw unprocessable(`No such ingredient: ${id}`, { ingredient_ids: `no such ingredient: ${id}` });
    }
    if (!ingredient.is_active && !existingIngredientIds.includes(id)) {
      throw unprocessable(`Ingredient ${id} is retired`, { ingredient_ids: `ingredient ${id} is retired` });
    }
  }
}

// Turns the unique-constraint failure into the 409 the spec describes,
// carrying the id of the beer that already exists.
async function asDuplicate(pool, err, beer) {
  if (!isUniqueViolation(err, DUPLICATE)) return err;
  const existingId = await queries.findBeerId(pool, beer);
  return conflict('That beer already exists for this brewery and serving type', { existing_id: existingId });
}

export async function createBeer(pool, staffUser, input) {
  const beer = { ...input, ingredient_ids: sorted(input.ingredient_ids) };
  beer.details_complete = isComplete(beer);

  try {
    return await withTransaction(pool, async (client) => {
      await checkReferences(client, beer);
      const id = await queries.insertBeer(client, beer, staffUser.id);
      await queries.replaceBeerIngredients(client, id, beer.ingredient_ids);
      await recordAudit(client, {
        staffUserId: staffUser.id,
        action: 'beer.create',
        entityType: 'beer',
        entityId: id,
        changes: diff(null, beer, DETAIL_FIELDS),
      });
      return queries.getBeerById(client, id);
    });
  } catch (err) {
    throw await asDuplicate(pool, err, beer);
  }
}

export async function updateBeer(pool, staffUser, id, input) {
  let merged;
  try {
    return await withTransaction(pool, async (client) => {
      const before = await queries.lockBeer(client, id);
      if (!before) throw notFound('No such beer');

      merged = { ...before, ...input };
      merged.ingredient_ids = sorted(merged.ingredient_ids);

      const changes = diff(before, merged, DETAIL_FIELDS);
      if (Object.keys(changes).length === 0) return queries.getBeerById(client, id);

      if (changes.serving_type && before.tap_number !== null) {
        throw unprocessable(
          `This beer is on tap ${before.tap_number}; empty the tap before changing its serving type`,
          { serving_type: 'cannot change while the beer is on a tap' },
        );
      }

      await checkReferences(client, merged, before.ingredient_ids);
      merged.details_complete = isComplete(merged);

      await queries.updateBeerDetails(client, id, merged, staffUser.id);
      if (changes.ingredient_ids) await queries.replaceBeerIngredients(client, id, merged.ingredient_ids);
      await recordAudit(client, {
        staffUserId: staffUser.id,
        action: 'beer.update',
        entityType: 'beer',
        entityId: id,
        changes,
      });
      return queries.getBeerById(client, id);
    });
  } catch (err) {
    throw await asDuplicate(pool, err, merged);
  }
}

export async function archiveBeer(pool, staffUser, id) {
  return withTransaction(pool, async (client) => {
    const beer = await queries.lockBeer(client, id);
    if (!beer) throw notFound('No such beer');
    if (beer.status === 'archived') throw unprocessable('This beer is already archived');
    if (beer.tap_number !== null) {
      throw unprocessable(`This beer is on tap ${beer.tap_number}; empty the tap to archive it`);
    }

    await queries.setBeerLifecycle(client, id, { status: 'archived', tapNumber: null }, staffUser.id);
    await recordAudit(client, {
      staffUserId: staffUser.id,
      action: 'beer.archive',
      entityType: 'beer',
      entityId: id,
      changes: { status: { before: 'available', after: 'archived' } },
    });
    return queries.getBeerById(client, id);
  });
}

export async function restoreBeer(pool, staffUser, id) {
  return withTransaction(pool, async (client) => {
    const beer = await queries.lockBeer(client, id);
    if (!beer) throw notFound('No such beer');
    if (beer.status !== 'archived') throw unprocessable('This beer is not archived');

    await queries.setBeerLifecycle(client, id, { status: 'available', tapNumber: null }, staffUser.id);
    await recordAudit(client, {
      staffUserId: staffUser.id,
      action: 'beer.restore',
      entityType: 'beer',
      entityId: id,
      changes: { status: { before: 'archived', after: 'available' } },
    });
    return queries.getBeerById(client, id);
  });
}
