import { isScopeMap, toScopeMap } from './scope-value.js'

describe('scope-value', () => {
  describe('isScopeMap', () => {
    it('is true for a plain object', () => {
      expect(isScopeMap({ default: 1 })).toBe(true)
    })

    it('is false for scalars, lists, dates and null', () => {
      expect(isScopeMap(false)).toBe(false)
      expect(isScopeMap('x')).toBe(false)
      expect(isScopeMap(['a'])).toBe(false)
      expect(isScopeMap(new Date())).toBe(false)
      expect(isScopeMap(null)).toBe(false)
    })
  })

  describe('toScopeMap', () => {
    it('wraps a boolean scalar under the default scope', () => {
      expect(toScopeMap(false)).toEqual({ default: false })
    })

    it('wraps a number scalar under the default scope', () => {
      expect(toScopeMap(2)).toEqual({ default: 2 })
    })

    it('wraps a string scalar under the default scope', () => {
      expect(toScopeMap('hello')).toEqual({ default: 'hello' })
    })

    it('wraps a Date scalar under the default scope', () => {
      const date = new Date('2030-01-01')
      expect(toScopeMap(date)).toEqual({ default: date })
    })

    it('wraps a list value under the default scope', () => {
      expect(toScopeMap(['a', 'b'])).toEqual({ default: ['a', 'b'] })
    })

    it('wraps a null value under the default scope', () => {
      expect(toScopeMap(null)).toEqual({ default: null })
    })

    it('returns an existing scope-map unchanged', () => {
      const map = { default: ['a'], 'grant.grasslands': ['a', 'b'] }
      expect(toScopeMap(map)).toBe(map)
    })
  })
})
