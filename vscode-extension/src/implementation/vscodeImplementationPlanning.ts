import * as vscode from 'vscode';
import path from 'node:path';
import type { ChatRequest, LocalPlanRequestFactory } from '../presentation/chatSession.js';
import type { WorkspaceInspection, WorkspaceInspector } from './localImplementationPlanner.js';
import type { WorkspaceEditGateway, WorkspaceEditLike } from './localImplementationExecutor.js';
import { verifyClampProfile } from './clampProfile.js';
import { workspaceKey } from '../interactions/interactionCapture.js';

/** Read-only Maven snapshot used by the local planner. It never writes or executes commands. */
export class VscodeWorkspaceInspector implements WorkspaceInspector {
  public async inspect(workspaceRoot: string): Promise<WorkspaceInspection> {
    const root = vscode.Uri.file(workspaceRoot);
    const files = await vscode.workspace.findFiles(new vscode.RelativePattern(root, '**/*.java'), '**/{target,out,node_modules}/**');
    const existingFiles = new Set(files.map((file) => path.relative(workspaceRoot, file.fsPath).replaceAll('\\', '/')));
    const pom = vscode.Uri.joinPath(root, 'pom.xml');
    let pomXml: string | undefined;
    try { pomXml = new TextDecoder('utf-8', { fatal: true }).decode(await vscode.workspace.fs.readFile(pom)); } catch { /* absent or unreadable */ }
    const conventionalDirectories = new Set<string>();
    for (const directory of ['src/main/java', 'src/test/java']) {
      try { await vscode.workspace.fs.stat(vscode.Uri.joinPath(root, directory)); conventionalDirectories.add(directory); } catch { /* absent */ }
    }
    return { pomXml, existingFiles, conventionalDirectories };
  }
}

export class VscodeWorkspaceEditGateway implements WorkspaceEditGateway {
  public create(): WorkspaceEditLike {
    const edit = new vscode.WorkspaceEdit();
    return {
      createFile: (uri, content, options) => {
        const target = vscode.Uri.file(uri);
        edit.createFile(target, options);
        edit.insert(target, new vscode.Position(0, 0), new TextDecoder().decode(content));
      },
      _edit: edit,
    } as WorkspaceEditLike & { _edit: vscode.WorkspaceEdit };
  }

  public async apply(edit: WorkspaceEditLike): Promise<boolean> {
    return vscode.workspace.applyEdit((edit as WorkspaceEditLike & { _edit: vscode.WorkspaceEdit })._edit);
  }
}

export const explicitJavaPlanRequest: LocalPlanRequestFactory = async (request: ChatRequest) => {
  const folders = vscode.workspace.workspaceFolders;
  const root = folders?.length === 1 ? folders[0]?.uri.fsPath : undefined;
  if (!root || workspaceKey(root) !== request.workspaceKey || !request.workspaceRoot
    || workspaceKey(request.workspaceRoot) !== request.workspaceKey || !vscode.workspace.isTrusted) {
    return { rejection: 'CLAMP_WORKSPACE_UNAVAILABLE' };
  }
  try {
    const pom = new TextDecoder('utf-8', { fatal: true }).decode(await vscode.workspace.fs.readFile(vscode.Uri.joinPath(vscode.Uri.file(root), 'pom.xml')));
    return verifyClampProfile(request, root, pom);
  } catch { return { rejection: 'CLAMP_POM_UNAVAILABLE' }; }
};
