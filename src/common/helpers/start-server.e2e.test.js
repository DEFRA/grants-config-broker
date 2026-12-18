import hapi from '@hapi/hapi'

vi.mock('../../plugins/service-auth.js')

const mockLogger = {
  info: vi.fn(),
  error: vi.fn()
}

describe('#startServer', () => {
  let createServerSpy
  let hapiServerSpy
  let deployNewVersionSpy
  let loggerSpy
  let notifySpy
  let startServerImport
  let createServerImport
  let deployNewVersionImport
  let loggerImport
  let notifyImport
  let server

  beforeAll(async () => {
    vi.stubEnv('PORT', '3098')
    createServerImport = await import('../../server.js')
    startServerImport = await import('./start-server.js')
    deployNewVersionImport = await import('../../check-file-based-releases.js')
    loggerImport = await import('./logging/logger.js')
    notifyImport = await import('../../messaging/outbound/notify-version.js')

    createServerSpy = vi.spyOn(createServerImport, 'createServer')
    hapiServerSpy = vi.spyOn(hapi, 'server')
    deployNewVersionSpy = vi.spyOn(
      deployNewVersionImport,
      'checkReleaseFileForVersionDeployment'
    )
    loggerSpy = vi.spyOn(loggerImport, 'getLogger')
    notifySpy = vi.spyOn(notifyImport, 'notifyVersion')
  })

  afterEach(async () => {
    if (server) {
      await server.stop()
    }
  })

  afterAll(() => {
    vi.resetAllMocks()
  })

  describe('When server starts', () => {
    test('starts up the server as expected', async () => {
      server = await startServerImport.startServer()

      expect(createServerSpy).toHaveBeenCalled()
      expect(hapiServerSpy).toHaveBeenCalled()
    })

    test('sends out notifications when a version is deployed', async () => {
      deployNewVersionSpy.mockResolvedValue([
        { grant: 'example-grant', version: '0.0.1' }
      ])
      loggerSpy.mockReturnValue(mockLogger)
      notifySpy.mockResolvedValue(true)

      await startServerImport.startServer()

      expect(createServerSpy).toHaveBeenCalled()
      expect(hapiServerSpy).toHaveBeenCalled()
      // The Hapi `start` event handler is fire-and-forget (core.js emits it
      // without awaiting), so poll until the detached handler has notified.
      await vi.waitFor(
        () =>
          expect(notifySpy).toHaveBeenCalledWith(
            {
              grant: 'example-grant',
              version: '0.0.1'
            },
            'system',
            mockLogger
          ),
        { timeout: 5000 }
      )
    })
  })

  describe('When server start fails', () => {
    test('logs a failed startup message', async () => {
      createServerSpy.mockRejectedValue(new Error('Server failed to start'))

      await expect(startServerImport.startServer()).rejects.toThrow(
        'Server failed to start'
      )
    })
  })
})
