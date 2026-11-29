import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

export async function resolve(specifier, context, nextResolve) {
  if (specifier.endsWith('.js') && specifier.startsWith('.')) {
    const parentPath = fileURLToPath(context.parentURL);
    const tsUrl = pathToFileURL(parentPath.replace(/[^/\\]+$/u, '') + specifier.slice(0, -3) + '.ts');
    if (existsSync(fileURLToPath(tsUrl))) return { url: tsUrl.href, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
