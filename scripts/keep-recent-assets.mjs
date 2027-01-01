// Keeps the script files of recent versions next to the new ones.
//
// After a deploy some Cloudflare locations serve the old index.html for a while, and open tabs still load screens from
// the version they started with. Both need files the new build no longer contains.
//
// Run before `wrangler deploy`, then again with --live after it succeeds. The live version's files are kept however
// long ago they were built, and the KEEP_DAYS start when another version replaces them.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const KEEP_DAYS = 7;
const args = process.argv.slice(2);
const markLive = args.includes('--live');
const [distDir = join(ROOT, 'dist'), archiveDir = join(ROOT, 'node_modules', '.cache', 'p3r-recent-assets')] =
  args.filter((arg) => arg !== '--live');
const built = join(distDir, 'assets');
// Names starting with a dot are this script's own records, never assets.
const builtRecord = join(archiveDir, '.built.json');
const liveRecord = join(archiveDir, '.live.json');
const namesIn = (file) => new Set(existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []);

mkdirSync(archiveDir, { recursive: true });
const live = namesIn(liveRecord);

if (markLive) {
  const deployed = namesIn(builtRecord);
  if (deployed.size === 0) throw new Error('Nothing built yet: run without --live before the deploy');
  const now = new Date();
  for (const name of live) {
    const file = join(archiveDir, name);
    if (!deployed.has(name) && existsSync(file)) utimesSync(file, now, now);
  }
  writeFileSync(liveRecord, JSON.stringify([...deployed]));
  console.log(`Recent assets: ${deployed.size} files recorded as live.`);
} else {
  if (!existsSync(built)) throw new Error(`Build first: ${built} is missing`);
  const current = new Set(readdirSync(built));
  let kept = 0;
  for (const name of readdirSync(archiveDir)) {
    const file = join(archiveDir, name);
    if (name.startsWith('.') || current.has(name)) continue;
    if (!live.has(name) && Date.now() - statSync(file).mtimeMs > KEEP_DAYS * 24 * 3600 * 1000) rmSync(file);
    else {
      cpSync(file, join(built, name));
      kept += 1;
    }
  }
  for (const name of current) cpSync(join(built, name), join(archiveDir, name));
  writeFileSync(builtRecord, JSON.stringify([...current]));
  console.log(`Recent assets: ${current.size} from this build, ${kept} kept from earlier ones.`);
}
