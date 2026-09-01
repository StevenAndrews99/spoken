import { defineConfig } from 'vitest/config';

/**
 * Vitest runs only the domain layer.
 *
 * That layer is pure TypeScript with no React Native imports, so it runs in
 * plain Node with no transform pipeline, no mocks and no simulator. Keeping
 * the include list narrow is deliberate: it stops the runner from wandering
 * into `.tsx` files that need Metro's resolver.
 */
export default defineConfig({
  test: {
    include: ['src/domain/**/*.test.ts'],
    environment: 'node',
    // Dates are the domain's most error-prone input, so tests pin a timezone
    // rather than inheriting whatever the machine happens to use.
    env: { TZ: 'UTC' },
  },
});
