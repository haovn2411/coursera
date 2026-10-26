module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testRegex: '.*\\.(spec|e2e-spec)\\.ts$',
  testTimeout: 30000,
  clearMocks: true,
  setupFiles: ['<rootDir>/test/env.ts'],
};
