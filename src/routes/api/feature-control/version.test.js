import { negotiateVersion, projectForVersion } from './version.js'

describe('feature-control version', () => {
  describe('negotiateVersion', () => {
    it('serves the requested version when supported', () => {
      expect(negotiateVersion('2')).toBe(2)
      expect(negotiateVersion('1')).toBe(1)
    })

    it('serves the next version down when the request is above the latest', () => {
      expect(negotiateVersion('3')).toBe(2)
      expect(negotiateVersion('99')).toBe(2)
    })

    it('serves the minimum when the request is below the minimum', () => {
      expect(negotiateVersion('0')).toBe(1)
    })

    it('defaults to v1 when the header is absent', () => {
      expect(negotiateVersion(undefined)).toBe(1)
    })

    it('defaults to v1 when the header is not numeric', () => {
      expect(negotiateVersion('abc')).toBe(1)
    })

    it('honours a custom supported-version list', () => {
      expect(negotiateVersion('4', [2, 3])).toBe(3)
      expect(negotiateVersion('1', [2, 3])).toBe(2)
    })
  })

  describe('projectForVersion', () => {
    const scopeMapControl = {
      name: 'EXAMPLE',
      type: 'list-string',
      scopes: ['grant.grasslands'],
      value: { default: ['a'], 'grant.grasslands': ['a', 'b'] }
    }

    it('v1 collapses the value to the default scope', () => {
      expect(projectForVersion(scopeMapControl, 1)).toEqual({
        name: 'EXAMPLE',
        type: 'list-string',
        scopes: ['grant.grasslands'],
        value: ['a']
      })
    })

    it('v2 returns the full scope-map', () => {
      expect(projectForVersion(scopeMapControl, 2)).toEqual(scopeMapControl)
    })

    it('v1 normalises a legacy scalar value to that scalar', () => {
      const legacy = {
        name: 'LEGACY',
        type: 'boolean',
        scopes: [],
        value: true
      }
      expect(projectForVersion(legacy, 1)).toEqual(legacy)
    })

    it('v2 normalises a legacy scalar value into a scope-map', () => {
      const legacy = {
        name: 'LEGACY',
        type: 'boolean',
        scopes: [],
        value: true
      }
      expect(projectForVersion(legacy, 2)).toEqual({
        ...legacy,
        value: { default: true }
      })
    })

    it('does not mutate the input', () => {
      const input = { name: 'X', value: { default: 1 } }
      projectForVersion(input, 1)
      expect(input.value).toEqual({ default: 1 })
    })
  })
})
