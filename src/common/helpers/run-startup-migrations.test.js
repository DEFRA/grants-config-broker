import { runStartupMigrations } from './run-startup-migrations.js'

vi.mock('../../migrations/backfill-scope-map-values.js', () => ({
  backfillScopeMapValues: vi.fn()
}))

const { backfillScopeMapValues } =
  await import('../../migrations/backfill-scope-map-values.js')

const LOCK_KEY = 'migration:scope-map-backfill-v1'
const MIGRATION_ID = 'scope-map-backfill-v1'

const makeHarness = ({ marker = null, lock } = {}) => {
  const resolvedLock = lock === undefined ? { free: vi.fn() } : lock
  const migrations = {
    findOne: vi.fn((query) =>
      Promise.resolve(marker && marker.status === query.status ? marker : null)
    ),
    updateOne: vi.fn().mockResolvedValue({})
  }
  const db = { collection: vi.fn(() => migrations) }
  const locker = { lock: vi.fn().mockResolvedValue(resolvedLock) }
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
  return { db, migrations, locker, lock: resolvedLock, logger }
}

describe('runStartupMigrations', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    backfillScopeMapValues.mockResolvedValue({ migrated: 2, skipped: 1 })
  })

  it('runs the backfill under the lock and records the done marker when not yet applied', async () => {
    const { db, migrations, locker, lock, logger } = makeHarness()

    await runStartupMigrations(db, locker, logger)

    expect(locker.lock).toHaveBeenCalledWith(LOCK_KEY)
    expect(backfillScopeMapValues).toHaveBeenCalledWith(db, logger)
    expect(migrations.updateOne).toHaveBeenCalledWith(
      { _id: MIGRATION_ID },
      {
        $set: expect.objectContaining({
          status: 'done',
          migrated: 2,
          skipped: 1
        })
      },
      { upsert: true }
    )
    expect(lock.free).toHaveBeenCalledOnce()
  })

  it('skips the backfill when the done marker already exists and frees the lock', async () => {
    const { db, migrations, locker, lock, logger } = makeHarness({
      marker: { _id: MIGRATION_ID, status: 'done' }
    })

    await runStartupMigrations(db, locker, logger)

    expect(backfillScopeMapValues).not.toHaveBeenCalled()
    expect(migrations.updateOne).not.toHaveBeenCalled()
    expect(lock.free).toHaveBeenCalledOnce()
  })

  it('skips entirely when the lock is held by another instance', async () => {
    const { db, locker, logger } = makeHarness({ lock: null })

    await runStartupMigrations(db, locker, logger)

    expect(backfillScopeMapValues).not.toHaveBeenCalled()
    expect(db.collection).not.toHaveBeenCalled()
  })

  it('records a failed marker, frees the lock, and does not throw when the backfill fails', async () => {
    const { db, migrations, locker, lock, logger } = makeHarness()
    backfillScopeMapValues.mockRejectedValue(new Error('boom'))

    await expect(
      runStartupMigrations(db, locker, logger)
    ).resolves.toBeUndefined()

    expect(migrations.updateOne).toHaveBeenCalledWith(
      { _id: MIGRATION_ID },
      { $set: expect.objectContaining({ status: 'failed', error: 'boom' }) },
      { upsert: true }
    )
    expect(lock.free).toHaveBeenCalledOnce()
    expect(logger.error).toHaveBeenCalled()
  })

  it('retries the backfill when the previous run left a failed marker', async () => {
    const { db, locker, logger } = makeHarness({
      marker: { _id: MIGRATION_ID, status: 'failed' }
    })

    await runStartupMigrations(db, locker, logger)

    expect(backfillScopeMapValues).toHaveBeenCalledWith(db, logger)
  })
})
