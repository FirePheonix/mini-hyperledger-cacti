export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Cacti Interoperability Bridge API',
    version: '1.0.0',
    description:
      'Production-grade blockchain interoperability bridge. Supports cross-ledger asset transfers between Ethereum-like, Hyperledger Fabric-like, and generic ledger connectors.',
    contact: { name: 'Cacti Bridge', url: 'https://github.com/cacti-bridge' },
    license: { name: 'Apache-2.0' },
  },
  servers: [{ url: '/api/v1', description: 'Current environment' }],
  tags: [
    { name: 'Transfers', description: 'Cross-ledger asset transfer lifecycle' },
    { name: 'Connectors', description: 'Ledger connector status and asset inspection' },
    { name: 'Health', description: 'Service health and readiness probes' },
    { name: 'Metrics', description: 'Prometheus-compatible metrics' },
  ],
  paths: {
    '/transfers': {
      post: {
        tags: ['Transfers'],
        summary: 'Initiate a new cross-ledger transfer',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateTransferRequest' },
              example: {
                sourceLedger: 'ethereum-mainnet',
                targetLedger: 'fabric-network-1',
                assetId: '0xAlice:ETH',
                assetType: 'ETH',
                amount: '100',
                requester: '0xAlice',
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Transfer created in REQUESTED state',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/TransferResponse' } } },
          },
          400: { $ref: '#/components/responses/ValidationError' },
          403: { $ref: '#/components/responses/PolicyViolation' },
        },
      },
      get: {
        tags: ['Transfers'],
        summary: 'List transfers with optional filters',
        parameters: [
          { name: 'status', in: 'query', schema: { $ref: '#/components/schemas/TransferStatus' } },
          { name: 'sourceLedger', in: 'query', schema: { type: 'string' } },
          { name: 'targetLedger', in: 'query', schema: { type: 'string' } },
          { name: 'requester', in: 'query', schema: { type: 'string' } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 50, maximum: 200 } },
          { name: 'offset', in: 'query', schema: { type: 'integer', default: 0 } },
        ],
        responses: {
          200: {
            description: 'Paginated transfer list',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/TransferListResponse' } } },
          },
        },
      },
    },
    '/transfers/{id}': {
      get: {
        tags: ['Transfers'],
        summary: 'Get a transfer by ID',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Transfer found', content: { 'application/json': { schema: { $ref: '#/components/schemas/TransferResponse' } } } },
          404: { $ref: '#/components/responses/NotFound' },
        },
      },
    },
    '/transfers/{id}/audit': {
      get: {
        tags: ['Transfers'],
        summary: 'Get full audit trail for a transfer',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Audit events in chronological order' },
          404: { $ref: '#/components/responses/NotFound' },
        },
      },
    },
    '/transfers/{id}/retry': {
      post: {
        tags: ['Transfers'],
        summary: 'Retry a failed transfer',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Transfer reset to REQUESTED' },
          404: { $ref: '#/components/responses/NotFound' },
          409: { $ref: '#/components/responses/ConflictError' },
        },
      },
    },
    '/transfers/{id}/rollback': {
      post: {
        tags: ['Transfers'],
        summary: 'Rollback a failed transfer',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Transfer rolled back' },
          404: { $ref: '#/components/responses/NotFound' },
          409: { $ref: '#/components/responses/ConflictError' },
        },
      },
    },
    '/transfers/{id}/process': {
      post: {
        tags: ['Transfers'],
        summary: 'Manually trigger transfer processing (dev/debug)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Transfer processed to terminal or failure state' },
        },
      },
    },
    '/connectors': {
      get: {
        tags: ['Connectors'],
        summary: 'List all registered connectors and their status',
        responses: {
          200: { description: 'Connector status list' },
        },
      },
    },
    '/connectors/{ledgerId}': {
      get: {
        tags: ['Connectors'],
        summary: 'Get status of a specific connector',
        parameters: [{ name: 'ledgerId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Connector status' },
          404: { $ref: '#/components/responses/NotFound' },
        },
      },
    },
    '/connectors/{ledgerId}/asset/{assetId}': {
      get: {
        tags: ['Connectors'],
        summary: 'Inspect an asset on a ledger',
        parameters: [
          { name: 'ledgerId', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'assetId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: {
          200: { description: 'Asset details' },
          404: { $ref: '#/components/responses/NotFound' },
        },
      },
    },
    '/health': {
      get: { tags: ['Health'], summary: 'Full health check', responses: { 200: { description: 'Healthy' }, 503: { description: 'Degraded' } } },
    },
    '/health/live': {
      get: { tags: ['Health'], summary: 'Liveness probe', responses: { 200: { description: 'Alive' } } },
    },
    '/health/ready': {
      get: { tags: ['Health'], summary: 'Readiness probe', responses: { 200: { description: 'Ready' }, 503: { description: 'Not ready' } } },
    },
    '/metrics': {
      get: { tags: ['Metrics'], summary: 'Prometheus text format metrics', responses: { 200: { description: 'Metrics in text/plain exposition format' } } },
    },
    '/metrics/json': {
      get: { tags: ['Metrics'], summary: 'Metrics in JSON format', responses: { 200: { description: 'Metrics JSON' } } },
    },
  },
  components: {
    schemas: {
      TransferStatus: {
        type: 'string',
        enum: ['REQUESTED','POLICY_APPROVED','SOURCE_LOCKED','PROOF_GENERATED','VERIFIED','TARGET_MINTED','COMPLETED','FAILED','ROLLBACK_PENDING','ROLLED_BACK'],
      },
      CreateTransferRequest: {
        type: 'object',
        required: ['sourceLedger', 'targetLedger', 'assetId', 'assetType', 'amount', 'requester'],
        properties: {
          sourceLedger: { type: 'string', example: 'ethereum-mainnet' },
          targetLedger: { type: 'string', example: 'fabric-network-1' },
          assetId: { type: 'string', example: '0xAlice:ETH' },
          assetType: { type: 'string', example: 'ETH' },
          amount: { type: 'string', pattern: '^\\d+(\\.\\d+)?$', example: '100' },
          requester: { type: 'string', example: '0xAlice' },
          correlationId: { type: 'string' },
        },
      },
      Transfer: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          correlationId: { type: 'string' },
          sourceLedger: { type: 'string' },
          targetLedger: { type: 'string' },
          assetId: { type: 'string' },
          assetType: { type: 'string' },
          amount: { type: 'string' },
          requester: { type: 'string' },
          status: { $ref: '#/components/schemas/TransferStatus' },
          proofId: { type: 'string', nullable: true },
          policyDecision: { type: 'string', nullable: true },
          failureReason: { type: 'string', nullable: true },
          retryCount: { type: 'integer' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      TransferResponse: {
        type: 'object',
        properties: { data: { $ref: '#/components/schemas/Transfer' } },
      },
      TransferListResponse: {
        type: 'object',
        properties: {
          data: {
            type: 'object',
            properties: {
              items: { type: 'array', items: { $ref: '#/components/schemas/Transfer' } },
              total: { type: 'integer' },
              limit: { type: 'integer' },
              offset: { type: 'integer' },
            },
          },
        },
      },
    },
    responses: {
      NotFound: { description: 'Resource not found', content: { 'application/json': { schema: { type: 'object', properties: { error: { type: 'object', properties: { code: { type: 'string' }, message: { type: 'string' } } } } } } } },
      ValidationError: { description: 'Validation failed' },
      PolicyViolation: { description: 'Policy denied the request' },
      ConflictError: { description: 'State conflict' },
    },
  },
};
