import { mkdir, readFile, writeFile } from 'node:fs/promises'

const [template, css, script, worker] = await Promise.all(
  ['src/index.html','src/style.css','src/app.js','src/worker.js'].map(file => readFile(file,'utf8'))
)

if (process.argv.includes('--supabase')) {
  const project = 'https://paignvdxluriododkprt.supabase.co'
  const api = project+'/functions/v1/codemedia/api/'
  const csp = "default-src 'self'; connect-src 'self' "+project+"; img-src 'self' "+project+"; object-src 'none'; base-uri 'none'; form-action 'self'"
  const html = template
    .replace('<style>/* CSS */</style>',`<meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="codemedia-api" content="${api}"><link rel="stylesheet" href="./style.css">`)
    .replace('<script>/* SCRIPT */</script>', '<script src="./app.js"></script>')
  await mkdir('docs',{recursive:true})
  await Promise.all([
    writeFile('docs/index.html',html),
    writeFile('docs/style.css',css),
    writeFile('docs/app.js',script),
    writeFile('docs/.nojekyll',''),
    writeFile('supabase/functions/codemedia/worker.generated.js','const page = null\n'+worker)
  ])
} else {
  const html = template.replace('/* CSS */', () => css).replace('/* SCRIPT */', () => script)
  await mkdir('dist/server',{recursive:true})
  await writeFile('dist/server/index.js','const page = '+JSON.stringify(html)+'\n'+worker)
}
