import Hapi from '@hapi/hapi'
import { StatusCodes } from 'http-status-codes'
import { serviceAuth } from './service-auth.js'
import { config } from '../config.js'
import { LOCAL_SUBJECT } from '../utils/constants.js'

vi.mock('../config.js')

vi.mock('../common/helpers/logging/logger.js', () => {
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
  return {
    getLogger: vi.fn(() => logger)
  }
})

describe('serviceAuth plugin', () => {
  let server
  const defaultConfigValues = {
    'serviceAuth.allowedServices': '',
    'serviceAuth.jwksUri': 'http://jwks',
    'serviceAuth.audience': 'test-audience',
    'serviceAuth.issuer': 'test-issuer',
    cdpEnvironment: 'prod',
    log: {
      isEnabled: false,
      redact: [],
      level: 'silent',
      format: 'pino-pretty'
    },
    serviceName: 'test',
    serviceVersion: '1.0.0'
  }

  beforeEach(async () => {
    vi.clearAllMocks()
    server = Hapi.server()
    config.get.mockImplementation((key) => defaultConfigValues[key] ?? null)
  })

  afterEach(async () => {
    if (server) await server.stop()
  })

  describe('plugin registration', () => {
    it('should register successfully', async () => {
      await server.register(serviceAuth)
    })
  })

  describe('auth bypasses', () => {
    it('should bypass auth in local environment', async () => {
      config.get.mockImplementation((key) => {
        if (key === 'cdpEnvironment') return 'local'
        return defaultConfigValues[key] ?? null
      })

      await server.register(serviceAuth)
      server.route({
        method: 'GET',
        path: '/t',
        handler: () => 'ok',
        options: { auth: 'service' }
      })

      const res = await server.inject({ method: 'GET', url: '/t' })
      expect(res.statusCode).toBe(StatusCodes.OK)
    })
  })

  describe('bearer header handling', () => {
    beforeEach(async () => {
      await server.register(serviceAuth)
      server.route({
        method: 'GET',
        path: '/t',
        handler: () => 'ok',
        options: { auth: 'service' }
      })
    })

    it('should fail with missing bearer prefix', async () => {
      const res = await server.inject({
        method: 'GET',
        url: '/t',
        headers: { authorization: 'NOT_BEARER token' }
      })

      expect(res.statusCode).toBe(StatusCodes.UNAUTHORIZED)
    })
  })

  describe('jwt strategy registration', () => {
    const registerAgainstMock = async () => {
      const strategy = vi.fn()
      const mockServer = {
        register: vi.fn(),
        ext: vi.fn(),
        auth: { strategy, scheme: vi.fn(), default: vi.fn() }
      }
      await serviceAuth.plugin.register(mockServer)
      return strategy
    }

    it('should register the service-jwt strategy in a deployed environment', async () => {
      const strategy = await registerAgainstMock()

      expect(strategy).toHaveBeenCalledWith(
        'service-jwt',
        'jwt',
        expect.anything()
      )
    })

    it('should not register the service-jwt strategy locally', async () => {
      config.get.mockImplementation((key) => {
        if (key === 'cdpEnvironment') return 'local'
        return defaultConfigValues[key] ?? null
      })

      const strategy = await registerAgainstMock()

      expect(strategy).not.toHaveBeenCalledWith(
        'service-jwt',
        'jwt',
        expect.anything()
      )
    })
  })

  describe('jwt auth validate', () => {
    let capturedValidate

    const setupMockServer = async () => {
      const mockServer = {
        register: vi.fn(),
        ext: vi.fn(),
        auth: {
          strategy: vi.fn((name, _type, options) => {
            if (name === 'service-jwt') capturedValidate = options.validate
          }),
          scheme: vi.fn(),
          default: vi.fn()
        }
      }
      await serviceAuth.plugin.register(mockServer)
      return mockServer
    }

    it('should validate a correct token', async () => {
      await setupMockServer()

      const res = await capturedValidate({
        decoded: { payload: { sub: 's/test' } }
      })

      expect(res.isValid).toBe(true)
      expect(res.credentials).toEqual({ sub: 's/test', serviceName: 'test' })
    })

    it('should reject tokens missing the sub claim', async () => {
      await setupMockServer()
      await expect(
        async () => await capturedValidate({ decoded: { payload: {} } })
      ).rejects.toThrow()
    })

    it('should reject services not in the allowed list', async () => {
      config.get.mockImplementation((key) => {
        if (key === 'serviceAuth.allowedServices') return 'other'
        return defaultConfigValues[key] ?? null
      })

      await setupMockServer()
      await expect(
        async () =>
          await capturedValidate({ decoded: { payload: { sub: 's/test' } } })
      ).rejects.toThrow()
    })
  })

  describe('subject-based access control', () => {
    let preHandler
    const h = { continue: Symbol('continue') }

    const capturePreHandler = async () => {
      const mockServer = {
        register: vi.fn(),
        ext: vi.fn((name, handler) => {
          if (name === 'onPreHandler') preHandler = handler
        }),
        auth: {
          strategy: vi.fn(),
          scheme: vi.fn(),
          default: vi.fn()
        }
      }
      await serviceAuth.plugin.register(mockServer)
    }

    const requestFor = (serviceName, allowedSubjects) => ({
      path: '/restricted',
      route: {
        settings: {
          plugins: allowedSubjects
            ? { 'service-auth': { allowedSubjects } }
            : {}
        }
      },
      auth: { credentials: { serviceName } }
    })

    beforeEach(async () => {
      await capturePreHandler()
    })

    it('should allow access if serviceName is in allowedSubjects', async () => {
      const result = preHandler(
        requestFor('grants-config-browser', ['grants-config-browser']),
        h
      )
      expect(result).toBe(h.continue)
    })

    it('should deny access if serviceName is not in allowedSubjects', async () => {
      expect(() =>
        preHandler(requestFor('wrong-service', ['grants-config-browser']), h)
      ).toThrow()
    })

    it('should always allow the local subject', async () => {
      const result = preHandler(
        requestFor(LOCAL_SUBJECT, ['grants-config-browser']),
        h
      )
      expect(result).toBe(h.continue)
    })

    it('should allow access when the route has no allowedSubjects', async () => {
      const result = preHandler(requestFor('any-service'), h)
      expect(result).toBe(h.continue)
    })
  })
})
