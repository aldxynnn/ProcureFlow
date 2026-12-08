import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.resolve(__dirname, '..');

function runPrisma(args) {
  const localBin = path.join(
    apiRoot,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'prisma.cmd' : 'prisma',
  );
  const rootBin = path.resolve(
    apiRoot,
    '..',
    '..',
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'prisma.cmd' : 'prisma',
  );
  const bin = fs.existsSync(localBin)
    ? localBin
    : fs.existsSync(rootBin)
      ? rootBin
      : 'npx';
  const finalArgs = bin === 'npx' ? ['--no-install', 'prisma', ...args] : args;
  return spawnSync(bin, finalArgs, {
    cwd: apiRoot,
    encoding: 'utf8',
    stdio: 'pipe',
    shell: process.platform === 'win32',
    env: process.env,
  });
}

if (process.env.SKIP_AUTO_MIGRATE !== 'true' && process.env.DATABASE_URL) {
  console.log('[start-prod] Ensuring Prisma migrations are deployed...');
  let res = runPrisma(['migrate', 'deploy']);
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);

  const combined = `${res.stdout ?? ''}\n${res.stderr ?? ''}`;
  if (res.status !== 0 && combined.includes('P3005')) {
    console.log(
      '[start-prod] Non-empty legacy schema detected (P3005); baselining 0001_init and 0002_rfq_invitations...',
    );
    for (const baseline of ['0001_init', '0002_rfq_invitations']) {
      const resolveRes = runPrisma([
        'migrate',
        'resolve',
        '--applied',
        baseline,
      ]);
      if (resolveRes.stdout) process.stdout.write(resolveRes.stdout);
      if (resolveRes.stderr) process.stderr.write(resolveRes.stderr);
    }
    res = runPrisma(['migrate', 'deploy']);
    if (res.stdout) process.stdout.write(res.stdout);
    if (res.stderr) process.stderr.write(res.stderr);
  }

  if (res.status !== 0) {
    console.error(
      `[start-prod] prisma migrate deploy exited with code ${res.status}`,
    );
    process.exit(res.status ?? 1);
  }
}

const entry = fs.existsSync(path.join(apiRoot, 'dist', 'src', 'main.js'))
  ? path.join(apiRoot, 'dist', 'src', 'main.js')
  : path.join(apiRoot, 'dist', 'main.js');

if (!fs.existsSync(entry)) {
  console.error('[start-prod] ERROR: NestJS entrypoint not found in dist/.');
  process.exit(1);
}

console.log(`[start-prod] Launching ${path.relative(apiRoot, entry)}...`);
const child = spawn(process.execPath, [entry], {
  cwd: apiRoot,
  stdio: 'inherit',
  env: process.env,
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    if (!child.killed) child.kill(signal);
  });
}

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
