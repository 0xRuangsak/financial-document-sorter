// Builds the static site into dist/. Copies ONLY the site's own pages,
// scripts, data and images, then compiles Tailwind to one minified file.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const dist = join(root, 'dist');

rmSync(dist, { recursive: true, force: true });
mkdirSync(join(dist, 'css'), { recursive: true });

const bin = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'tailwindcss.cmd' : 'tailwindcss');
execFileSync(bin, ['-i', join(root, 'src', 'input.css'), '-o', join(dist, 'css', 'site.css'), '--minify'], {
  cwd: root,
  stdio: 'inherit',
});

mkdirSync(join(dist, 'js'));
for (const f of readdirSync(join(root, 'src'))) {
  if (f.endsWith('.js')) cpSync(join(root, 'src', f), join(dist, 'js', f));
}
cpSync(join(root, 'data'), join(dist, 'data'), { recursive: true });
cpSync(join(root, 'img'), join(dist, 'img'), { recursive: true });

// Short content hash so a deploy is never served a stale stylesheet or script.
const hash = createHash('sha256');
hash.update(readFileSync(join(dist, 'css', 'site.css')));
for (const f of readdirSync(join(dist, 'js')).sort()) hash.update(readFileSync(join(dist, 'js', f)));
const v = hash.digest('hex').slice(0, 10);

for (const f of readdirSync(root)) {
  if (!f.endsWith('.html')) continue;
  const html = readFileSync(join(root, f), 'utf8')
    .replaceAll('css/site.css"', `css/site.css?v=${v}"`)
    .replace(/(src="js\/[a-z-]+\.js)"/g, `$1?v=${v}"`);
  writeFileSync(join(dist, f), html);
}
console.log(`Built site to dist/ (v=${v})`);
