import { z } from 'zod';

const commaSeparated = z
  .string()
  .transform((s) => s.split(',').map((v) => v.trim()).filter(Boolean));

const jsonString = <T>(schema: z.ZodType<T>) =>
  z.string().transform((s, ctx) => {
    try {
      return schema.parse(JSON.parse(s));
    } catch {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Invalid JSON: ${s}` });
      return z.NEVER;
    }
  });

const floatBetween = (min: number, max: number) =>
  z.coerce.number().min(min).max(max);

export const AppConfigSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']).default('info'),

  API_PORT: z.coerce.number().int().min(1024).max(65535).default(3000),
  API_HOST: z.string().default('0.0.0.0'),
  API_PREFIX: z.string().default('/api/v1'),

  RELAY_PORT: z.coerce.number().int().min(1024).max(65535).default(3001),
  RELAY_POLL_INTERVAL_MS: z.coerce.number().int().min(500).default(5000),
  RELAY_MAX_RETRIES: z.coerce.number().int().min(0).default(3),
  RELAY_RETRY_DELAY_MS: z.coerce.number().int().min(100).default(2000),

  DB_PATH: z.string().default('./data/bridge.db'),

  SIM_PROOF_DELAY_MS: z.coerce.number().int().min(0).default(0),
  SIM_VERIFIER_FAILURE_RATE: floatBetween(0, 1).default(0),
  SIM_MINT_FAILURE_RATE: floatBetween(0, 1).default(0),
  SIM_SOURCE_FAILURE_RATE: floatBetween(0, 1).default(0),

  ETH_LEDGER_ID: z.string().default('ethereum-mainnet'),
  ETH_INITIAL_BALANCES: jsonString(
    z.record(z.record(z.string()))
  ).optional(),

  FABRIC_LEDGER_ID: z.string().default('fabric-network-1'),
  FABRIC_INITIAL_ASSETS: jsonString(
    z.array(
      z.object({
        id: z.string(),
        type: z.string(),
        owner: z.string(),
        value: z.string(),
      }),
    ),
  ).optional(),

  MOCK_LEDGER_ID: z.string().default('mock-chain-1'),
  MOCK_FAILURE_RATE: floatBetween(0, 1).default(0),

  POLICY_MAX_TRANSFER_AMOUNT: z.coerce.number().positive().default(1_000_000),
  POLICY_ALLOWED_PAIRS: commaSeparated.default('*'),
  POLICY_ALLOWED_ASSET_TYPES: commaSeparated.default('*'),
  POLICY_ALLOWED_CALLERS: commaSeparated.default('*'),

  CORS_ORIGINS: commaSeparated.default('http://localhost:3000'),

  METRICS_ENABLED: z
    .string()
    .transform((v) => v === 'true' || v === '1')
    .default('true'),
});

export type AppConfig = z.infer<typeof AppConfigSchema>;
