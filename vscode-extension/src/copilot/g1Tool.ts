import * as vscode from 'vscode';
import { buildG1Registry, type G1CapabilityStatus } from '../experimental/g1/registry.js';
import { G1Runtime, type G1RuntimeInput } from '../experimental/g1/runtime.js';
import { extractG1Intake, type G1IntakeRequirement } from '../experimental/g1/router.js';
import type { LocalMemoryService } from '../knowledge/localMemoryService.js';
import type { DecisionInput } from '../experimental/decision-core/types.js';
import { createJsonTextToolResult } from '../shared/textToolResult.js';

export const G1_EVALUATE_TOOL = 'ai-dev-assistant_evaluateG1';

export interface G1EvaluateInput {
  readonly context: DecisionInput['context'];
  readonly requirements: DecisionInput['requirements'];
  readonly intake?: readonly G1IntakeRequirement[];
  readonly registryRecords?: readonly G1CapabilityStatus[];
}

export function registerG1Tool(context: vscode.ExtensionContext, runtime: G1Runtime, memory: Pick<LocalMemoryService, 'search'>): void {
  context.subscriptions.push(vscode.lm.registerTool(G1_EVALUATE_TOOL, new G1EvaluateTool(runtime, memory)));
}

export class G1EvaluateTool implements vscode.LanguageModelTool<G1EvaluateInput> {
  public constructor(private readonly runtime: G1Runtime, private readonly memory: Pick<LocalMemoryService, 'search'>) {}

  public prepareInvocation(): vscode.PreparedToolInvocation {
    return { invocationMessage: 'Avaliando requisitos G1 com roteamento e evidência determinísticos' };
  }

  public async invoke(options: vscode.LanguageModelToolInvocationOptions<G1EvaluateInput>): Promise<vscode.LanguageModelToolResult> {
    const input = options.input;
    if (!Array.isArray(input.requirements)) throw new TypeError('G1 requirements must be structured');
    const intake = input.intake === undefined ? extractG1Intake(input.requirements) : input.intake;
    if (!Array.isArray(intake)) throw new TypeError('G1 intake must be structured');
    const registry = buildG1Registry(input.registryRecords ?? []);
    const runtimeInput: G1RuntimeInput = { context: input.context, requirements: input.requirements, intake, registry };
    const result = await this.runtime.evaluateFromMemory(runtimeInput, this.memory);
    return createJsonTextToolResult(result, (text) => new vscode.LanguageModelTextPart(text), (content) => new vscode.LanguageModelToolResult([...content]));
  }
}
