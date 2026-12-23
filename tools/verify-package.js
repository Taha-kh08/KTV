// Verify the packaged app.asar matches the renderer sources on disk.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = process.argv[2] || '.';
const asarPath = path.join(root, 'dist', 'win-unpacked', 'resources', 'app.asar');
const buf = fs.readFileSync(asarPath);
const headerSize = buf.readUInt32LE(4);
const jsonSize = buf.readUInt32LE(12);
const tree = JSON.parse(buf.subarray(16, 16 + jsonSize).toString('utf8'));
const base = 8 + headerSize;

const targets = ['main.js', 'preload.js', 'renderer/index.html', 'renderer/app.js', 'renderer/console.css', 'renderer/styles.css', 'renderer/brand-icons.js', 'src/apps.js', 'src/approutes.js', 'src/rpc.js', 'src/warpplus.js'];
let failures = 0;
let checked = 0;

for (const rel of targets) {
  if (!rel) continue;
  let node = tree;
  for (const part of rel.split('/')) node = node && node.files && node.files[part];
  if (!node || node.offset === undefined) { console.log('SKIP (not packed)', rel); continue; }
  const start = base + Number(node.offset);
  const packed = buf.subarray(start, start + node.size);
  const localPath = path.join(root, rel);
  if (!fs.existsSync(localPath)) { console.log('MISSING ON DISK', rel); failures++; continue; }
  const local = fs.readFileSync(localPath);
  const same = packed.equals(local) || packed.equals(Buffer.from(local.toString('utf8').replace(/\r\n/g, '\n')));
  console.log(same ? 'MATCH' : 'STALE', rel, node.size, 'bytes', 'sha256', crypto.createHash('sha256').update(packed).digest('hex').slice(0, 12));
  if (!same) failures++;
  checked++;
}
console.log(`\n${checked - failures}/${checked} packaged files match source`);
process.exit(failures ? 1 : 0);
