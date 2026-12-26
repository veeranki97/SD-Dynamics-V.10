// Reproducible Windows installer build pipeline: build -> unit tests -> ISCC compile.
// Usage: npm run release:exe
// Optional: stage portable Node at _system/portable-node/node.exe to embed it inside Setup.
import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sysDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(sysDir, '..');
const issPath = path.join(repoRoot, 'installer', 'SD-Dynamics-Setup.iss');

function run(cmd, args, cwd = sysDir) {
  console.log(`\n> ${cmd} ${args.join(' ')}`);
  const r = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) process.exit(r.status || 1);
}

run('npm', ['run', 'build']);
run('npm', ['run', 'test:unit']);

const isccCandidates = [
  path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Inno Setup 6', 'ISCC.exe'),
  'C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe',
  'C:\\Program Files\\Inno Setup 6\\ISCC.exe',
];
const iscc = isccCandidates.find((p) => p && fs.existsSync(p));
if (!iscc) {
  console.error('\n[release:exe] Inno Setup 6 (ISCC.exe) not found. Install from https://jrsoftware.org/isdl.php');
  process.exit(1);
}

const portableNode = path.join(sysDir, 'portable-node', 'node.exe');
if (fs.existsSync(portableNode)) {
  console.log(`[release:exe] Portable Node found — will be embedded: ${portableNode}`);
} else {
  console.log('[release:exe] No portable-node/node.exe staged — Setup will prompt user for Node.js LTS if missing.');
}

run(`"${iscc}"`, [`"${issPath}"`], repoRoot);
console.log('\n[release:exe] Installer build complete! Check installer/dist-exe/');
