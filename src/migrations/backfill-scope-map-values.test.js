import { backfillScopeMapValues } from './backfill-scope-map-values.js'

const makeDb = (docs) => {
  const updates = []
  const collection = {
    find: () => ({ toArray: async () => docs }),
    updateOne: async (filter, update) => {
      updates.push({ filter, update })
      return { modifiedCount: 1 }
    }
  }
  return { db: { collection: () => collection }, updates }
}

const logger = { info: () => {}, warn: () => {}, error: () => {} }

describe('backfillScopeMapValues', () => {
  it('wraps a scalar value into the default scope and records a history note', async () => {
    const { db, updates } = makeDb([{ _id: 1, name: 'A', value: true }])

    const result = await backfillScopeMapValues(db, logger)

    expect(updates).toHaveLength(1)
    expect(updates[0].filter).toEqual({
      _id: 1,
      value: { $not: { $type: 'object' } }
    })
    expect(updates[0].update.$set).toEqual({ value: { default: true } })
    expect(updates[0].update.$push.history).toEqual(
      expect.objectContaining({
        value: { default: true },
        setBy: 'system-migration',
        note: 'Backfilled scalar value into default scope'
      })
    )
    expect(result).toEqual({ migrated: 1, skipped: 0 })
  })

  it('wraps a list value into the default scope', async () => {
    const { db, updates } = makeDb([{ _id: 2, name: 'B', value: ['x', 'y'] }])

    const result = await backfillScopeMapValues(db, logger)

    expect(updates[0].update.$set).toEqual({ value: { default: ['x', 'y'] } })
    expect(result).toEqual({ migrated: 1, skipped: 0 })
  })

  it('skips a doc whose value is already a scope-map', async () => {
    const { db, updates } = makeDb([
      { _id: 3, name: 'C', value: { default: 1, 'grant.x': 2 } }
    ])

    const result = await backfillScopeMapValues(db, logger)

    expect(updates).toHaveLength(0)
    expect(result).toEqual({ migrated: 0, skipped: 1 })
  })

  it('migrates scalars and skips maps in a mixed collection', async () => {
    const { db, updates } = makeDb([
      { _id: 1, name: 'A', value: 'scalar' },
      { _id: 2, name: 'B', value: { default: 'already' } }
    ])

    const result = await backfillScopeMapValues(db, logger)

    expect(updates).toHaveLength(1)
    expect(updates[0].filter).toEqual({
      _id: 1,
      value: { $not: { $type: 'object' } }
    })
    expect(result).toEqual({ migrated: 1, skipped: 1 })
  })

  it('guards the update so a value already turned into a scope-map mid-run is not overwritten', async () => {
    const { db, updates } = makeDb([{ _id: 1, name: 'A', value: 42 }])

    await backfillScopeMapValues(db, logger)

    expect(updates[0].filter.value).toEqual({ $not: { $type: 'object' } })
  })
})
