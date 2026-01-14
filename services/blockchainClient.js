// services/blockchainClient.js
// HTTP client for Hyperledger Fabric microservices

import axios from 'axios';

const IDENTITY_SERVICE_URL = process.env.FABRIC_IDENTITY_SERVICE_URL || 'http://48.200.42.97:3001';
const TX_SERVICE_URL = process.env.FABRIC_TX_SERVICE_URL || 'http://20.120.138.0:3002';

console.log(`[blockchainClient] Identity service: ${IDENTITY_SERVICE_URL}`);
console.log(`[blockchainClient] TX service: ${TX_SERVICE_URL}`);

const identityClient = axios.create({
  baseURL: IDENTITY_SERVICE_URL,
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
});

const txClient = axios.create({
  baseURL: TX_SERVICE_URL,
  timeout: 60000,
  headers: { 'Content-Type': 'application/json' },
});

/**
 * Error interceptor to extract meaningful error messages from responses
 */
function createErrorInterceptor(serviceName) {
  return (error) => {
    // Network error (service unreachable)
    if (!error.response) {
      const message = error.code === 'ECONNREFUSED' 
        ? `${serviceName} service unreachable at ${error.config?.baseURL}`
        : `${serviceName} network error: ${error.message}`;
      console.error(`[blockchainClient] ${message}`);
      error.message = message;
      throw error;
    }

    // HTTP error with response
    const status = error.response.status;
    const data = error.response.data;
    
    // Extract error message from various response formats
    let errorMessage = '';
    if (typeof data === 'string') {
      errorMessage = data;
    } else if (data?.error) {
      errorMessage = typeof data.error === 'string' ? data.error : JSON.stringify(data.error);
    } else if (data?.message) {
      errorMessage = data.message;
    } else if (data?.errors) {
      errorMessage = JSON.stringify(data.errors);
    } else if (data) {
      errorMessage = JSON.stringify(data);
    }

    const fullMessage = `${serviceName} error (${status}): ${errorMessage}`;
    console.error(`[blockchainClient] ${fullMessage}`);
    console.error(`[blockchainClient] Full response:`, JSON.stringify(data, null, 2));
    
    // Attach details to error for upstream handling
    error.message = fullMessage;
    error.serviceResponse = data;
    error.serviceStatus = status;
    
    throw error;
  };
}

// Add interceptors
identityClient.interceptors.response.use(
  (response) => response,
  createErrorInterceptor('Identity')
);

txClient.interceptors.response.use(
  (response) => response,
  createErrorInterceptor('Transaction')
);

/**
 * Format userId for blockchain storage/tracking: acct:<mongoId>_CLOUD
 * This is used as the unique identifier in our system
 */
function formatBlockchainUserId(mongoUserId) {
  return `acct:${mongoUserId}_CLOUD`;
}

/**
 * Format enrollmentId for Fabric CA: <mongoId>_CLOUD (NO colon!)
 * The CA doesn't handle colons well in enrollment IDs
 */
function formatEnrollmentId(mongoUserId) {
  return `${mongoUserId}_CLOUD`;
}

