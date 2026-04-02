import path from 'path';
import dotenv from 'dotenv';
import { AppConfigSchema, AppConfig } from './schema';

let _config: AppConfig | null = null;

function loadDotenv(): void {
  const envPath = path.resolve(process.cwd(), '.env');
  dotenv.config({ path: envPath });
}

export function loadConfig(overrides?: Partial<NodeJS.ProcessEnv>): AppConfig {
  loadDotenv();

  const env = { ...process.env, ...overrides };
  const result = AppConfigSchema.safeParse(env);

  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Configuration validation failed:\n${issues}`);
  }

  _config = result.data;
  return _config;
}

export function getConfig(): AppConfig {
  if (!_config) {
    return loadConfig();
  }
  return _config;
}

export function resetConfig(): void {
  _config = null;
}

export type { AppConfig } from './schema';
export { AppConfigSchema } from './schema';
