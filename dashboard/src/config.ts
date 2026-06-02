/**
 * Runtime Configuration
 * Injected at build/deploy time via environment variables
 */

export interface AppConfig {
  apiBaseUrl: string;
  apiTimeout: number;
  retryAttempts: number;
  retryDelayMs: number;
  retryBackoffMultiplier: number;
  enableLogging: boolean;
}

let config: AppConfig = {
  apiBaseUrl: import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000',
  apiTimeout: parseInt(import.meta.env.VITE_API_TIMEOUT || '30000'),
  retryAttempts: parseInt(import.meta.env.VITE_RETRY_ATTEMPTS || '3'),
  retryDelayMs: parseInt(import.meta.env.VITE_RETRY_DELAY_MS || '1000'),
  retryBackoffMultiplier: 2,
  enableLogging: import.meta.env.DEV
};

/**
 * Validate configuration on load
 * Prevents silent failures from bad configuration
 */
function validateConfig(): void {
  const errors: string[] = [];

  if (!config.apiBaseUrl) {
    errors.push('apiBaseUrl is required');
  }

  if (import.meta.env.PROD) {
    if (config.apiBaseUrl.includes('localhost') || config.apiBaseUrl.includes('127.0.0.1')) {
      errors.push(
        '🚨 PRODUCTION BUILD WITH LOCALHOST ENDPOINT - DEPLOYMENT WILL FAIL!\n' +
        'Set VITE_API_URL environment variable before deployment.'
      );
    }
  }

  if (config.apiTimeout <= 0) {
    errors.push('apiTimeout must be greater than 0');
  }

  if (config.retryAttempts < 0) {
    errors.push('retryAttempts cannot be negative');
  }

  if (errors.length > 0) {
    const message = errors.join('\n');
    console.error('❌ Configuration validation failed:\n' + message);
    throw new Error(message);
  }
}

/**
 * Initialize configuration (can be called at app startup)
 */
export function initializeConfig(overrides: Partial<AppConfig>): void {
  config = { ...config, ...overrides };
  validateConfig();
}

/**
 * Get current configuration (read-only)
 */
export function getConfig(): Readonly<AppConfig> {
  return Object.freeze({ ...config });
}

/**
 * Log configuration (for debugging, only in dev)
 */
export function logConfig(): void {
  if (config.enableLogging) {
    console.log('📋 App Configuration:', {
      ...config,
      apiBaseUrl: config.apiBaseUrl.replace(/https?:\/\//, '').split(':')[0] // Hide full URL
    });
  }
}

// Validate on module load
try {
  validateConfig();
  logConfig();
} catch (error) {
  console.error('Failed to initialize config:', error);
  // Re-throw in production; log in dev
  if (import.meta.env.PROD) throw error;
}
