import { defineConfig } from 'vitest/config';

// Les tests tournent dans le fuseau de Paris pour être reproductibles sur toutes les machines.
process.env.TZ = 'Europe/Paris';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    env: { TZ: 'Europe/Paris' },
  },
});
