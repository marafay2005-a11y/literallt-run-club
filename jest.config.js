/** Jest config using ts-jest to handle TypeScript tests */
module.exports = {
  testEnvironment: 'node',
  maxWorkers: 1,
  testMatch: ['**/tests/**/*.test.ts', '**/?(*.)+(spec|test).ts'],
  moduleFileExtensions: ['ts', 'js', 'json'],
  roots: ['<rootDir>'],
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json', diagnostics: false }]
  },
  moduleNameMapper: {
    '^multer$': '<rootDir>/__mocks__/multer.js',
    '^sharp$': '<rootDir>/__mocks__/sharp.js',
    '^aws-sdk$': '<rootDir>/__mocks__/aws-sdk.js'
  }
};
