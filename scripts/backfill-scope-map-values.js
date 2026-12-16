#!/usr/bin/env node
// One-off migration: convert feature-control `value` scalars into the
// scope-map shape `{ default: <value> }`. Idempotent — re-running skips
// documents that are already scope-maps.
//
// Usage (from the repo root, with the broker's Mongo env vars set):
//   node scripts/backfill-scope-map-values.js

import { MongoClient } from 'mongodb'
import { config } from '../src/config.js'
import { getLogger } from '../src/common/helpers/logging/logger.js'
import { backfillScopeMapValues } from '../src/migrations/backfill-scope-map-values.js'

const logger = getLogger()

const client = await MongoClient.connect(config.get('mongo.mongoUrl'), {
  ...config.get('mongo.mongoOptions')
})

try {
  const db = client.db(config.get('mongo.databaseName'))
  await backfillScopeMapValues(db, logger)
} catch (err) {
  logger.error(err, 'Scope-map backfill failed')
  process.exitCode = 1
} finally {
  await client.close()
}
