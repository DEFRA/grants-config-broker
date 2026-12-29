import { StatusCodes } from 'http-status-codes'
import { FEATURE_CONTROLS_STATUS } from '../../../utils/constants.js'
import {
  getFeatureControlByNameHandler,
  getFeatureControlsHandler,
  postAddFeatureControlHandler,
  putUpdateFeatureControlStatusHandler,
  putUpdateFeatureControlValueHandler
} from './feature-control-handlers.js'
import {
  getFeatureControlByName,
  getFeatureControlDetailedByName,
  getFeatureControls,
  updateFeatureControlStatus,
  updateFeatureControlValue
} from '../../../repositories/feature-control-repository.js'
import { notifyFeatureControlUpdate } from '../../../messaging/outbound/notify-feature-control.js'
import { addOrUpdateFeatureControlDefinition } from '../../../service/feature-control-definition-processor.js'
import { publishEvent } from '../../../common/helpers/audit/event-publisher.js'

vi.mock('../../../repositories/feature-control-repository.js', () => ({
  getFeatureControlByName: vi.fn(),
  getFeatureControlDetailedByName: vi.fn(),
  getFeatureControls: vi.fn(),
  updateFeatureControlStatus: vi.fn(),
  updateFeatureControlValue: vi.fn()
}))

vi.mock('../../../messaging/outbound/notify-feature-control.js', () => ({
  notifyFeatureControlUpdate: vi.fn()
}))

vi.mock('../../../config.js', () => ({
  config: {
    get: vi.fn().mockReturnValue('dev')
  }
}))

vi.mock('../../../service/feature-control-definition-processor.js')

vi.mock('../../../common/helpers/audit/event-publisher.js', () => ({
  publishEvent: vi.fn()
}))

