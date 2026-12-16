import { MongoClient } from 'mongodb'
import { backfillScopeMapValues } from './backfill-scope-map-values.js'

const COLLECTION = 'feature-controls'
const logger = { info: () => {}, warn: () => {}, error: () => {} }

describe('backfillScopeMapValues (integration)', () => {
  let client
  let db

  beforeAll(async () => {
    client = await MongoClient.connect(process.env.MONGO_URI)
    db = client.db('grants-config-broker')
  })

  afterAll(async () => {
    await client.close()
  })

  afterEach(async () => {
    await db.collection(COLLECTION).deleteMany({})
  })

  it('wraps scalar values into the default scope and records a history note', async () => {
    await db.collection(COLLECTION).insertOne({
      name: 'SCALAR_FC',
      value: true,
      type: 'boolean',
      history: []
    })

    const result = await backfillScopeMapValues(db, logger)

    const stored = await db
      .collection(COLLECTION)
      .findOne({ name: 'SCALAR_FC' })
    expect(stored.value).toEqual({ default: true })
    expect(stored.history).toHaveLength(1)
    expect(stored.history[0]).toMatchObject({
      value: { default: true },
      setBy: 'system-migration',
      note: 'Backfilled scalar value into default scope'
    })
    expect(result).toEqual({ migrated: 1, skipped: 0 })
  })

  it('leaves documents that are already scope-maps untouched', async () => {
    await db.collection(COLLECTION).insertOne({
      name: 'MAP_FC',
      value: { default: [1], 'grant.x': [1, 2] },
      type: 'list-number',
      history: []
    })

    const result = await backfillScopeMapValues(db, logger)

    const stored = await db.collection(COLLECTION).findOne({ name: 'MAP_FC' })
    expect(stored.value).toEqual({ default: [1], 'grant.x': [1, 2] })
    expect(stored.history).toHaveLength(0)
    expect(result).toEqual({ migrated: 0, skipped: 1 })
  })

  it('is idempotent across repeated runs', async () => {
    await db
      .collection(COLLECTION)
      .insertOne({ name: 'SCALAR_FC', value: 'x', type: 'string', history: [] })

    await backfillScopeMapValues(db, logger)
    const secondRun = await backfillScopeMapValues(db, logger)

    const stored = await db
      .collection(COLLECTION)
      .findOne({ name: 'SCALAR_FC' })
    expect(stored.value).toEqual({ default: 'x' })
    expect(stored.history).toHaveLength(1)
    expect(secondRun).toEqual({ migrated: 0, skipped: 1 })
  })
})
