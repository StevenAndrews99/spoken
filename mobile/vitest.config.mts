import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * Vitest runs the domain layer, the database layer and the services.
 *
 * None of those import React Native, so they run in plain Node with no
 * transform pipeline and no simulator. The include list stays `.ts` only:
 * `.tsx` needs Metro's resolver, which vitest does not run.
 */
export default defineConfig({
  resolve: {
    // Mirrors the `@/*` path alias in tsconfig.json.
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // Dates are the most error-prone input here, so tests pin a timezone
    // rather than inheriting whatever the machine happens to use.
    env: { TZ: 'UTC' },
  },
});
