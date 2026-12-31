/**
 * Puts esbuild into the app electron-builder has just packed, before it's
 * signed (`afterPack`, electron-builder.yml): it makes the scripts a review
 * copy and a live page run (src/review.js).
 *
 * reader's package leaves esbuild to be installed beside it, and it's a
 * program for one platform, where a Mac builds the installers for both
 * kinds of Mac. So it's installed apart, at the version package-lock.json
 * has, for the platform and processor the app is for.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Arch } from 'electron-builder';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

export default async function afterPack({ packager, appOutDir, electronPlatformName: platform, arch }) {
  const cpu = Arch[arch];
  const app = path.join(packager.getResourcesDir(appOutDir), 'app');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reader-esbuild-'));
  try {
    for (const file of ['package.json', 'package-lock.json']) fs.copyFileSync(path.join(ROOT, file), path.join(dir, file));
    // npm is a .cmd on Windows, which only a shell runs.
    execFileSync('npm', ['ci', '--include=dev', '--ignore-scripts', '--no-audit', '--no-fund', `--os=${platform}`, `--cpu=${cpu}`], { cwd: dir, stdio: 'inherit', shell: process.platform === 'win32' });
    for (const name of ['esbuild', `@esbuild/${platform}-${cpu}`]) {
      fs.cpSync(path.join(dir, 'node_modules', name), path.join(app, 'node_modules', name), { recursive: true });
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
