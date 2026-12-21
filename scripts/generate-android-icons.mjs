import { spawnSync } from 'node:child_process';
import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const assetDirectory = await mkdtemp(join(projectRoot, '.android-icons-'));

try {
  await copyFile(join(projectRoot, 'public', 'favicon.svg'), join(assetDirectory, 'icon.svg'));

  const cliPath = join(projectRoot, 'node_modules', '@capacitor', 'assets', 'bin', 'capacitor-assets');
  const result = spawnSync(
    process.execPath,
    [
      cliPath,
      'generate',
      '--android',
      '--assetPath',
      relative(projectRoot, assetDirectory),
      '--iconBackgroundColor',
      '#122C4F',
      '--iconBackgroundColorDark',
      '#122C4F',
      '--splashBackgroundColor',
      '#070B14',
      '--splashBackgroundColorDark',
      '#070B14',
    ],
    { cwd: projectRoot, encoding: 'utf8' },
  );

  if (result.error) {
    throw result.error;
  }
  if (result.stdout) {
    process.stdout.write(result.stdout);
  }
  if (result.stderr) {
    process.stderr.write(result.stderr);
  }
  if (result.status !== 0 || /Asset directory not found|No assets found|Unable to load source image/.test(result.stdout ?? '')) {
    process.exitCode = result.status || 1;
  }
} finally {
  await rm(assetDirectory, { recursive: true, force: true });
}
