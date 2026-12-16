import { randomUUID } from 'node:crypto'
import { config } from '../../config.js'
import { metricsCounter } from '../../common/helpers/metrics.js'
import {
  isClientSetup,
  publishFIFOMessage,
  setupClient
} from '@defra/grants-config-utils/sns-client'

const featureControlTopicArn = config.get(
  'aws.sns.featureControlUpdateTopicArn'
)

export const notifyFeatureControlUpdate = async (notifyDetails, logger) => {
  if (!isClientSetup()) {
    setupClient(logger.child({}), {
      region: config.get('aws.region'),
      endpoint: config.get('aws.endpointUrl'),
      publishToTopic: featureControlTopicArn
    })
  }
  const { value, valuesByScope, ...rest } = notifyDetails

  // The body stays the default-scope scalar for v1 consumers; the full
  // scope-map rides along as a JSON string attribute for v2 consumers (SNS
  // attributes support only strings and string arrays).
  const attributes =
    valuesByScope === undefined
      ? rest
      : { ...rest, valuesByScope: JSON.stringify(valuesByScope) }

  await publishFIFOMessage(
    value,
    notifyDetails.name,
    randomUUID(),
    attributes,
    featureControlTopicArn
  )

  await metricsCounter('notification_feature-control')

  //TODO: Add the audit event publishing here. GRAN-72. (user is in the notifyDetails object)
}
