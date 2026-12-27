import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		environment: 'node',
		pool: 'forks',
		globals: true,
		setupFiles: ['./tests/setup.ts'],
		include: ['tests/**/*.test.ts'],
		// tests/artifacts holds gitignored local acceptance evidence and old probe copies, never tests.
		exclude: ['**/node_modules/**', '**/dist/**', 'tests/artifacts/**'],
		clearMocks: true,
		restoreMocks: true,
		testTimeout: 30_000,
	},
});
