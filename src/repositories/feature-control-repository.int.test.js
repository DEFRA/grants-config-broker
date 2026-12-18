import { MongoClient } from 'mongodb'
import {
  getFeatureControlByName,
  getFeatureControlDetailedByName,
  storeFeatureControl,
  updateFeatureControlValue
} from './feature-control-repository.js'

const COLLECTION = 'feature-controls'

const scopeMapControl = (overrides = {}) => ({
  name: 'INT_FC',
  displayName: 'Int feature',
  type: 'list-string',
  value: { default: ['a'], 'grant.grasslands': ['a', 'b'] },
  scopes: ['grant.grasslands'],
  description: 'int',
  owner: 'int',
  history: [],
  ...overrides
})

describe('feature-control-repository (integration)', () => {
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

  it('round-trips a scope-map value through the active projection', async () => {
    await storeFeatureControl(scopeMapControl(), db)

    const result = await getFeatureControlByName('INT_FC', db)

    expect(result.value).toEqual({
      default: ['a'],
      'grant.grasslands': ['a', 'b']
    })
    expect(result.scopes).toEqual(['grant.grasslands'])
  })

  it('returns the scope-map and history via the detailed projection', async () => {
    await storeFeatureControl(scopeMapControl(), db)

    const result = await getFeatureControlDetailedByName('INT_FC', db)

    expect(result.value).toEqual({
      default: ['a'],
      'grant.grasslands': ['a', 'b']
    })
    expect(Array.isArray(result.history)).toBe(true)
  })

  it('persists an updated scope-map value and pushes a history entry', async () => {
    await storeFeatureControl(scopeMapControl(), db)

    const newValue = { default: ['a'], 'grant.grasslands': ['a', 'b', 'c'] }
    await updateFeatureControlValue(
      {
        name: 'INT_FC',
        user: 'editor',
        value: newValue,
        note: 'add c to grasslands',
        changeToValue: 'Value: added: c',
        notificationEmitted: true
      },
      db
    )

    const stored = await getFeatureControlDetailedByName('INT_FC', db)
    expect(stored.value).toEqual(newValue)
    expect(stored.history).toHaveLength(1)
    expect(stored.history[0]).toMatchObject({
      value: newValue,
      setBy: 'editor',
      note: 'add c to grasslands'
    })
  })
})
