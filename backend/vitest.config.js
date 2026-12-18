import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    fileParallelism: false,
    testTimeout: 15000,
    hookTimeout: 15000,
    env: {
      MONGO_URI_TEST:
        process.env.MONGO_URI_TEST || 'mongodb://127.0.0.1:27017/projectflow_test',
    },
  },
});
