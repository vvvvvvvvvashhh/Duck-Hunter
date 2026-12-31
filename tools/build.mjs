import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { zipSync, unzipSync } from 'fflate';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const [js, css, shell, license, three] = await Promise.all([
  build({
    entryPoints: ['src/app.js'],
    bundle: true,
    write: false,
    minify: true,
    charset: 'utf8',
    format: 'iife',
    target: ['chrome110', 'safari16.4', 'firefox110'],
    legalComments: 'eof'
  }),
  ...['src/style.css', 'src/shell.html', 'LICENSE', 'THREE-LICENSE.txt']
    .map(path => readFile(path, 'utf8'))
]);

// Callback replacements preserve dollar signs in the bundled GLSL and JS.
const page = shell
  .replace('/* bundle:styles */', () => css)
  .replace('/* bundle:code */', () => js.outputFiles[0].text.replace(/<\/script/ig, '<\\/script'))
  .replace('</head>', () => '<!--\n' + license + '\nThree.js\n' + three + '-->\n</head>');
const html = Buffer.from(page);

// Use one fixed timestamp so the archive doesn't depend on the build date.
const zip = zipSync({ 'index.html': html }, {level: 9, mtime: new Date(2026, 0, 1)});
const check = unzipSync(zip);
assert.deepEqual(Object.keys(check), ['index.html']);
assert.ok(html.equals(check['index.html']));

await mkdir('dist', {recursive: true});
await Promise.all([
  writeFile('dist/index.html', html),
  writeFile('dist/Duck-Hunter-HTML5.zip', zip)
]);
console.log('Built dist/index.html and dist/Duck-Hunter-HTML5.zip');
