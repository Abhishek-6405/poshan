import { existsSync } from 'node:fs';
import path from 'node:path';

/** Path to the repo-root .env: the nearest parent folder that holds pnpm-workspace.yaml. */
export function findRepoRootEnvPath(startDir: string): string {
  let currentDir = path.resolve(startDir);

  while (true) {
    if (existsSync(path.join(currentDir, 'pnpm-workspace.yaml'))) {
      return path.join(currentDir, '.env');
    }

    const parentDir = path.dirname(currentDir);
    if (parentDir === currentDir) {
      return path.resolve(startDir, '.env');
    }
    currentDir = parentDir;
  }
}
