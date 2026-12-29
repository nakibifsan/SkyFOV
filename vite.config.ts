import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function readInstalledAndroidVersion(): string {
  try {
    const gradlePath = path.resolve(__dirname, 'android/app/build.gradle');
    const gradle = fs.readFileSync(gradlePath, 'utf8');
    const match = gradle.match(/versionName\s+["']([^"']+)["']/);
    if (match?.[1]) return match[1].trim();
  } catch {
    // Fallback to package.json version below
  }
  try {
    const pkgPath = path.resolve(__dirname, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
    if (pkg.version) return pkg.version.trim();
  } catch {
    // Ignore
  }
  return '0.0.0';
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    __APP_VERSION__: JSON.stringify(readInstalledAndroidVersion()),
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 3500,
  },
});
