import { build } from 'esbuild'
import { copyFile, mkdir } from 'node:fs/promises'
await mkdir('dist', { recursive: true })
await build({
  entryPoints: ['src/app.jsx', 'src/worklet.js'],
  bundle: true,
  outdir: 'dist',
  minify: true,
  jsx: 'automatic',
  loader: { '.woff2': 'file' },
  legalComments: 'linked',
  define: { 'process.env.NODE_ENV': '"production"' },
})
for (const file of ['index.html', 'logo.svg']) await copyFile('src/' + file, 'dist/' + file)
await copyFile('node_modules/@fontsource-variable/inter/LICENSE', 'dist/Inter-LICENSE.txt')
