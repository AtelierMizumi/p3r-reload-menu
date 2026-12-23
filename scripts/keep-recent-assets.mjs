// Keeps the script files of recent builds next to the new ones.
//
// After a deploy some Cloudflare locations serve the old index.html for a while, and open tabs still load screens from
// the version they started with. Both need files the new build no longer contains.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const KEEP_DAYS = 7;
const [distDir = join(ROOT, 'dist'), archiveDir = join(ROOT, 'node_modules', '.cache', 'p3r-recent-assets')] =
  process.argv.slice(2);
const built = join(distDir, 'assets');
if (!existsSync(built)) throw new Error(`Build first: ${built} is missing`);

mkdirSync(archiveDir, { recursive: true });
const current = new Set(readdirSync(built));
let kept = 0;
for (const name of readdirSync(archiveDir)) {
  const file = join(archiveDir, name);
  if (current.has(name)) continue;
  if (Date.now() - statSync(file).mtimeMs > KEEP_DAYS * 24 * 3600 * 1000) rmSync(file);
  else {
    cpSync(file, join(built, name));
    kept += 1;
  }
}
for (const name of current) cpSync(join(built, name), join(archiveDir, name));
console.log(`Recent assets: ${current.size} from this build, ${kept} kept from earlier ones.`);