export const blockchainClient = {
  // ============================================
  // HEALTH CHECKS
  // ============================================
  async identityHealth() {
    const { data } = await identityClient.get('/health');
    return data;
  },

  async txHealth() {
    const { data } = await txClient.get('/health');
    return data;
  },

  // ============================================
  // IDENTITY OPERATIONS (two-step)
  // ============================================
  
  /**
   * Step 1: Register user with Fabric CA
   * POST /ca/register
   * 
   * IMPORTANT: enrollmentId must NOT contain special characters like colons
   * - userId: acct:<mongoId>_CLOUD (used for tracking/storage)
   * - enrollmentId: <mongoId>_CLOUD (used with Fabric CA)
   */
  async registerUser(mongoUserId, role, options = {}) {
    const userId = formatBlockchainUserId(mongoUserId);
    const enrollmentId = formatEnrollmentId(mongoUserId);
    
    console.log(`[blockchainClient] Registering user:`);
    console.log(`  - userId (storage): ${userId}`);
    console.log(`  - enrollmentId (CA): ${enrollmentId}`);
    console.log(`  - role: ${role}`);
    
    const { data } = await identityClient.post('/ca/register', {
      userId,
      enrollmentId,  // CA-friendly format (no colon)
      enrollmentSecret: options.enrollmentSecret, // optional - CA will generate if not provided
      role, // 'issuer' or 'allocator'
      ethereumAddress: options.ethereumAddress, // optional
      affiliation: options.affiliation || 'org2.department1',
    });
    
    console.log(`[blockchainClient] Registration successful for ${enrollmentId}`);
    console.log(`[blockchainClient] Enrollment secret received: ${data.enrollmentSecret ? 'yes' : 'no'}`);
    
    return {
      ...data,
      enrollmentId, // Return the CA-friendly enrollmentId for use in enroll step
    };
  },

  /**
   * Step 2: Enroll user to get certificate
   * POST /ca/enroll
   * 
   * IMPORTANT: enrollmentId must match what was used in registration (no colon)
   */
  async enrollUser(mongoUserId, enrollmentSecret, role, options = {}) {
    const userId = formatBlockchainUserId(mongoUserId);
    const enrollmentId = formatEnrollmentId(mongoUserId);
    
    console.log(`[blockchainClient] Enrolling user:`);
    console.log(`  - userId (storage): ${userId}`);
    console.log(`  - enrollmentId (CA): ${enrollmentId}`);
    
    const { data } = await identityClient.post('/ca/enroll', {
      userId,
      enrollmentId,  // CA-friendly format (no colon)
      enrollmentSecret,
      role,
      ethereumAddress: options.ethereumAddress,
    });
    
    console.log(`[blockchainClient] Enrollment successful for ${enrollmentId}`);
    console.log(`[blockchainClient] Certificate received: ${data.certificatePem ? 'yes' : 'no'}`);
    
    return data; // { certificatePem }
  },

  /**
   * Check if user has identity in wallet
   * GET /wallet/:userId or similar
   */
  async hasIdentity(mongoUserId) {
    const userId = formatBlockchainUserId(mongoUserId);
    try {
      // Try to check wallet - adjust endpoint based on your identity service API
      const { data } = await identityClient.get(`/wallet/${encodeURIComponent(userId)}`);
      return data?.exists === true || !!data?.identity;
    } catch (error) {
      // 404 means no identity, other errors we log but return false
      if (error.response?.status === 404) {
        return false;
      }
      console.warn(`[blockchainClient] hasIdentity check failed for ${userId}:`, error.message);
      return false;
    }
  },

  // ============================================
  // TRANSACTION OPERATIONS
  // ============================================
  
  /**
   * Submit a transaction (write to ledger)
   * POST /tx/submit
   */
  async submit(mongoUserId, fn, args = []) {
    const userId = formatBlockchainUserId(mongoUserId);
    console.log(`[blockchainClient] Submitting tx: ${fn} for user ${userId}`);
    
    const { data } = await txClient.post('/tx/submit', {
      userId,
      fn,
      args: args.map(a => String(a)),
    });
    
    console.log(`[blockchainClient] TX submitted successfully: ${data.txId}`);
    return data; // { txId, result }
  },

  /**
   * Evaluate a transaction (read-only query)
   * POST /tx/evaluate
   */
  async evaluate(mongoUserId, fn, args = []) {
    const userId = formatBlockchainUserId(mongoUserId);
    console.log(`[blockchainClient] Evaluating: ${fn} for user ${userId}`);
    
    const { data } = await txClient.post('/tx/evaluate', {
      userId,
      fn,
      args: args.map(a => String(a)),
    });
    return data; // { result }
  },

  // ============================================
  // HELPERS
  // ============================================
  formatBlockchainUserId,
  formatEnrollmentId,
};

export default blockchainClient;
