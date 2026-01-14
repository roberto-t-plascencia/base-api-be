// config/elasticsearch.js
//
// Elasticsearch client configuration
// Uses lazy initialization to ensure env vars are loaded first
//

import { Client } from "@elastic/elasticsearch";

let _esClient = null;

/**
 * Get or create the Elasticsearch client (lazy initialization)
 */
export function getEsClient() {
  if (!_esClient) {
    const esNode = process.env.ELASTICSEARCH_HOST || 'http://localhost:9200';
    const esUsername = process.env.ELASTICSEARCH_USERNAME || 'elastic';
    const esPassword = process.env.ELASTICSEARCH_PASSWORD || '';

    const maskedPassword = esPassword ? `${esPassword.substring(0, 3)}****` : '(not set)';
    console.log(`🔌 Elasticsearch config: ${esNode} (${esUsername}) (${maskedPassword})`);

    _esClient = new Client({
      node: esNode,
      auth: { username: esUsername, password: esPassword },
      tls: { rejectUnauthorized: false }
    });
  }
  return _esClient;
}

// Index name getters
export const getIssuerIndex = () => process.env.ISSUER_INDEX || 'issuer';
export const getAllocatorIndex = () => process.env.ALLOCATOR_INDEX || 'allocator';
export const getEsIndexName = () => process.env.ELASTICSEARCH_INDEX || 'companies';

// Legacy exports for backward compatibility (use getters in new code)
export const ISSUER_INDEX = 'issuer';
export const ALLOCATOR_INDEX = 'allocator';
export const esIndexName = 'companies';

// Legacy esClient - BUT this won't work correctly, need to update usages
// export const esClient = getEsClient(); // DON'T DO THIS

export async function checkHealth() {
  try {
    const client = getEsClient();
    const health = await client.cluster.health();
    console.log(`✅ Elasticsearch Connected: ${health.cluster_name} (${health.status})`);
    return { connected: true, ...health };
  } catch (error) {
    console.warn(`⚠️ Elasticsearch unavailable: ${error.message}`);
    return { connected: false, error: error.message };
  }
}

export async function initElasticsearch() {
  return checkHealth();
}

export default getEsClient;