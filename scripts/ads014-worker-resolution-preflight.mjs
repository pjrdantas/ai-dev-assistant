import { existsSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const result = { probe: 'ADS014_WORKER_RESOLUTION_PREFLIGHT', importsExecuted: 0, packages: {} };
const packageNames = ['@huggingface/tokenizers', 'onnxruntime-web'];
const importOnly = process.argv.includes('--import-only');
function inside(candidate, root) {
  const rel = relative(root, candidate);
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel));
}
function fail(code) {
  console.log(JSON.stringify({ ...result, status: code }));
  process.exitCode = 3;
}
try {
  const approvedModules = process.env.ADS014_APPROVED_NODE_MODULES;
  if (!approvedModules || !isAbsolute(approvedModules) || !existsSync(approvedModules)) {
    fail('APPROVED_MODULE_ROOT_MISSING');
  } else {
    const thisDir = dirname(fileURLToPath(import.meta.url));
    if (!existsSync(join(thisDir, 'nliModelLoader.js'))) {
      fail('PROBE_NOT_ALONGSIDE_COMPILED_LOADER');
    } else {
      const root = realpathSync.native(approvedModules);
      if (!statSync(root).isDirectory()) throw Error('INVALID_ROOT');
      let ready = true;
      const targets = new Map();
      for (const pkg of packageNames) {
        try {
          const target = fileURLToPath(import.meta.resolve(pkg));
          const physical = realpathSync.native(target);
          if (!statSync(physical).isFile() || !inside(physical, root)) {
            ready = false;
            result.packages[pkg] = 'RESOLVED_OUTSIDE_APPROVED_ROOT';
          } else {
            targets.set(pkg, physical);
            result.packages[pkg] = 'RESOLVABLE_IN_APPROVED_ROOT';
          }
        } catch {
          ready = false;
          result.packages[pkg] = 'ERR_MODULE_NOT_FOUND_OR_NOT_FILE';
        }
      }
      if (ready && importOnly) {
        for (const [pkg, physical] of targets) {
          try {
            result.importsExecuted++;
            const imported = await import(pathToFileURL(physical).href);
            const exported = pkg === packageNames[0] ? imported.Tokenizer : imported.InferenceSession?.create;
            if (typeof exported !== 'function') throw new Error('EXPECTED_EXPORT_MISSING');
            result.packages[pkg] = { status: 'IMPORTED', physical };
          } catch (error) {
            ready = false;
            result.packages[pkg] = { status: 'IMPORT_FAILED', physical, code: error?.code ?? 'IMPORT_OR_EXPORT_FAILURE' };
          }
        }
        Object.assign(result, { pid: process.pid, executable: process.execPath, cwd: process.cwd(), nodeVersion: process.version });
      }
      console.log(JSON.stringify({ ...result, status: ready ? importOnly ? 'IMPORTS_VERIFIED' : 'READY_NOT_IMPORTED' : 'BLOCKED' }));
      if (!ready) process.exitCode = 3;
    }
  }
} catch {
  fail('PHYSICAL_RESOLUTION_FAILED');
}
