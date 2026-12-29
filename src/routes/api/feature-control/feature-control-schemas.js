import Joi from 'joi'

// This file is fetched verbatim and run standalone by the grants-config-feature-controls
// CI validator, so it must depend only on `joi` — no imports from elsewhere in
// the broker. `isScopeMap` is therefore inlined here rather than imported from
// `src/utils/scope-value.js` (which holds the canonical copy for the broker).
const isScopeMap = (value) =>
  value !== null &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  !(value instanceof Date)

export const typeMap = {
  'list-string': Joi.array().items(Joi.string()),
  'list-number': Joi.array().items(Joi.number().strict()),
  boolean: Joi.boolean().strict(),
  date: Joi.date(),
  string: Joi.string(),
  number: Joi.number().strict()
}

const statusList = ['active', 'withdrawn', 'expired', 'removed']

const mandatoryEnvironments = ['dev', 'test', 'perf-test', 'ext-test', 'prod']
const allEnvironments = mandatoryEnvironments.concat(['local'])

const scopeKeyPattern = /^(grant|service|feature)\.[\w-]+$/

// A per-environment value is either a bare value (shared across all scopes) or
// a scope-map: an object keyed by scope that must carry a `default` scope.
const getScopeMapSchema = (valueSchema) =>
  Joi.object({ default: valueSchema.required() })
    .pattern(Joi.string().pattern(scopeKeyPattern), valueSchema)
    .unknown(false)

const getEnvValueSchema = (valueSchema) =>
  Joi.alternatives().try(getScopeMapSchema(valueSchema), valueSchema)

const getInitialValueSchema = (valueSchema) => {
  const envValueSchema = getEnvValueSchema(valueSchema)
  return Joi.object({
    default: envValueSchema,
    local: envValueSchema,
    dev: envValueSchema,
    test: envValueSchema,
    'ext-test': envValueSchema,
    'perf-test': envValueSchema,
    prod: envValueSchema
  })
    .custom((value, helpers) => {
      const { scopes, environments } = helpers.state.ancestors[0]

      // a scope-map may only be keyed by `default` or a declared scope, so a
      // wrong or mistyped scope is rejected rather than silently ignored.
      const allowedScopes = new Set([
        'default',
        ...(scopes ?? []).map((scope) => String(scope).toLowerCase())
      ])
      for (const [env, envValue] of Object.entries(value)) {
        if (!isScopeMap(envValue)) {
          continue
        }
        const unknownScopes = Object.keys(envValue).filter(
          (scope) => !allowedScopes.has(scope.toLowerCase())
        )
        if (unknownScopes.length) {
          return helpers.error('initialValue.unknownScope', {
            env,
            scopes: unknownScopes.join(', ')
          })
        }
      }

      // short-circuit if default is present
      if (value.default !== undefined) {
        return value
      }

      // check if required envs are present
      const requiredEnvs = environments?.length
        ? environments
        : mandatoryEnvironments
      const missingEnvValues = requiredEnvs.filter(
        (env) => value[env] === undefined
      )
      if (missingEnvValues.length) {
        return helpers.error('initialValue.defaultOrEnvironments', {
          missing: missingEnvValues.join(', ')
        })
      }

      // required envs are present
      return value
    })
    .messages({
      'initialValue.defaultOrEnvironments':
        '"initialValue" must contain either a "default" value or values for required environments. Missing: {{#missing}}',
      'initialValue.unknownScope':
        '"initialValue.{{#env}}" uses scope(s) not declared in "scopes": {{#scopes}}'
    })
    .unknown(false)
}

export const postAddFeatureControlSchema = Joi.object({
  name: Joi.string().uppercase().required(),
  displayName: Joi.string().required(),
  type: Joi.string()
    .valid(...Object.keys(typeMap))
    .required(),
  initialValue: Joi.any().required(),
  scopes: Joi.array()
    .items(Joi.string().lowercase().pattern(scopeKeyPattern).required())
    .min(1)
    .required(),
  description: Joi.string().required(),
  owner: Joi.string().required(),
  expiryDate: Joi.date().min('now').required(),
  createdBy: Joi.string().required(),
  roleRequired: Joi.object()
    .pattern(
      Joi.string().valid('default', ...allEnvironments),
      Joi.array().items(Joi.string()).min(1)
    )
    .optional(),
  environments: Joi.array()
    .items(Joi.string().valid(...allEnvironments))
    .min(0)
    .optional()
}).when('.type', {
  switch: Object.entries(typeMap).map(([type, schema]) => ({
    is: type,
    then: Joi.object({
      initialValue: getInitialValueSchema(schema)
    })
  }))
})

export const putUpdateFeatureControlValueSchema = Joi.object({
  name: Joi.string().uppercase().required(),
  value: Joi.any().required(),
  user: Joi.string().required(),
  note: Joi.string().trim().required(),
  scope: Joi.alternatives()
    .try(
      Joi.string().valid('default', 'all'),
      Joi.string().lowercase().pattern(scopeKeyPattern)
    )
    .optional()
})

export const putUpdateFeatureControlStatusSchema = Joi.object({
  name: Joi.string().uppercase().required(),
  status: Joi.string()
    .valid(...statusList)
    .required(),
  user: Joi.string().required(),
  note: Joi.string().trim().required()
})

export const getFeatureControlByNameSchema = Joi.object({
  name: Joi.string().uppercase().required()
})

export const getFeatureControlsSchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  pageSize: Joi.number().integer().min(1).max(100).default(100),
  name: Joi.string().optional(),
  displayName: Joi.string().optional(),
  owner: Joi.string().optional(),
  scope: Joi.string().optional(),
  type: Joi.string()
    .valid(...Object.keys(typeMap))
    .optional(),
  status: Joi.string()
    .valid(...statusList)
    .optional()
})
