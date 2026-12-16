/**
 * Normalise a feature-control value into a scope-map.
 *
 * Feature values are stored keyed by scope, always with a `default` scope.
 * A scalar (boolean, number, string, Date) or a list value is wrapped under
 * `default`; a value that is already a scope-map is returned unchanged.
 *
 * Feature types are boolean/number/string/date/list-string/list-number, none
 * of which is a plain object, so a non-array, non-Date object is treated as an
 * existing scope-map.
 *
 * @param {*} value - A scalar, list, or existing scope-map.
 * @returns {Record<string, *>} The value keyed by scope.
 */
export const toScopeMap = (value) => {
  if (isScopeMap(value)) {
    return value
  }
  return { default: value }
}

/**
 * Whether a value is already a scope-map (a plain, non-array, non-Date object).
 *
 * @param {*} value
 * @returns {boolean}
 */
export const isScopeMap = (value) =>
  value !== null &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  !(value instanceof Date)
