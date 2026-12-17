import { build } from 'esbuild'
await build({
  entryPoints: ['src/server/platform/edgeone-edge.ts'],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  outfile: 'edge-functions/api/edge-kv.js',
})
