const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// { field: { before, after } } for each listed field whose value differs.
// Pass before = null to describe a newly created row.
export function diff(before, after, fields) {
  const changes = {};
  for (const field of fields) {
    const from = before ? before[field] : null;
    const to = after[field] ?? null;
    if (!same(from ?? null, to)) changes[field] = { before: from ?? null, after: to };
  }
  return changes;
}

// Must be called with the same client as the change it describes, so the
// audit row commits or rolls back together with it.
export async function recordAudit(client, { staffUserId, action, entityType, entityId, changes }) {
  await client.query(
    `INSERT INTO audit_log (staff_user_id, action, entity_type, entity_id, changes)
     VALUES ($1, $2, $3, $4, $5)`,
    [staffUserId, action, entityType, entityId, JSON.stringify(changes)],
  );
}
