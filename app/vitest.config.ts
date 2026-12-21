import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'node:path'

const nodeModules = path.resolve(__dirname, 'node_modules')

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      { find: '@', replacement: path.resolve(__dirname, './src') },
      { find: /^react$/, replacement: path.join(nodeModules, 'react') },
      { find: /^react\/jsx-runtime$/, replacement: path.join(nodeModules, 'react/jsx-runtime') },
      { find: /^react\/jsx-dev-runtime$/, replacement: path.join(nodeModules, 'react/jsx-dev-runtime') },
      { find: /^react-dom$/, replacement: path.join(nodeModules, 'react-dom') },
      { find: /^react-dom\/client$/, replacement: path.join(nodeModules, 'react-dom/client') },
      { find: /^react-router-dom$/, replacement: path.join(nodeModules, 'react-router-dom') },
      { find: /^@testing-library\/react$/, replacement: path.join(nodeModules, '@testing-library/react') },
    ],
  },
  server: {
    fs: {
      allow: [path.resolve(__dirname, '..')],
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['../docs/test/frontend/**/*.test.{ts,tsx}'],
    setupFiles: ['../docs/test/frontend/setup.ts'],
    css: false,
    pool: 'vmThreads',
  },
})
