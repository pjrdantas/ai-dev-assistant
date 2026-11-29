import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rmdir, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { MongoHookConfiguration, defaultMongoHookConfiguration, mongoHookConfigurationPath, normalizeMongoHookConfiguration, writeMongoHookConfiguration } from '../infrastructure/mongo/mongoHookConfiguration.js';

const MANAGED_MARKER = '.ai-dev-assistant-managed';
const POWERSHELL_LAUNCHER = 'run-interaction-hook.ps1';
const SHELL_LAUNCHER = 'run-interaction-hook.sh';
const MANAGED_MARKER_CONTENT = 'AI Dev Assistant agent-scoped interaction capture\n';

export interface InteractionHookInstallation {
  readonly directory: string;
  readonly powershellLauncher: string;
  readonly shellLauncher: string;
  readonly mongoConfiguration: string;
}

export type AgentScopedHookRunnerState = 'current' | 'stale' | 'unknown' | 'not-installed';

function userHookPath(home: string): string {
  return join(process.env.COPILOT_HOME || join(home, '.copilot'), 'hooks', 'ai-dev-assistant-capture.json');
}

export function userHookRegistration(installation: InteractionHookInstallation, platform = process.platform): string {
  return formatUserHookRegistration(installation, platform, 15);
}

function formatUserHookRegistration(installation: InteractionHookInstallation, platform: NodeJS.Platform, submitTimeout: number): string {
  const command = platform === 'win32'
    ? { exec: 'powershell.exe', args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', installation.powershellLauncher] }
    : { exec: 'sh', args: [installation.shellLauncher] };
  const hook = { type: 'command', ...command, timeoutSec: 5 };
  return JSON.stringify({ version: 1, hooks: { userPromptSubmitted: [{ ...hook, timeoutSec: submitTimeout }], agentStop: [hook] } }, null, 2) + '\n';
}

export async function installAgentScopedHookRunner(homeDirectory: string, nodeExecutable: string, runner: string, configuration: MongoHookConfiguration = defaultMongoHookConfiguration()): Promise<InteractionHookInstallation> {
  const normalizedConfiguration = normalizeMongoHookConfiguration(configuration);
  const installation = installationAt(homeDirectory);
  const registrationPath = userHookPath(homeDirectory);
  const registration = userHookRegistration(installation);
  const existingRegistration = await readOptional(registrationPath);
  const legacyRegistration = formatUserHookRegistration(installation, process.platform, 5);
  const existingMarker = await readOptional(join(installation.directory, MANAGED_MARKER));
  if (existingRegistration !== undefined && existingRegistration !== registration
    && (existingMarker !== MANAGED_MARKER_CONTENT || existingRegistration !== legacyRegistration)) {
    throw new Error('O arquivo de hooks já existe com conteúdo não gerenciado.');
  }
  const existingLaunchers = await Promise.all([installation.powershellLauncher, installation.shellLauncher].map(readOptional));
  if (existingMarker !== MANAGED_MARKER_CONTENT && (existingMarker !== undefined || existingLaunchers.some((content) => content !== undefined) || await readOptional(installation.mongoConfiguration) !== undefined)) {
    throw new Error('Launchers preexistentes sem marcador válido do AI Dev Assistant; habilitação recusada para preservar a propriedade dos arquivos.');
  }
  if (existingMarker === MANAGED_MARKER_CONTENT && existingLaunchers.some((content, index) => content !== undefined && !isRecognizableManagedLauncher(content, index === 0))) {
    throw new Error('A instalação marcada contém launcher não reconhecido; nenhum arquivo foi sobrescrito. Revise os artefatos e autorize uma reinstalação explícita.');
  }
  const paths = [join(installation.directory, MANAGED_MARKER), installation.mongoConfiguration, installation.powershellLauncher, installation.shellLauncher];
  const snapshot = await Promise.all(paths.map(async (path) => ({ path, content: await readOptional(path) })));
  await mkdir(installation.directory, { recursive: true });
  try {
    await writeFile(join(installation.directory, MANAGED_MARKER), MANAGED_MARKER_CONTENT, 'utf8');
    await writeMongoHookConfiguration(installation.mongoConfiguration, normalizedConfiguration);
    await writeFile(installation.powershellLauncher, powershellLauncher(nodeExecutable, runner, installation.mongoConfiguration), 'utf8');
    await writeFile(installation.shellLauncher, shellLauncher(nodeExecutable, runner, installation.mongoConfiguration), 'utf8');
    if (existingRegistration === undefined) {
      await mkdir(dirname(registrationPath), { recursive: true });
      await writeFile(registrationPath, registration, { encoding: 'utf8', flag: 'wx' });
    } else if (existingRegistration === legacyRegistration) {
      const temporary = registrationPath + '.' + randomUUID() + '.tmp';
      try {
        await writeFile(temporary, registration, { encoding: 'utf8', flag: 'wx' });
        if (await readOptional(registrationPath) !== legacyRegistration) throw new Error('Registro de hooks alterado durante a atualização.');
        await rename(temporary, registrationPath);
      } finally { await unlinkIfPresent(temporary); }
    }
  } catch (error) {
    await Promise.all(snapshot.map(async ({ path, content }) => content === undefined ? unlinkIfPresent(path) : writeFile(path, content)));
    throw error;
  }
  return installation;
}

export async function uninstallAgentScopedHookRunner(homeDirectory: string): Promise<boolean> {
  const installation = installationAt(homeDirectory);
  try {
    if (await readFile(join(installation.directory, MANAGED_MARKER), 'utf8') !== MANAGED_MARKER_CONTENT) return false;
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }

  const registrationPath = userHookPath(homeDirectory);
  const registration = await readOptional(registrationPath);
  if (registration !== undefined && registration !== userHookRegistration(installation)
    && registration !== formatUserHookRegistration(installation, process.platform, 5)) return false;
  const launchers = await Promise.all([installation.powershellLauncher, installation.shellLauncher].map(readOptional));
  if (launchers.some((content, index) => content !== undefined && !isRecognizableManagedLauncher(content, index === 0))) return false;
  if (registration !== undefined) await unlinkIfPresent(registrationPath);
  for (const file of [installation.powershellLauncher, installation.shellLauncher, installation.mongoConfiguration, join(installation.directory, MANAGED_MARKER)]) {
    try { await unlink(file); } catch (error) { if (!isMissing(error)) throw error; }
  }
  try {
    if ((await readdir(installation.directory)).length === 0) await rmdir(installation.directory);
  } catch (error) { if (!isMissing(error)) throw error; }
  return true;
}

/** Removes only the global hook format written by AI Dev Assistant versions before agent-scoped hooks. */
export async function removeLegacyGlobalInteractionHook(homeDirectory: string): Promise<boolean> {
  const legacyPath = join(homeDirectory, '.copilot', 'hooks', 'ai-dev-assistant.json');
  try {
    const content = await readFile(legacyPath, 'utf8');
    if (!isLegacyAiDevAssistantHook(content)) return false;
    await unlink(legacyPath);
    return true;
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
}

export function installationAt(homeDirectory: string): InteractionHookInstallation {
  const directory = join(homeDirectory, '.copilot', 'ai-dev-assistant');
  return { directory, powershellLauncher: join(directory, POWERSHELL_LAUNCHER), shellLauncher: join(directory, SHELL_LAUNCHER), mongoConfiguration: mongoHookConfigurationPath(directory) };
}

export async function isAgentScopedHookRunnerInstalled(homeDirectory: string): Promise<boolean> {
  const installation = installationAt(homeDirectory);
  try {
    if (await readFile(join(installation.directory, MANAGED_MARKER), 'utf8') !== MANAGED_MARKER_CONTENT) return false;
    const registration = await readOptional(userHookPath(homeDirectory));
    return registration === userHookRegistration(installation)
      || registration === formatUserHookRegistration(installation, process.platform, 5);
  }
  catch (error) { if (isMissing(error)) return false; throw error; }
}

/**
 * Detects an outdated runner without treating an unknown launcher as owned.
 * A valid marker plus a recognizable launcher shape is the ownership proof used
 * for automatic repair after an extension update.
 */
export async function agentScopedHookRunnerState(
  homeDirectory: string,
  nodeExecutable: string,
  runner: string,
): Promise<AgentScopedHookRunnerState> {
  const installation = installationAt(homeDirectory);
  if (!await isAgentScopedHookRunnerInstalled(homeDirectory)) return 'not-installed';
  if (await readOptional(userHookPath(homeDirectory)) !== userHookRegistration(installation)) return 'stale';
  const [powershell, shell] = await Promise.all([readOptional(installation.powershellLauncher), readOptional(installation.shellLauncher)]);
  if (powershell === undefined || shell === undefined) return 'unknown';
  if (!isRecognizableManagedLauncher(powershell, true) || !isRecognizableManagedLauncher(shell, false)) return 'unknown';
  if (await readOptional(runner) === undefined) return 'stale';
  if (powershell.includes("Write-HookDiagnostic 'LAUNCHER_STARTED'") === false) return 'stale';
  return powershell === powershellLauncher(nodeExecutable, runner, installation.mongoConfiguration)
    && shell === shellLauncher(nodeExecutable, runner, installation.mongoConfiguration)
    ? 'current'
    : 'stale';
}

function powershellLauncher(nodeExecutable: string, runner: string, configuration: string): string {
  return `$ErrorActionPreference = 'Stop'
$env:ELECTRON_RUN_AS_NODE = '1'
$diagnosticsPath = Join-Path $env:USERPROFILE '.copilot\\ai-dev-assistant\\hook-diagnostics.jsonl'
$launcherTimer = [System.Diagnostics.Stopwatch]::StartNew()
$env:AI_DEV_ASSISTANT_HOOK_RUN_ID = [Guid]::NewGuid().ToString()
function Write-HookDiagnostic([string]$code) {
  try {
    $line = @{ timestamp = [DateTime]::UtcNow.ToString('o'); code = $code; runId = $env:AI_DEV_ASSISTANT_HOOK_RUN_ID; launcherMs = $launcherTimer.ElapsedMilliseconds } | ConvertTo-Json -Compress
    Add-Content -LiteralPath $diagnosticsPath -Value $line -Encoding utf8
  } catch {
    [Console]::Error.WriteLine("AI Dev Assistant hook diagnostic unavailable: $code")
  }
}
Write-HookDiagnostic 'LAUNCHER_STARTED'
# Windows PowerShell 5.1 decodes redirected stdin with the legacy console code page
# before it reaches the pipeline. Read the raw stream and decode the hook payload
# explicitly so UTF-8 JSON is not transformed before Node receives it.
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)

$inputStream = [Console]::OpenStandardInput()
$inputBuffer = New-Object System.IO.MemoryStream
$readBuffer = New-Object byte[] 4096
do {
  $readCount = $inputStream.Read($readBuffer, 0, $readBuffer.Length)
  if ($readCount -gt 0) { $inputBuffer.Write($readBuffer, 0, $readCount) }
} while ($readCount -gt 0)
$hookInput = [System.Text.UTF8Encoding]::new($false, $true).GetString($inputBuffer.ToArray())

try {
  Write-HookDiagnostic 'LAUNCHER_RUNNER_INVOKE'
  $env:AI_DEV_ASSISTANT_HOOK_INVOKED_MS = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds().ToString([System.Globalization.CultureInfo]::InvariantCulture)
  $hookInput | & '${powershellQuote(nodeExecutable)}' '${powershellQuote(runner)}' '--mongo-config' '${powershellQuote(configuration)}'
  $runnerExitCode = $LASTEXITCODE
  Write-HookDiagnostic 'LAUNCHER_RUNNER_EXIT'
  exit $runnerExitCode
} catch {
  Write-HookDiagnostic 'LAUNCHER_RUNNER_FAILURE'
  exit 1
}
`;
}

function shellLauncher(nodeExecutable: string, runner: string, configuration: string): string {
  return `#!/usr/bin/env sh\nexport ELECTRON_RUN_AS_NODE=1\nexec '${shellQuote(nodeExecutable)}' '${shellQuote(runner)}' '--mongo-config' '${shellQuote(configuration)}'\n`;
}

function isRecognizableManagedLauncher(content: string, powershell: boolean): boolean {
  if (powershell) {
    const baseShape = content.startsWith("$ErrorActionPreference = 'Stop'\n$env:ELECTRON_RUN_AS_NODE = '1'\n")
      && content.includes('$inputStream = [Console]::OpenStandardInput()')
      && content.includes('$hookInput = [System.Text.UTF8Encoding]::new($false, $true).GetString($inputBuffer.ToArray())')
      && /\| & '.+' '.+' '--mongo-config' '.+'/s.test(content);
    const legacyShape = /\| & '.+' '.+' '--mongo-config' '.+'\n\nexit \$LASTEXITCODE\n$/s.test(content);
    const diagnosticShape = content.includes("Write-HookDiagnostic 'LAUNCHER_STARTED'");
    return baseShape && (legacyShape || diagnosticShape);
  }
  return content.startsWith('#!/usr/bin/env sh\nexport ELECTRON_RUN_AS_NODE=1\n')
    && /exec '.+' '.+' '--mongo-config' '.+'\n$/s.test(content);
}

function powershellQuote(value: string): string { return value.replaceAll("'", "''"); }
function shellQuote(value: string): string { return value.replaceAll("'", "'\"'\"'"); }
function isLegacyAiDevAssistantHook(content: string): boolean {
  try {
    const parsed = JSON.parse(content) as { hooks?: { UserPromptSubmit?: unknown[] } };
    return parsed.hooks?.UserPromptSubmit?.some((entry) => typeof entry === 'object' && entry !== null && 'type' in entry && 'command' in entry && entry.type === 'command' && typeof entry.command === 'string' && entry.command.includes('interactionHookRunner.js')) === true;
  } catch { return false; }
}
function isMissing(error: unknown): boolean { return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT'; }
async function readOptional(path: string): Promise<string | undefined> { try { return await readFile(path, 'utf8'); } catch (error) { if (isMissing(error)) return undefined; throw error; } }
async function unlinkIfPresent(path: string): Promise<void> { try { await unlink(path); } catch (error) { if (!isMissing(error)) throw error; } }
