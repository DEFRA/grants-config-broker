import { toScopeMap } from '../../../utils/scope-value.js'

export const SUPPORTED_VERSIONS = [1, 2]
export const DEFAULT_VERSION = 1

/**
 * Negotiate which API version to serve for a feature-control read.
 *
 * Serves the highest supported version that is less than or equal to the
 * requested version. A request above the latest is served the next version
 * down; a request below the minimum is served the minimum. An absent or
 * non-numeric header defaults to {@link DEFAULT_VERSION}, protecting clients
 * that send no version.
 *
 * @param {string|number|undefined} requested - The requested version (e.g. the
 *   `Accept-Version` header value).
 * @param {number[]} [supported=SUPPORTED_VERSIONS] - Supported versions.
 * @returns {number} The version to serve.
 */
export const negotiateVersion = (requested, supported = SUPPORTED_VERSIONS) => {
  const wanted = Number(requested)
  if (!Number.isInteger(wanted)) {
    return DEFAULT_VERSION
  }

  const descending = [...supported].sort((a, b) => b - a)
  const served = descending.find((version) => version <= wanted)
  return served ?? Math.min(...supported)
}

/**
 * Shape a stored feature control for the given API version. v1 collapses the
 * value to the `default` scope (today's scalar shape); v2 returns the full
 * scope-map. A legacy scalar value is normalised either way.
 *
 * @param {object} featureControl - The stored feature control.
 * @param {number} version - The API version to serve.
 * @returns {object} A copy of the feature control with the versioned `value`.
 */
export const projectForVersion = (featureControl, version) => {
  const scopeMap = toScopeMap(featureControl.value)
  const value = version === 1 ? scopeMap.default : scopeMap
  return { ...featureControl, value }
}
