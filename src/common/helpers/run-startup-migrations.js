import { backfillScopeMapValues } from '../../migrations/backfill-scope-map-values.js'

const MIGRATIONS_COLLECTION = 'migrations'
const SCOPE_MAP_MIGRATION = 'scope-map-backfill-v1'
const LOCK_KEY = `migration:${SCOPE_MAP_MIGRATION}`

/**
 * Run data migrations once at startup, safely across the several broker
 * instances in an environment. A mongo-lock serialises the instances (and is
 * auto-freed by the library if a holder crashes); a marker document in the
 * `migrations` collection makes each migration run only once, so subsequent
 * startups skip the work entirely. A migration failure is logged and
 * swallowed — reads already cope with un-migrated scalars, so a hiccup here
 * must never stop the broker from starting.
 *
 * @param {import('mongodb').Db} db
 * @param {{lock: Function}} locker - the decorated mongo-locks LockManager.
 * @param {{info: Function, warn: Function, error: Function}} logger
 */
export const runStartupMigrations = async (db, locker, logger) => {
  let lock
  try {
    lock = await locker.lock(LOCK_KEY)
  } catch (err) {
    logger.error(
      err,
      'Could not acquire the startup migration lock; continuing to start the broker'
    )
    return
  }

  if (!lock) {
    logger.info(
      'Startup migrations are being run by another instance; skipping'
    )
    return
  }

  try {
    await applyScopeMapBackfill(db, logger)
  } catch (err) {
    logger.error(
      err,
      'Startup migrations failed; continuing to start the broker'
    )
    await recordMigrationFailure(db, logger, err)
  } finally {
    await lock.free()
  }
}

const recordMigrationFailure = async (db, logger, err) => {
  try {
    await db.collection(MIGRATIONS_COLLECTION).updateOne(
      { _id: SCOPE_MAP_MIGRATION },
      {
        $set: { status: 'failed', failedAt: new Date(), error: err.message }
      },
      { upsert: true }
    )
  } catch (markerErr) {
    logger.error(markerErr, 'Could not record the startup migration failure')
  }
}

const applyScopeMapBackfill = async (db, logger) => {
  const migrations = db.collection(MIGRATIONS_COLLECTION)

  const applied = await migrations.findOne({
    _id: SCOPE_MAP_MIGRATION,
    status: 'done'
  })
  if (applied) {
    logger.info(`Migration ${SCOPE_MAP_MIGRATION} already applied; skipping`)
    return
  }

  const { migrated, skipped } = await backfillScopeMapValues(db, logger)

  await migrations.updateOne(
    { _id: SCOPE_MAP_MIGRATION },
    { $set: { status: 'done', completedAt: new Date(), migrated, skipped } },
    { upsert: true }
  )
}
