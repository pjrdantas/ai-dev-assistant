import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';

const extensionRoot = process.cwd();

function isCommitPinnedGraphicReference(reference: string, expectedPath: string): boolean {
  try {
    const url = new URL(reference);
    const [owner, repository, commit, ...assetPath] = url.pathname.split('/').filter(Boolean);
    return url.protocol === 'https:'
      && url.hostname === 'raw.githubusercontent.com'
      && owner === 'pjrdantas'
      && repository === 'ai-dev-assistant'
      && /^[a-f0-9]{40}$/i.test(commit ?? '')
      && assetPath.join('/') === expectedPath;
  } catch {
    return false;
  }
}

test('contribui o Custom Agent e as tools de memória sem restringir ferramentas nativas ou modelo', async () => {
  const manifest = JSON.parse(await readFile(join(extensionRoot, 'package.json'), 'utf8')) as {
    readonly contributes: {
      readonly chatAgents?: readonly { readonly path: string }[];
      readonly commands?: readonly { readonly command: string }[];
      readonly languageModelTools?: readonly {
        readonly name: string;
        readonly canBeReferencedInPrompt?: boolean;
        readonly toolReferenceName?: string;
        readonly inputSchema?: { readonly required?: readonly string[] };
      }[];
      readonly views?: Record<string, readonly { readonly id: string; readonly name: string; readonly type?: string; readonly icon?: string }[]>;
      readonly viewsContainers?: { readonly activitybar?: readonly { readonly id: string; readonly title: string; readonly icon: string }[]; readonly secondarySidebar?: readonly { readonly id: string; readonly title: string; readonly icon: string }[] };
      readonly configuration?: { readonly properties?: Record<string, { readonly default?: string }> };
    };
  };
  const agentPath = manifest.contributes.chatAgents?.[0]?.path;
  const packageJson = await readFile(join(extensionRoot, 'package.json'), 'utf8');
  assert.ok(!manifest.contributes.commands?.some((command) => command.command === 'aiDevAssistant.queryLocalMemory'));
  const packageManifest = JSON.parse(packageJson) as { readonly name?: string; readonly publisher?: string; readonly displayName?: string; readonly version?: string; readonly icon?: string; readonly activationEvents?: readonly string[] };
  assert.equal(packageManifest.name, 'ai-dev-assistant-hia');
  assert.equal(packageManifest.publisher, 'ai-dev-assistant-hia');
  assert.equal(`${packageManifest.publisher}.${packageManifest.name}`, 'ai-dev-assistant-hia.ai-dev-assistant-hia');
  assert.equal(packageManifest.displayName, 'AI DEV ASSISTANT — HIA');
  assert.equal(packageManifest.version, '0.1.15');
  assert.equal(packageManifest.icon, 'media/ai-dev-assistant-icon.png');
  const marketplaceIcon = await readFile(join(extensionRoot, packageManifest.icon!));
  assert.equal(marketplaceIcon.toString('hex', 0, 8), '89504e470d0a1a0a');
  assert.equal(marketplaceIcon.readUInt32BE(16), 512);
  assert.equal(marketplaceIcon.readUInt32BE(20), 512);
  const activityBarIcon = await readFile(join(extensionRoot, 'media', 'brain-circuit.svg'), 'utf8');
  assert.match(activityBarIcon, /#60A5FA/i);
  const visualResources = [
    'ai-dev-assistant-icon.png',
    'brain-circuit.svg',
    'readme-architecture.png',
    'readme-full-partial-none.png',
    'readme-knowledge-lifecycle.png',
    'readme-token-context.png',
  ];
  for (const resource of visualResources) {
    await readFile(join(extensionRoot, 'media', resource));
  }
  const readmes = [
    { path: join(extensionRoot, '..', 'README.md'), base: join(extensionRoot, '..'), prefix: 'vscode-extension/media/' },
    { path: join(extensionRoot, 'README.md'), base: extensionRoot, prefix: 'media/' },
  ];
  for (const readme of readmes) {
    const markup = await readFile(readme.path, 'utf8');
    const references = [...markup.matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["']/g)].map((match) => match[1]!);
    for (const resource of visualResources.filter((item) => item.endsWith('.png') && item !== 'ai-dev-assistant-icon.png')) {
      const expectedReference = `${readme.prefix}${resource}`;
      const repositoryPath = readme.prefix === 'media/' ? `vscode-extension/${expectedReference}` : expectedReference;
      const hasExpectedReference = references.includes(expectedReference)
        || references.some((reference) => isCommitPinnedGraphicReference(reference, repositoryPath));
      assert.ok(hasExpectedReference, `${readme.path} must reference ${expectedReference} or its HTTPS commit-pinned URL`);
    }
    const expectedProductIcon = `${readme.prefix}ai-dev-assistant-icon.png`;
    const productIconPath = readme.prefix === 'media/' ? `vscode-extension/${expectedProductIcon}` : expectedProductIcon;
    const hasProductIconReference = references.includes(expectedProductIcon)
      || references.some((reference) => isCommitPinnedGraphicReference(reference, productIconPath));
    assert.ok(hasProductIconReference, `${readme.path} must reference ${expectedProductIcon} or its HTTPS commit-pinned URL`);
    for (const reference of references) {
      if (reference.startsWith('https://')) {
        const resource = reference.split('/').at(-1)!;
        assert.ok(visualResources.includes(resource), `${readme.path} must reference a known product graphic`);
        await readFile(join(extensionRoot, 'media', resource));
      } else {
        await readFile(join(readme.base, reference));
      }
    }
  }
  assert.ok(packageManifest.activationEvents?.includes('onView:aiDevAssistant.control'));
  assert.ok(packageManifest.activationEvents?.includes('onView:aiDevAssistant.view'));
  assert.ok(packageManifest.activationEvents?.includes('onCommand:aiDevAssistant.mongodbStatus'));
  assert.equal(agentPath, './agents/ai-dev-assistant.agent.md');
  const tools = manifest.contributes.languageModelTools;
  assert.deepEqual(tools?.map((tool) => tool.name), [
    'ai-dev-assistant_searchMemory', 'ai-dev-assistant_saveMemory', 'ai-dev-assistant_evaluateG1',
  ]);
  assert.ok(tools?.every((tool) => /^[\w-]+$/.test(tool.name) && !tool.name.includes('.')));
  assert.deepEqual(tools?.map((tool) => tool.toolReferenceName), ['searchMemory', 'saveMemory', 'evaluateG1']);
  assert.ok(tools?.every((tool) => tool.canBeReferencedInPrompt === true));
  assert.deepEqual(tools?.[1]?.inputSchema?.required, ['originalRequest', 'solution']);
  assert.equal(manifest.contributes.viewsContainers?.activitybar, undefined);
  assert.deepEqual(manifest.contributes.viewsContainers?.secondarySidebar, [
    { id: 'aiDevAssistant', title: 'AI DEV ASSISTANT', icon: './media/brain-circuit.svg' },
  ]);
  assert.deepEqual(manifest.contributes.views?.aiDevAssistant, [
    { id: 'aiDevAssistant.view', name: 'Chat', type: 'webview', icon: './media/brain-circuit.svg' },
    { id: 'aiDevAssistant.control', name: 'Controle', icon: './media/brain-circuit.svg' },
  ]);
  assert.equal(manifest.contributes.configuration?.properties?.['aiDevAssistant.mongodb.uri']?.default, 'mongodb://127.0.0.1:27017');
  assert.equal(manifest.contributes.configuration?.properties?.['aiDevAssistant.mongodb.database']?.default, 'ai_dev_assistant_v2');

  const agent = (await readFile(join(extensionRoot, agentPath!), 'utf8')).replace(/\r\n/g, '\n');
  assert.match(agent, /^---[\s\S]*name: AI Dev Assistant/m);
  assert.match(agent, /^user-invocable: false$/m);
  assert.match(agent, /^disable-model-invocation: false$/m);
  assert.doesNotMatch(agent, /^(model|hooks):/m);
  assert.doesNotMatch(agent, /^tools:/m);
  assert.doesNotMatch(agent, /decision:\s*block/);
  assert.doesNotMatch(agent, /\.copilot\/hooks/);
  assert.match(agent, /#tool:searchMemory/);
  assert.match(agent, /#tool:saveMemory/);
  assert.doesNotMatch(agent, /#tool:aiDevAssistant\./);

  const memoryTools = await readFile(join(extensionRoot, 'src', 'copilot', 'memoryTools.ts'), 'utf8');
  const toolReferenceUtils = await readFile(join(extensionRoot, 'src', 'copilot', 'toolReferenceUtils.ts'), 'utf8');
  assert.match(memoryTools, /SEARCH_MEMORY_TOOL = 'ai-dev-assistant_searchMemory'/);
  assert.match(memoryTools, /SAVE_MEMORY_TOOL = 'ai-dev-assistant_saveMemory'/);
  assert.match(memoryTools, /registerTool\(SEARCH_MEMORY_TOOL,/);
  assert.match(memoryTools, /registerTool\(SAVE_MEMORY_TOOL,/);
  assert.match(memoryTools, /new vscode\.LanguageModelTextPart\(text\)/);
  assert.doesNotMatch(memoryTools, /LanguageModelDataPart\.text/);
  assert.doesNotMatch(memoryTools, /LanguageModelDataPart\.json/);
  assert.match(memoryTools, /from '\.\/toolReferenceUtils\.js'/);
  assert.match(toolReferenceUtils, /export function stripToolReference/);
  assert.doesNotMatch(toolReferenceUtils, /from 'vscode'|import \* as vscode/);
  assert.match(memoryTools, /readonly originalRequest: string/);
  const saveTool = memoryTools.slice(memoryTools.indexOf('export class SaveMemoryTool'));
  assert.match(saveTool, /options\.input\.originalRequest/);
  assert.doesNotMatch(saveTool, /options\.input\.request/);

  assert.doesNotMatch(packageJson, /Groq(?: AI)?/i);

  const embeddingProvider = await readFile(join(extensionRoot, 'src', 'infrastructure', 'onnx', 'localEmbeddingProvider.ts'), 'utf8');
  assert.match(embeddingProvider, /import type \* as ort from 'onnxruntime-web'/);
  assert.match(embeddingProvider, /await import\('onnxruntime-web'\)/);
  assert.doesNotMatch(embeddingProvider, /import \* as ort from 'onnxruntime-web'/);

  const extension = (await readFile(join(extensionRoot, 'src', 'extension.ts'), 'utf8')).replace(/\r\n/g, '\n');
  const bootstrap = (await readFile(join(extensionRoot, 'src', 'bootstrap', 'extensionBootstrap.ts'), 'utf8')).replace(/\r\n/g, '\n');
  assert.match(extension, /initializeExtensionBootstrap\(context\)/);
  assert.match(bootstrap, /registerTreeDataProvider\('aiDevAssistant\.control'/);
  assert.match(bootstrap, /registerWebviewViewProvider\(\s*'aiDevAssistant\.view'/);
  assert.match(bootstrap, /context\.subscriptions\.push\([\s\S]*registerWebviewViewProvider/);
  const chatProvider = (await readFile(join(extensionRoot, 'src', 'presentation', 'aiDevAssistantChat.ts'), 'utf8')).replace(/\r\n/g, '\n');
  assert.match(chatProvider, /implements vscode\.WebviewViewProvider/);
  assert.match(chatProvider, /resolveWebviewView\(view: vscode\.WebviewView\)/);
  assert.match(chatProvider, /view\.webview\.html = chatHtml\(view\.webview\)/);
  assert.match(chatProvider, /default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-/);
  assert.match(chatProvider, /acquireVsCodeApi\(\)/);
  assert.match(chatProvider, /min-height:0/);
  assert.match(chatProvider, /overflow-y:auto/);
  assert.match(chatProvider, /id="composer"/);
  assert.match(chatProvider, /new-messages/);
  assert.match(chatProvider, /<table>/);
  const controlCenter = (await readFile(join(extensionRoot, 'src', 'presentation', 'controlCenter.ts'), 'utf8')).replace(/\r\n/g, '\n');
  assert.doesNotMatch(controlCenter, /workbench\.action\.chat\.open|aiDevAssistant\.queryLocalMemory/);
  assert.doesNotMatch(extension, /\.generate\(/);
  assert.match(extension, /const selectedWorkspaceKey = projectContext\.currentSearchWorkspaceKey\(\)/);
  assert.match(extension, /interactions\.statistics\(selectedWorkspaceKey, projectContext\.currentWorkspaceOrigins\(\)\)/);
  assert.doesNotMatch(extension, /workspaceFolders\?\.\[0\]/);
  assert.match(extension, /installAgentScopedHookRunner/);
  assert.doesNotMatch(extension.split('/*')[0]!, /removeLegacyGlobalInteractionHook/);
  assert.doesNotMatch(extension, /enableCustomAgentHooksWhenRegistered/);
  assert.doesNotMatch(extension, /chat\.useCustomAgentHooks/);
  assert.match(extension, /uninstallAgentScopedHookRunner/);
  assert.doesNotMatch(extension, /\.copilot', 'hooks'/);
  assert.doesNotMatch(extension, /resolveAud13WorkspaceMongoConfiguration|AUD-13 workspace-routed/);
  assert.doesNotMatch(extension, /configurationCoordinator\.reconcile\(/);
  assert.doesNotMatch(extension, /onDidChangeConfiguration/);
  assert.match(extension, /getConfiguration\('aiDevAssistant\.mongodb'\)/);
  assert.match(packageJson, /"version": "0\.1\.15"/);

  const hookRunner = await readFile(join(extensionRoot, 'src', 'interactions', 'interactionHookRunner.ts'), 'utf8');
  assert.match(hookRunner, /normalizeHookInput/);
  assert.match(hookRunner, /userPromptSubmitted/);
  assert.match(hookRunner, /agentStop/);
  assert.match(hookRunner, /UserPromptSubmit/);
  assert.match(hookRunner, /Stop/);
  assert.match(hookRunner, /interactionFromUserPrompt\(input\)/);
  assert.doesNotMatch(hookRunner, /continue.*true/);
  assert.doesNotMatch(hookRunner, /localEmbeddingProvider|onnxruntime-web|vscode\.lm/);
});
test('instrui o agent loop a consultar e salvar memória automaticamente', async () => {
  const agent = (await readFile(join(extensionRoot, 'agents', 'ai-dev-assistant.agent.md'), 'utf8')).replace(/\r\n/g, '\n');
  assert.match(agent, /MUST chamar `searchMemory`[\s\S]*antes de produzir uma nova solução técnica/);
  assert.match(agent, /MUST chamar `saveMemory` antes de[\s\S]*resposta final/);
  assert.match(agent, /copie literalmente a solicitação original real do usuário/);
  assert.match(agent, /prompt original do\nusuário literalmente/);
  assert.match(agent, /queryKind: ORIGINAL/);
  assert.match(agent, /queryKind: SEMANTIC/);
  assert.match(agent, /NEVER exija que o usuário escreva `#saveMemory` manualmente/);

  const packageJson = await readFile(join(extensionRoot, 'package.json'), 'utf8');
  assert.match(packageJson, /Use esta tool antes de produzir uma nova solução técnica/);
  assert.match(packageJson, /request literalmente igual ao prompt original/);

  const bootstrap = (await readFile(join(extensionRoot, 'src', 'bootstrap', 'extensionBootstrap.ts'), 'utf8')).replace(/\r\n/g, '\n');
  const forwarder = (await readFile(join(extensionRoot, 'src', 'copilot', 'copilotForwarder.ts'), 'utf8')).replace(/\r\n/g, '\n');
  const mongoConfiguration = (await readFile(join(extensionRoot, 'src', 'infrastructure', 'mongo', 'mongoHookConfiguration.ts'), 'utf8')).replace(/\r\n/g, '\n');
  assert.match(packageJson, /use esta tool antes da resposta final para salvá-la automaticamente/);
});

test('gera registro de usuário Copilot com eventos oficiais e argumentos separados', async () => {
  const { installationAt, userHookRegistration } = await import('../src/interactions/interactionHookInstallation.js');
  const installation = installationAt(process.cwd());
  const registration = JSON.parse(userHookRegistration(installation, 'win32'));
  assert.equal(registration.version, 1);
  assert.deepEqual(Object.keys(registration.hooks), ['userPromptSubmitted', 'agentStop']);
  for (const entries of Object.values(registration.hooks) as Array<Array<{ exec: string; args: string[] }>>) {
    assert.equal(entries[0]?.exec, 'powershell.exe');
    assert.equal(entries[0]?.args.at(-1), installation.powershellLauncher);
  }
});
