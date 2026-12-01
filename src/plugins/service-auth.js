import Jwt from '@hapi/jwt'
import Boom from '@hapi/boom'
import { config } from '../config.js'
import { getLogger } from '../common/helpers/logging/logger.js'

import { LOCAL_SUBJECT } from '../utils/constants.js'

const logger = getLogger()

export const serviceAuth = {
  plugin: {
    name: 'service-auth',
    register: async (server) => {
      await server.register(Jwt)

      const isLocalEnvironment = config.get('cdpEnvironment') === 'local'

      // Deployed environments are expected to provide the CDP JWT config
      // (issuer, JWKS). Locally there is none, so skip the strategy and bypass
      // auth instead of failing to register @hapi/jwt.
      if (!isLocalEnvironment) {
        const allowedServices = config
          .get('serviceAuth.allowedServices')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)

        server.auth.strategy('service-jwt', 'jwt', {
          keys: {
            uri: config.get('serviceAuth.jwksUri')
          },
          verify: {
            aud: config.get('serviceAuth.audience'),
            iss: config.get('serviceAuth.issuer'),
            sub: false
          },
          validate: (artifacts) => {
            logger.info('Validating service JWT')
            const sub = artifacts.decoded.payload.sub

            if (!sub) {
              logger.warn('Service-to-service auth rejected: missing sub claim')
              throw Boom.unauthorized()
            }

            const serviceName = sub.split('/').pop()
            if (
              allowedServices.length > 0 &&
              !allowedServices.includes(serviceName)
            ) {
              logger.warn(
                `Service-to-service auth rejected: service '${serviceName}' is not in allowed list`
              )
              throw Boom.unauthorized()
            }

            return { isValid: true, credentials: { sub, serviceName } }
          }
        })
      }

      addServiceAccessPreHandler(server)

      server.auth.scheme('service-custom', () => ({
        authenticate: async (request, h) => {
          if (isLocalEnvironment) {
            return h.authenticated({
              credentials: { authenticated: true, serviceName: LOCAL_SUBJECT }
            })
          }

          const authorizationHeader = request.headers.authorization

          if (!authorizationHeader?.startsWith('Bearer ')) {
            throw Boom.unauthorized()
          }

          const { credentials } = await server.auth.test('service-jwt', request)
          return h.authenticated({
            credentials: { ...credentials, authenticated: true, type: 'jwt' }
          })
        }
      }))
      server.auth.strategy('service', 'service-custom')
      server.auth.default('service')
    }
  }
}

const addServiceAccessPreHandler = (server) => {
  server.ext('onPreHandler', (request, h) => {
    const allowedSubjects =
      request.route.settings.plugins?.['service-auth']?.allowedSubjects

    if (allowedSubjects) {
      const { serviceName } = request.auth.credentials
      // Local services are always allowed, for testing purposes.
      const isAllowed =
        serviceName === LOCAL_SUBJECT || allowedSubjects.includes(serviceName)

      if (!isAllowed) {
        logger.warn(
          `Access denied for subject '${serviceName}' to restricted endpoint '${request.path}'`
        )
        throw Boom.forbidden()
      }
    }

    return h.continue
  })
}