describe('feature-control-handlers', () => {
  const mockLogger = {
    info: vi.fn(),
    error: vi.fn(),
    setBindings: vi.fn()
  }
  const mockDb = {}
  const mockH = {
    response: vi.fn().mockReturnThis(),
    header: vi.fn().mockReturnThis(),
    code: vi.fn().mockReturnThis()
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('postAddFeatureControlHandler', () => {
    const payload = {
      name: 'ALLOW_LIST_WOODLANDS',
      type: 'list-number',
      initialValue: {
        default: [123],
        dev: [456]
      },
      scopes: ['grant.woodland'],
      description: 'Allow list for woodland grant',
      owner: 'Woodland team',
      expiryDate: new Date('2028-01-01'),
      createdBy: 'user1',
      roleRequired: { default: ['grant.view'] }
    }
    const mockRequest = {
      payload,
      logger: mockLogger,
      db: mockDb
    }

    it('returns unprocessable entity if current env is not included in environments field', async () => {
      const payloadWithEnvs = {
        ...payload,
        environments: ['perf-test']
      }
      const mockRequestWithEnvs = {
        payload: payloadWithEnvs,
        logger: mockLogger,
        db: mockDb
      }

      const result = await postAddFeatureControlHandler(
        mockRequestWithEnvs,
        mockH
      )

      expect(addOrUpdateFeatureControlDefinition).not.toHaveBeenCalled()
      expect(mockH.code).toHaveBeenCalledWith(StatusCodes.UNPROCESSABLE_ENTITY)
      expect(result).toBe(mockH)
    })

    it('handles undefined roleRequired in definition update and return status code form addOrUpdate function', async () => {
      addOrUpdateFeatureControlDefinition.mockResolvedValue(
        StatusCodes.ACCEPTED
      )
      const { roleRequired, ...payloadNoRole } = payload
      const mockRequestNoRole = {
        ...mockRequest,
        payload: payloadNoRole
      }

      const result = await postAddFeatureControlHandler(
        mockRequestNoRole,
        mockH
      )

      expect(addOrUpdateFeatureControlDefinition).toHaveBeenCalledWith(
        {
          ...mockRequestNoRole.payload,
          possibleRoleRequired: null,
          currentEnv: 'dev'
        },
        mockDb,
        mockLogger
      )

      expect(mockH.code).toHaveBeenCalledWith(StatusCodes.ACCEPTED)
      expect(result).toBe(mockH)
    })

    it('handles specific roleRequired in definition update and return status code form addOrUpdate function', async () => {
      addOrUpdateFeatureControlDefinition.mockResolvedValue(
        StatusCodes.ACCEPTED
      )
      const { roleRequired, ...payloadNoRole } = payload
      const mockRequestNoRole = {
        ...mockRequest,
        payload: {
          ...payloadNoRole,
          roleRequired: {
            dev: ['grant.update', 'grant.admin'],
            default: ['grant.view']
          }
        }
      }

      const result = await postAddFeatureControlHandler(
        mockRequestNoRole,
        mockH
      )

      expect(addOrUpdateFeatureControlDefinition).toHaveBeenCalledWith(
        {
          ...mockRequestNoRole.payload,
          possibleRoleRequired: ['grant.update', 'grant.admin'],
          currentEnv: 'dev'
        },
        mockDb,
        mockLogger
      )

      expect(mockH.code).toHaveBeenCalledWith(StatusCodes.ACCEPTED)
      expect(result).toBe(mockH)
    })

    it('handles default roleRequired in definition update and return status code form addOrUpdate function', async () => {
      addOrUpdateFeatureControlDefinition.mockResolvedValue(
        StatusCodes.ACCEPTED
      )
      const mockRequestNoRole = {
        ...mockRequest,
        payload
      }

      const result = await postAddFeatureControlHandler(
        mockRequestNoRole,
        mockH
      )

      expect(addOrUpdateFeatureControlDefinition).toHaveBeenCalledWith(
        {
          ...mockRequestNoRole.payload,
          possibleRoleRequired: ['grant.view'],
          currentEnv: 'dev'
        },
        mockDb,
        mockLogger
      )

      expect(mockH.code).toHaveBeenCalledWith(StatusCodes.ACCEPTED)
      expect(result).toBe(mockH)
    })
  })

  describe('putUpdateFeatureControlValueHandler', () => {
    const payload = {
      name: 'ALLOW_LIST_WOODLANDS',
      value: [1, 2, 3],
      user: 'user1',
      note: 'test note'
    }
    const mockRequest = {
      payload,
      logger: mockLogger,
      db: mockDb
    }

    describe('updates feature control value and return accepted', () => {
      const existing = {
        name: payload.name,
        type: 'list-number',
        scopes: ['list', 'of', 'scopes'],
        value: [1, 2, 3, 4]
      }
      let result

      beforeEach(async () => {
        getFeatureControlByName.mockResolvedValue(existing)
        updateFeatureControlValue.mockResolvedValue(existing)

        result = await putUpdateFeatureControlValueHandler(mockRequest, mockH)
      })

      it('looks up the feature control by name', () => {
        expect(getFeatureControlByName).toHaveBeenCalledWith(
          payload.name,
          mockDb
        )
      })

      it('stores the value wrapped in a default scope with a change note', () => {
        expect(updateFeatureControlValue).toHaveBeenCalledWith(
          {
            name: payload.name,
            user: payload.user,
            value: { default: payload.value },
            note: payload.note,
            changeToValue: 'Value (default): removed: 4',
            notificationEmitted: true
          },
          mockDb
        )
      })

      it('notifies with the default scope value and scope map', () => {
        expect(notifyFeatureControlUpdate).toHaveBeenCalledWith(
          {
            name: payload.name,
            scopes: ['list', 'of', 'scopes'],
            value: payload.value,
            valuesByScope: { default: payload.value },
            updatedBy: payload.user,
            valueType: existing.type
          },
          mockLogger
        )
      })

      it('publishes a value-update audit event', () => {
        expect(publishEvent).toHaveBeenCalledWith(
          {
            entities: [
              {
                entity: 'feature-control',
                action: 'value-update',
                entityid: payload.name
              }
            ],
            status: 'success',
            details: {
              value: payload.value,
              scope: 'default',
              note: payload.note
            }
          },
          payload.user,
          mockLogger
        )
      })

      it('responds with accepted', () => {
        expect(mockH.code).toHaveBeenCalledWith(StatusCodes.ACCEPTED)
      })

      it('returns the response toolkit', () => {
        expect(result).toBe(mockH)
      })
    })

    describe('updates only the targeted scope and notifies with the default scope', () => {
      beforeEach(async () => {
        const existing = {
          name: payload.name,
          type: 'list-number',
          scopes: ['grant.woodland'],
          value: { default: [1, 2], 'grant.woodland': [1, 2, 3] }
        }
        getFeatureControlByName.mockResolvedValue(existing)
        const scopedRequest = {
          payload: { ...payload, value: [9], scope: 'grant.woodland' },
          logger: mockLogger,
          db: mockDb
        }

        await putUpdateFeatureControlValueHandler(scopedRequest, mockH)
      })

      it('stores only the targeted scope with a scoped change note', () => {
        expect(updateFeatureControlValue).toHaveBeenCalledWith(
          expect.objectContaining({
            value: { default: [1, 2], 'grant.woodland': [9] },
            changeToValue: 'Value (grant.woodland): added: 9, removed: 1,2,3'
          }),
          mockDb
        )
      })

      it('notifies with the default scope value', () => {
        expect(notifyFeatureControlUpdate).toHaveBeenCalledWith(
          expect.objectContaining({ value: [1, 2] }),
          mockLogger
        )
      })

      it('publishes an audit event recording the targeted scope', () => {
        expect(publishEvent).toHaveBeenCalledWith(
          expect.objectContaining({
            details: { value: [9], scope: 'grant.woodland', note: payload.note }
          }),
          payload.user,
          mockLogger
        )
      })
    })

    describe('collapses every scope to the new value when scope is "all"', () => {
      beforeEach(async () => {
        const existing = {
          name: payload.name,
          type: 'list-number',
          scopes: ['grant.woodland'],
          value: { default: [1, 2], 'grant.woodland': [1, 2, 3] }
        }
        getFeatureControlByName.mockResolvedValue(existing)
        const allRequest = {
          payload: { ...payload, value: [9], scope: 'all' },
          logger: mockLogger,
          db: mockDb
        }

        await putUpdateFeatureControlValueHandler(allRequest, mockH)
      })

      it('stores a single-scope value with an "all scopes" change note', () => {
        expect(updateFeatureControlValue).toHaveBeenCalledWith(
          expect.objectContaining({
            value: { default: [9] },
            changeToValue: 'Value (all scopes): set to 9'
          }),
          mockDb
        )
      })

      it('notifies with the collapsed value and scope map', () => {
        expect(notifyFeatureControlUpdate).toHaveBeenCalledWith(
          expect.objectContaining({
            value: [9],
            valuesByScope: { default: [9] }
          }),
          mockLogger
        )
      })

      it('publishes an audit event recording the "all" scope', () => {
        expect(publishEvent).toHaveBeenCalledWith(
          expect.objectContaining({
            details: { value: [9], scope: 'all', note: payload.note }
          }),
          payload.user,
          mockLogger
        )
      })

      it('responds with accepted', () => {
        expect(mockH.code).toHaveBeenCalledWith(StatusCodes.ACCEPTED)
      })
    })

    it('returns not found if feature control does not exist', async () => {
      getFeatureControlByName.mockResolvedValue(null)

      const result = await putUpdateFeatureControlValueHandler(
        mockRequest,
        mockH
      )

      expect(updateFeatureControlValue).not.toHaveBeenCalled()
      expect(mockH.code).toHaveBeenCalledWith(StatusCodes.NOT_FOUND)
      expect(result).toBe(mockH)
    })

    describe('returns bad request when the target scope is not declared for the control', () => {
      let result

      beforeEach(async () => {
        getFeatureControlByName.mockResolvedValue({
          name: payload.name,
          type: 'list-number',
          scopes: ['grant.woodland'],
          value: { default: [1, 2] }
        })
        const scopedRequest = {
          payload: { ...payload, value: [9], scope: 'service.config-browser' },
          logger: mockLogger,
          db: mockDb
        }

        result = await putUpdateFeatureControlValueHandler(scopedRequest, mockH)
      })

      it('does not store the value', () => {
        expect(updateFeatureControlValue).not.toHaveBeenCalled()
      })

      it('does not notify subscribers', () => {
        expect(notifyFeatureControlUpdate).not.toHaveBeenCalled()
      })

      it('responds with bad request', () => {
        expect(mockH.code).toHaveBeenCalledWith(StatusCodes.BAD_REQUEST)
      })

      it('returns the response toolkit', () => {
        expect(result).toBe(mockH)
      })
    })

    it('returns bad request if value does not match type (boolean case)', async () => {
      const booleanPayload = {
        name: 'MY_SPECIAL_FEATURE',
        value: 'ho ho ho',
        user: 'Aaron',
        note: 'Blummin felt like it'
      }
      const mockRequestBoolean = {
        payload: booleanPayload,
        logger: mockLogger,
        db: mockDb
      }
      getFeatureControlByName.mockResolvedValue({
        name: booleanPayload.name,
        type: 'boolean'
      })

      const result = await putUpdateFeatureControlValueHandler(
        mockRequestBoolean,
        mockH
      )

      expect(updateFeatureControlValue).not.toHaveBeenCalled()
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('Invalid value for feature control')
      )
      expect(mockH.code).toHaveBeenCalledWith(StatusCodes.BAD_REQUEST)
      expect(result).toBe(mockH)
    })

    it('returns bad request if value does not match type (number case)', async () => {
      const numberPayload = {
        ...payload,
        value: 'not-a-number'
      }
      const mockRequestNumber = {
        ...mockRequest,
        payload: numberPayload
      }
      getFeatureControlByName.mockResolvedValue({
        name: payload.name,
        type: 'number'
      })

      const result = await putUpdateFeatureControlValueHandler(
        mockRequestNumber,
        mockH
      )

      expect(mockH.code).toHaveBeenCalledWith(StatusCodes.BAD_REQUEST)
      expect(result).toBe(mockH)
    })

    it('updates feature control value for string type', async () => {
      const stringPayload = {
        ...payload,
        value: 'a string'
      }
      const mockRequestString = {
        ...mockRequest,
        payload: stringPayload
      }
      getFeatureControlByName.mockResolvedValue({
        name: payload.name,
        type: 'string'
      })

      const result = await putUpdateFeatureControlValueHandler(
        mockRequestString,
        mockH
      )

      expect(mockH.code).toHaveBeenCalledWith(StatusCodes.ACCEPTED)
      expect(result).toBe(mockH)
    })
  })

  describe('putUpdateFeatureControlStatusHandler', () => {
    const payload = {
      name: 'ALLOW_LIST_WOODLANDS',
      status: FEATURE_CONTROLS_STATUS.EXPIRED,
      user: 'user1',
      note: 'test note'
    }
    const mockRequest = {
      payload,
      logger: mockLogger,
      db: mockDb
    }

    it('updates feature control status and return accepted', async () => {
      const existing = {
        name: payload.name,
        status: FEATURE_CONTROLS_STATUS.ACTIVE
      }
      getFeatureControlDetailedByName.mockResolvedValue(existing)
      updateFeatureControlStatus.mockResolvedValue({
        ...existing,
        status: payload.status
      })

      const result = await putUpdateFeatureControlStatusHandler(
        mockRequest,
        mockH
      )

      expect(getFeatureControlDetailedByName).toHaveBeenCalledWith(
        payload.name,
        mockDb
      )
      expect(updateFeatureControlStatus).toHaveBeenCalledWith(
        {
          name: payload.name,
          user: payload.user,
          status: payload.status,
          note: payload.note,
          changeToValue: `Status: active ➜ ${payload.status}`,
          notificationEmitted: false
        },
        mockDb
      )
      expect(publishEvent).toHaveBeenCalledWith(
        {
          entities: [
            {
              entity: 'feature-control',
              action: 'status-update',
              entityid: payload.name
            }
          ],
          status: 'success',
          details: {
            status: payload.status,
            note: payload.note
          }
        },
        payload.user,
        mockLogger
      )
      expect(mockH.code).toHaveBeenCalledWith(StatusCodes.ACCEPTED)
      expect(result).toBe(mockH)
    })

    it('emits notification when reactivating a feature control (status set to ACTIVE)', async () => {
      const activePayload = {
        ...payload,
        status: FEATURE_CONTROLS_STATUS.ACTIVE
      }
      const mockRequestActive = {
        ...mockRequest,
        payload: activePayload
      }
      const existing = {
        name: payload.name,
        status: FEATURE_CONTROLS_STATUS.WITHDRAWN,
        scopes: ['grant.woodland'],
        value: { default: [123], 'grant.woodland': [1, 2, 3] },
        type: 'list-number'
      }
      getFeatureControlDetailedByName.mockResolvedValue(existing)
      updateFeatureControlStatus.mockResolvedValue({
        ...existing,
        status: FEATURE_CONTROLS_STATUS.ACTIVE
      })

      const result = await putUpdateFeatureControlStatusHandler(
        mockRequestActive,
        mockH
      )

      expect(updateFeatureControlStatus).toHaveBeenCalledWith(
        {
          name: activePayload.name,
          user: activePayload.user,
          status: activePayload.status,
          note: activePayload.note,
          changeToValue: `Status: withdrawn ➜ ${activePayload.status}`,
          notificationEmitted: true
        },
        mockDb
      )
      expect(notifyFeatureControlUpdate).toHaveBeenCalledWith(
        {
          name: payload.name,
          scopes: existing.scopes,
          value: [123], // default scope only — keeps the SNS body v1-compatible
          valuesByScope: { default: [123], 'grant.woodland': [1, 2, 3] },
          valueType: existing.type,
          updatedBy: payload.user
        },
        mockLogger
      )
      expect(mockH.code).toHaveBeenCalledWith(StatusCodes.ACCEPTED)
      expect(result).toBe(mockH)
    })

    it('does not emit notification when status is set to something other than ACTIVE', async () => {
      const withdrawnPayload = {
        ...payload,
        status: FEATURE_CONTROLS_STATUS.WITHDRAWN
      }
      const mockRequestWithdrawn = {
        ...mockRequest,
        payload: withdrawnPayload
      }
      const existing = {
        name: payload.name,
        status: FEATURE_CONTROLS_STATUS.ACTIVE,
        scopes: ['grant.woodland'],
        value: [123],
        type: 'list-number'
      }
      getFeatureControlDetailedByName.mockResolvedValue(existing)
      updateFeatureControlStatus.mockResolvedValue({
        ...existing,
        status: FEATURE_CONTROLS_STATUS.WITHDRAWN
      })

      const result = await putUpdateFeatureControlStatusHandler(
        mockRequestWithdrawn,
        mockH
      )

      expect(updateFeatureControlStatus).toHaveBeenCalledWith(
        {
          name: withdrawnPayload.name,
          user: withdrawnPayload.user,
          status: withdrawnPayload.status,
          note: withdrawnPayload.note,
          changeToValue: `Status: active ➜ ${withdrawnPayload.status}`,
          notificationEmitted: false
        },
        mockDb
      )
      expect(notifyFeatureControlUpdate).not.toHaveBeenCalled()
      expect(mockH.code).toHaveBeenCalledWith(StatusCodes.ACCEPTED)
      expect(result).toBe(mockH)
    })

    it('returns not found if feature control does not exist', async () => {
      getFeatureControlDetailedByName.mockResolvedValue(null)

      const result = await putUpdateFeatureControlStatusHandler(
        mockRequest,
        mockH
      )

      expect(updateFeatureControlStatus).not.toHaveBeenCalled()
      expect(mockH.code).toHaveBeenCalledWith(StatusCodes.NOT_FOUND)
      expect(result).toBe(mockH)
    })

    it('returns unprocessable entity if feature control is already expired', async () => {
      const existing = {
        name: payload.name,
        status: FEATURE_CONTROLS_STATUS.EXPIRED
      }
      getFeatureControlDetailedByName.mockResolvedValue(existing)

      const result = await putUpdateFeatureControlStatusHandler(
        mockRequest,
        mockH
      )

      expect(updateFeatureControlStatus).not.toHaveBeenCalled()
      expect(mockLogger.error).toHaveBeenCalledWith(
        `Cannot update status of a feature control that is already ${FEATURE_CONTROLS_STATUS.EXPIRED}`
      )
      expect(mockH.response).toHaveBeenCalledWith({
        message: `Cannot update status of a feature control that is already ${FEATURE_CONTROLS_STATUS.EXPIRED}`
      })
      expect(mockH.code).toHaveBeenCalledWith(StatusCodes.UNPROCESSABLE_ENTITY)
      expect(result).toBe(mockH)
    })

    it('returns unprocessable entity if feature control is already removed', async () => {
      const existing = {
        name: payload.name,
        status: FEATURE_CONTROLS_STATUS.REMOVED
      }
      getFeatureControlDetailedByName.mockResolvedValue(existing)

      const result = await putUpdateFeatureControlStatusHandler(
        mockRequest,
        mockH
      )

      expect(updateFeatureControlStatus).not.toHaveBeenCalled()
      expect(mockLogger.error).toHaveBeenCalledWith(
        `Cannot update status of a feature control that is already ${FEATURE_CONTROLS_STATUS.REMOVED}`
      )
      expect(mockH.response).toHaveBeenCalledWith({
        message: `Cannot update status of a feature control that is already ${FEATURE_CONTROLS_STATUS.REMOVED}`
      })
      expect(mockH.code).toHaveBeenCalledWith(StatusCodes.UNPROCESSABLE_ENTITY)
      expect(result).toBe(mockH)
    })
  })

  describe('getFeatureControlByNameHandler', () => {
    it('returns feature control if found', async () => {
      const mockRequest = {
        params: { name: 'TEST_FEATURE' },
        db: mockDb
      }
      const existing = { name: 'TEST_FEATURE', value: true }
      getFeatureControlByName.mockResolvedValue(existing)

      const result = await getFeatureControlByNameHandler(mockRequest, mockH)

      expect(getFeatureControlByName).toHaveBeenCalledWith(
        'TEST_FEATURE',
        mockDb
      )
      expect(mockH.response).toHaveBeenCalledWith(existing)
      expect(mockH.code).toHaveBeenCalledWith(StatusCodes.OK)
      expect(result).toBe(mockH)
    })

    it('returns detailed feature control if requested', async () => {
      const mockRequest = {
        params: { name: 'TEST_FEATURE' },
        db: mockDb
      }
      const existing = { name: 'TEST_FEATURE', value: true, history: [] }
      getFeatureControlDetailedByName.mockResolvedValue(existing)

      const result = await getFeatureControlByNameHandler(
        mockRequest,
        mockH,
        true
      )

      expect(getFeatureControlDetailedByName).toHaveBeenCalledWith(
        'TEST_FEATURE',
        mockDb
      )
      expect(mockH.response).toHaveBeenCalledWith(existing)
      expect(mockH.code).toHaveBeenCalledWith(StatusCodes.OK)
      expect(result).toBe(mockH)
    })

    it('collapses the value to the default scope for a v1 (default) request', async () => {
      const mockRequest = {
        params: { name: 'SCOPED_FEATURE' },
        headers: {},
        db: mockDb
      }
      getFeatureControlByName.mockResolvedValue({
        name: 'SCOPED_FEATURE',
        value: { default: ['a'], 'grant.grasslands': ['a', 'b'] }
      })

      await getFeatureControlByNameHandler(mockRequest, mockH)

      expect(mockH.response).toHaveBeenCalledWith({
        name: 'SCOPED_FEATURE',
        value: ['a']
      })
      expect(mockH.header).toHaveBeenCalledWith('Accept-Version', '1')
    })

    it('returns the full scope-map for an Accept-Version: 2 request', async () => {
      const value = { default: ['a'], 'grant.grasslands': ['a', 'b'] }
      const mockRequest = {
        params: { name: 'SCOPED_FEATURE' },
        headers: { 'accept-version': '2' },
        db: mockDb
      }
      getFeatureControlByName.mockResolvedValue({
        name: 'SCOPED_FEATURE',
        value
      })

      await getFeatureControlByNameHandler(mockRequest, mockH)

      expect(mockH.response).toHaveBeenCalledWith({
        name: 'SCOPED_FEATURE',
        value
      })
      expect(mockH.header).toHaveBeenCalledWith('Accept-Version', '2')
    })

    it('returns not found if not found', async () => {
      const mockRequest = {
        params: { name: 'NOT_FOUND' },
        db: mockDb
      }
      getFeatureControlByName.mockResolvedValue(null)

      const result = await getFeatureControlByNameHandler(mockRequest, mockH)

      expect(mockH.code).toHaveBeenCalledWith(StatusCodes.NOT_FOUND)
      expect(result).toBe(mockH)
    })

    it('returns not found when control exists but has a status of expired', async () => {
      const mockRequest = {
        params: { name: 'EXPIRED_FEATURE' },
        db: mockDb
      }
      // getFeatureControlByName filters by status: 'active', so it returns null for expired ones
      getFeatureControlByName.mockResolvedValue(null)

      const result = await getFeatureControlByNameHandler(mockRequest, mockH)

      expect(getFeatureControlByName).toHaveBeenCalledWith(
        'EXPIRED_FEATURE',
        mockDb
      )
      expect(mockH.code).toHaveBeenCalledWith(StatusCodes.NOT_FOUND)
      expect(result).toBe(mockH)
    })
  })

  describe('getFeatureControlsHandler', () => {
    it('returns paginated results', async () => {
      const query = {
        page: 1,
        pageSize: 10,
        name: 'test',
        displayName: 'Test display name',
        owner: 'test-owner',
        status: FEATURE_CONTROLS_STATUS.ACTIVE
      }
      const mockRequest = { query, db: mockDb }
      const expectedResults = { items: [], total: 0 }
      getFeatureControls.mockResolvedValue(expectedResults)

      const result = await getFeatureControlsHandler(mockRequest, mockH)

      expect(getFeatureControls).toHaveBeenCalledWith(query, mockDb)
      expect(mockH.response).toHaveBeenCalledWith(expectedResults)
      expect(mockH.code).toHaveBeenCalledWith(StatusCodes.OK)
      expect(result).toBe(mockH)
    })

    it('projects each item to the negotiated version (v1 default scope)', async () => {
      const mockRequest = { query: {}, headers: {}, db: mockDb }
      getFeatureControls.mockResolvedValue({
        items: [
          { name: 'A', value: { default: 1, 'grant.x': 2 } },
          { name: 'B', value: { default: 'y' } }
        ],
        total: 2
      })

      await getFeatureControlsHandler(mockRequest, mockH)

      expect(mockH.response).toHaveBeenCalledWith({
        items: [
          { name: 'A', value: 1 },
          { name: 'B', value: 'y' }
        ],
        total: 2
      })
      expect(mockH.header).toHaveBeenCalledWith('Accept-Version', '1')
    })
  })
})
