import { FEATURE_CONTROLS_STATUS } from '../../../utils/constants.js'

const COLLECTION = 'feature-controls'

const featureControlDoc = (overrides = {}) => ({
  name: 'E2E_FEATURE',
  displayName: 'E2E feature',
  type: 'list-string',
  value: { default: ['a'], 'grant.grasslands': ['a', 'b'] },
  scopes: ['grant.grasslands'],
  description: 'e2e',
  owner: 'e2e',
  status: FEATURE_CONTROLS_STATUS.ACTIVE,
  ...overrides
})

describe('feature-control routes (e2e)', () => {
  let server

  beforeAll(async () => {
    const { createServer } = await import('../../../server.js')
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  afterEach(async () => {
    await server.db.collection(COLLECTION).deleteMany({})
  })

  const seed = (doc) => server.db.collection(COLLECTION).insertOne(doc)

  const get = (headers = {}) =>
    server.inject({
      method: 'GET',
      url: '/api/feature-control/E2E_FEATURE',
      headers
    })

  it('collapses the value to the default scope for a request with no version header', async () => {
    await seed(featureControlDoc())

    const res = await get()

    expect(res.statusCode).toBe(200)
    expect(res.result.value).toEqual(['a'])
    expect(res.headers['accept-version']).toBe('1')
  })

  it('returns the full scope-map for an Accept-Version: 2 request', async () => {
    await seed(featureControlDoc())

    const res = await get({ 'accept-version': '2' })

    expect(res.statusCode).toBe(200)
    expect(res.result.value).toEqual({
      default: ['a'],
      'grant.grasslands': ['a', 'b']
    })
    expect(res.headers['accept-version']).toBe('2')
  })

  it('serves the next version down when the requested version is unavailable', async () => {
    await seed(featureControlDoc())

    const res = await get({ 'accept-version': '3' })

    expect(res.statusCode).toBe(200)
    expect(res.result.value).toEqual({
      default: ['a'],
      'grant.grasslands': ['a', 'b']
    })
    expect(res.headers['accept-version']).toBe('2')
  })

  it('normalises a legacy scalar value on read without a backfill', async () => {
    await seed(featureControlDoc({ type: 'boolean', value: true }))

    const v1 = await get()
    expect(v1.result.value).toBe(true)

    const v2 = await get({ 'accept-version': '2' })
    expect(v2.result.value).toEqual({ default: true })
  })

  it('returns 404 for an unknown feature control', async () => {
    const res = await get()

    expect(res.statusCode).toBe(404)
  })
})
