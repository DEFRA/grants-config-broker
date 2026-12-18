import { isScopeMap, toScopeMap } from '../utils/scope-value.js'

const FEATURE_CONTROL_COLLECTION = 'feature-controls'

/**
 * Backfill feature-control documents whose `value` is a bare scalar or list
 * into the scope-map shape `{ default: <value> }`. Idempotent: documents whose
 * `value` is already a scope-map are left untouched.
 *
 * @param {import('mongodb').Db} db - The broker database.
 * @param {{info: Function, warn: Function, error: Function}} logger
 * @returns {Promise<{migrated: number, skipped: number}>} How many documents
 *   were migrated and how many were already in the scope-map shape.
 */
export const backfillScopeMapValues = async (db, logger) => {
  const collection = db.collection(FEATURE_CONTROL_COLLECTION)
  const docs = await collection.find({}).toArray()

  let migrated = 0
  let skipped = 0

  for (const doc of docs) {
    if (isScopeMap(doc.value)) {
      skipped++
      continue
    }

    const value = toScopeMap(doc.value)
    // Guard against the read-vs-write race: if a live per-scope write turned
    // this document into a scope-map (a BSON object) between our read and this
    // update, the filter no longer matches and we leave that write untouched.
    await collection.updateOne(
      { _id: doc._id, value: { $not: { $type: 'object' } } },
      {
        $set: { value },
        $push: {
          history: {
            value,
            setBy: 'system-migration',
            dateTime: new Date(),
            note: 'Backfilled scalar value into default scope',
            changeToValue: `Value: ${JSON.stringify(value)}`,
            notificationEmitted: false
          }
        }
      }
    )
    migrated++
  }

  logger.info(
    `Scope-map backfill complete: ${migrated} migrated, ${skipped} skipped`
  )
  return { migrated, skipped }
}
