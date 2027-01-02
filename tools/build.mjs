import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { zipSync, unzipSync } from 'fflate';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const comparison = process.argv.includes('--ab');
const [css, shell, license, three] = await Promise.all(
  ['src/style.css', 'src/shell.html', 'LICENSE', 'THREE-LICENSE.txt']
    .map(path => readFile(path, 'utf8'))
);
await mkdir('dist', {recursive: true});

async function render(cinema){
  const js = await build({
    define: { __CINEMA__: String(cinema) },
    entryPoints: ['src/app.js'],
    bundle: true,
    write: false,
    minify: true,
    charset: 'utf8',
    format: 'iife',
    target: ['chrome110', 'safari16.4', 'firefox110'],
    legalComments: 'eof'
  });

  // Callback replacements preserve dollar signs in the bundled GLSL and JS.
  const page = shell
    .replace('/* bundle:styles */', () => css)
    .replace('/* bundle:code */', () => js.outputFiles[0].text.replace(/<\/script/ig, '<\\/script'))
    .replace('</head>', () => '<!--\n' + license + '\nThree.js\n' + three + '-->\n</head>');
  return Buffer.from(page);
}
const html = await render(true);
if(comparison){
  const baseline=await render(false);
  await Promise.all([
    writeFile('dist/Duck-Hunter-A.html',baseline),
    writeFile('dist/Duck-Hunter-B.html',html)
  ]);
}

// Use one fixed timestamp so the archive doesn't depend on the build date.
const zip = zipSync({ 'index.html': html }, {level: 9, mtime: new Date(2026, 0, 1)});
const check = unzipSync(zip);
assert.deepEqual(Object.keys(check), ['index.html']);
assert.ok(html.equals(check['index.html']));

await Promise.all([
  writeFile('dist/index.html', html),
  writeFile('dist/Duck-Hunter-HTML5.zip', zip)
]);
console.log('Built dist/index.html and dist/Duck-Hunter-HTML5.zip');
if(comparison)console.log('Built Duck-Hunter-A.html and Duck-Hunter-B.html');
