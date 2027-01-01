import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tsconfigPaths from 'vite-tsconfig-paths'

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), tsconfigPaths()],
  server: {
    proxy: {
      '/api/': 'http://127.0.0.1:8081',
      '/tmdb/': {
        target: 'https://api.themoviedb.org',
        changeOrigin: true,
        rewrite: path => {
          const url = new URL(path, 'http://localhost')
          url.searchParams.set('api_key', loadEnv(mode, '.', 'TMDB_').TMDB_V3_API_KEY || '')
          return url.pathname.replace(/^\/tmdb\//, '/3/') + url.search
        }
      }
    }
  }
}))
