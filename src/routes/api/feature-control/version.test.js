import { negotiateVersion } from './version.js'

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
})
