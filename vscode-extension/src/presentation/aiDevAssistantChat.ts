import { chatG1Evaluator } from './chatG1Evaluator.js';
import * as vscode from 'vscode';

import type { CopilotForwarder } from '../copilot/copilotForwarder.js';
import type { MemorySearchResult } from '../knowledge/localMemoryService.js';
import type { LocalKnowledge } from '../knowledge/memoryRepository.js';
import { memoryProvenance, memoryScope } from '../infrastructure/file/localMemoryStore.js';
import { actionPresentation, actionsFor, ChatSessionController, ChatSessionEvent, ChatRequest, memoryResultMessage } from './chatSession.js';
import type { LocalPlanner, LocalPlanRequestFactory } from './chatSession.js';
import type { LocalImplementationExecutor, LocalTestExecutor } from './chatSession.js';
import type { ProjectContextReader } from './chatSession.js';
import type { G1Runtime } from '../experimental/g1/runtime.js';
import type { ChatHistoryPersistence } from './chatSession.js';

const MAX_MESSAGE_BYTES = 80_000;

interface StoredMemoryPresentation {
  readonly id: string;
  readonly originalRequest: string;
  readonly response: string;
  readonly provenance: string;
  readonly scope: string;
  readonly contextKey: string;
}

export class AiDevAssistantChatProvider implements vscode.WebviewViewProvider {
  private view: vscode.WebviewView | undefined;
  private readonly controller: ChatSessionController;
  private disposed = false;
  private webviewReady = false;
  private pendingStoredMemory: StoredMemoryPresentation | undefined;

  public constructor(
    memory: { search(request: string, queryKind?: 'ORIGINAL' | 'SEMANTIC'): Promise<MemorySearchResult> },
    copilot: CopilotForwarder,
    currentWorkspace: () => string | undefined,
    planner?: LocalPlanner,
    planRequestFactory?: LocalPlanRequestFactory,
    implementationExecutor?: LocalImplementationExecutor,
    testExecutor?: LocalTestExecutor,
    currentWorkspaceRoot: () => string | undefined = currentWorkspace,
    projectContext?: ProjectContextReader,
    g1Runtime?: G1Runtime,
    historyPersistence?: ChatHistoryPersistence,
  ) {
    this.controller = new ChatSessionController(
      memory,
      copilot,
      currentWorkspace,
      (event) => this.onSessionEvent(event),
      async () => {
        const choice = await vscode.window.showWarningMessage(
          'A solicitação original restringe alterações no workspace. Deseja autorizar alterações nesta nova etapa de implementação?',
          { modal: true },
          'Autorizar implementação',
        );
        return choice === 'Autorizar implementação';
      },
      planner,
      planRequestFactory,
      implementationExecutor,
      async (request) => {
        const files = request.plan?.files.map((file) => file.relativePath).join(', ') ?? '';
        const choice = await vscode.window.showWarningMessage(`A operação criará estes arquivos em ${request.plan?.workspaceRoot}: ${files}`, { modal: true }, 'Aplicar implementação local');
        return choice === 'Aplicar implementação local';
      },
      testExecutor,
      async (request) => {
        const choice = await vscode.window.showWarningMessage(`Executar somente o comando autorizado "mvn test" em ${request.workspaceRoot ?? request.workspaceKey}? A execução pode produzir arquivos normais de build no projeto.`, { modal: true }, 'Executar testes');
        return choice === 'Executar testes';
      },
      currentWorkspaceRoot,
      projectContext,
      g1Runtime === undefined ? undefined : chatG1Evaluator(g1Runtime),
      historyPersistence,
    );
  }

  public resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    this.disposed = false;
    this.webviewReady = false;
    view.webview.options = { enableScripts: true, localResourceRoots: [] };
    view.webview.html = chatHtml(view.webview);
    view.webview.onDidReceiveMessage((message: unknown) => { void this.handleMessage(message); }, undefined, []);
    view.onDidDispose(() => { this.view = undefined; this.disposed = true; this.webviewReady = false; });
    void this.postHistory();
  }

  public async showStoredMemory(knowledge: LocalKnowledge): Promise<void> {
    this.pendingStoredMemory = {
      id: knowledge.id,
      originalRequest: knowledge.originalRequest,
      response: knowledge.response,
      provenance: memoryProvenance(knowledge),
      scope: memoryScope(knowledge),
      contextKey: knowledge.contextKey,
    };
    try {
      await vscode.commands.executeCommand('aiDevAssistant.view.open', { preserveFocus: false });
      this.view?.show(false);
      await this.flushPendingStoredMemory();
    } catch (error) {
      this.pendingStoredMemory = undefined;
      throw error;
    }
  }

  private async handleMessage(value: unknown): Promise<void> {
    if (!isMessage(value) || this.disposed) return;
    if (value.type === 'ready') {
      this.webviewReady = true;
      await this.flushPendingStoredMemory();
      return;
    }
    if (value.type === 'submit') {
      if (byteLength(value.prompt!) > MAX_MESSAGE_BYTES) return this.post({ type: 'error', message: 'A mensagem excede o limite permitido.' });
      await this.controller.submit(value.prompt!);
    } else if (value.type === 'accept') {
      const accepted = this.controller.accept(value.id!);
      if (accepted !== undefined) this.postRequest(accepted);
    } else if (value.type === 'forward') {
      const updated = await this.controller.forward(value.id!);
      if (updated !== undefined) this.postRequest(updated);
    } else if (value.type === 'prepareLocal') {
      const updated = await this.controller.prepareLocal(value.id!);
      if (updated !== undefined) this.postRequest(updated);
    } else if (value.type === 'previewRendered') {
      this.controller.recordPresentedPreview(value.id!, value.fingerprint!);
    } else if (value.type === 'applyLocal') {
      const updated = await this.controller.applyLocal(value.id!, value.fingerprint);
      if (updated !== undefined) this.postRequest(updated);
    } else if (value.type === 'runTests') {
      const updated = await this.controller.runTests(value.id!);
      if (updated !== undefined) this.postRequest(updated);
    }
  }

  private onSessionEvent(event: ChatSessionEvent): void {
    if (event.activeRequestId !== undefined) this.post({ type: 'active-request', id: event.activeRequestId });
    if (event.type === 'ERROR' && event.message !== undefined) this.post({ type: 'error', message: event.message });
    if (event.request !== undefined) this.postRequest(event.request);
  }

  private async postHistory(): Promise<void> {
    try {
      await this.controller.restore();
      const activeRequestId = this.controller.activeRequestId();
      if (activeRequestId !== undefined) this.post({ type: 'active-request', id: activeRequestId });
      for (const request of this.controller.history()) this.postRequest(request);
    } catch { /* no workspace */ }
  }

  private async flushPendingStoredMemory(): Promise<void> {
    const view = this.view;
    const memory = this.pendingStoredMemory;
    if (view === undefined || !this.webviewReady || memory === undefined) return;
    const delivered = await view.webview.postMessage({ type: 'stored-memory', memory });
    if (delivered && this.pendingStoredMemory === memory) this.pendingStoredMemory = undefined;
  }

  private postRequest(request: ChatRequest): void {
    const actions = this.controller.activeRequestId(request.workspaceKey) === request.id
      ? actionsFor(request).map((action) => ({ action, ...actionPresentation(action, request) }))
      : [];
    this.post({ type: 'request', request, actions, resultMessage: request.result === undefined ? undefined : memoryResultMessage(request.result.matchType) });
  }
  private post(message: unknown): void { void this.view?.webview.postMessage(message); }
}

function isMessage(value: unknown): value is { type: 'ready' | 'submit' | 'accept' | 'forward' | 'prepareLocal' | 'applyLocal' | 'runTests' | 'previewRendered'; prompt?: string; id?: string; fingerprint?: string } {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  if (candidate.type === 'ready') return true;
  if (!['submit', 'accept', 'forward', 'prepareLocal', 'applyLocal', 'runTests', 'previewRendered'].includes(String(candidate.type))) return false;
  if (candidate.type === 'submit') return typeof candidate.prompt === 'string' && candidate.prompt.length <= 20_000;
  if (candidate.type === 'previewRendered' || candidate.type === 'applyLocal') {
    if (typeof candidate.fingerprint !== 'string' || !/^[a-f0-9]{64}$/u.test(candidate.fingerprint)) return false;
  }
  return typeof candidate.id === 'string' && candidate.id.length <= 100;
}

function byteLength(value: string): number { return new TextEncoder().encode(value).byteLength; }

function chatHtml(webview: vscode.Webview): string {
  const nonce = randomNonce();
  const csp = `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src 'none'; img-src 'none';`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${styles()}</style></head><body><header><div class="brand-heading"><svg class="brand-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="#60A5FA" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 13h4"/><path d="M12 18h6a2 2 0 012 2v1"/><path d="M12 8h8"/><path d="M12 9a4.17 4.17 0 01-3 4"/><path d="M16 8V5a2 2 0 012-2"/><path d="M6 18a4 4 0 01-2-7.465"/><path d="M6.004 5.125a4 4 0 00-2.526 5.77"/><path d="M6.294 6.294A3 3 0 1112 5v13a4 4 0 11-7.967-.518"/><circle cx="16" cy="13" r="0.5" fill="#60A5FA"/><circle cx="18" cy="3" r="0.5" fill="#60A5FA"/><circle cx="20" cy="21" r="0.5" fill="#60A5FA"/><circle cx="20" cy="8" r="0.5" fill="#60A5FA"/></svg><strong>AI DEV ASSISTANT</strong></div><span><b>Hybrid Intelligence Architecture (HIA)</b></span><span>Memória técnica inteligente e economia de tokens para GitHub Copilot.</span></header><main id="history" aria-live="polite"></main><div id="new-messages" role="status">Novas mensagens</div><form id="composer"><textarea id="prompt" maxlength="20000" placeholder="Descreva sua solicitação técnica..."></textarea><button type="submit">Consultar memória</button></form><script nonce="${nonce}">${script()}</script></body></html>`;
}

function randomNonce(): string { return `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`; }
function styles(): string { return `:root{font-family:var(--vscode-font-family);color:var(--vscode-foreground);background:var(--vscode-sideBar-background)}*{box-sizing:border-box}html,body{height:100%;margin:0}body{display:flex;flex-direction:column;min-height:0}header{flex:0 0 auto;display:flex;flex-direction:column;gap:4px;padding:12px 12px 10px;border-bottom:1px solid var(--vscode-panel-border);background:var(--vscode-sideBar-background)}.brand-heading{display:flex;align-items:center;gap:8px}.brand-icon{width:24px;height:24px;flex:none}header span{font-size:.85em;color:var(--vscode-descriptionForeground)}#history{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:4px 12px 12px}#new-messages{display:none;position:absolute;right:12px;bottom:112px;border:1px solid var(--vscode-focusBorder);border-radius:10px;background:var(--vscode-editorWidget-background);color:var(--vscode-foreground);font-size:.8em;padding:3px 8px}article{border:1px solid var(--vscode-panel-border);border-radius:6px;padding:10px;margin:8px 0;overflow-wrap:anywhere}.user{background:var(--vscode-textBlockQuote-background);white-space:pre-wrap}.meta{font-size:.8em;color:var(--vscode-descriptionForeground);margin-bottom:6px}.solution{white-space:normal}.solution p{margin:6px 0}.solution table{border-collapse:collapse;margin:8px 0;max-width:100%;display:block;overflow:auto}.solution th,.solution td{border:1px solid var(--vscode-panel-border);padding:4px 7px;text-align:left}.solution th{background:var(--vscode-textBlockQuote-background)}.solution pre{white-space:pre-wrap;background:var(--vscode-textCodeBlock-background);padding:8px;overflow:auto}.actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}button{color:var(--vscode-button-foreground);background:var(--vscode-button-background);border:0;border-radius:2px;padding:6px 10px;cursor:pointer}button:disabled{opacity:.6}#composer{flex:0 0 auto;padding:10px 12px 12px;border-top:1px solid var(--vscode-panel-border);background:var(--vscode-sideBar-background)}textarea{display:block;width:100%;min-height:90px;max-height:35vh;box-sizing:border-box;resize:vertical;background:var(--vscode-input-background);color:var(--vscode-input-foreground);border:1px solid var(--vscode-input-border);padding:8px;margin:0 0 8px;font:inherit}`; }
function script(): string { return `const api=acquireVsCodeApi(),h=document.getElementById('history'),f=document.getElementById('composer'),p=document.getElementById('prompt'),n=document.getElementById('new-messages');let nearBottom=true;h.addEventListener('scroll',()=>{nearBottom=h.scrollHeight-h.scrollTop-h.clientHeight<48;if(nearBottom)n.style.display='none'});const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const hideActions=()=>h.querySelectorAll('.actions').forEach(node=>node.remove());const md=s=>{const lines=String(s).split('\\n'),out=[];let code=false,rows=[];const flush=()=>{if(!rows.length)return;const cells=x=>x.trim().replace(/^\\|/,'').replace(/\\|$/,'').split('|').map(esc);const head=cells(rows[0]);const body=rows.slice(rows.length>1&&/^\\s*\\|?\\s*:?-{3,}/.test(rows[1])?2:1);out.push('<table><thead><tr>'+head.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+body.map(row=>'<tr>'+cells(row).map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table>');rows=[]};for(const line of lines){if(line.startsWith(String.fromCharCode(96)+String.fromCharCode(96)+String.fromCharCode(96))){flush();if(code){out.push('</code></pre>');code=false}else{out.push('<pre><code>');code=true}continue}if(code){out.push(esc(line)+'<br>');continue}if(/^\\s*\\|.*\\|\\s*$/.test(line)){rows.push(line);continue}flush();if(/^### /.test(line))out.push('<h4>'+esc(line.slice(4))+'</h4>');else if(/^## /.test(line))out.push('<h3>'+esc(line.slice(3))+'</h3>');else if(/^# /.test(line))out.push('<h2>'+esc(line.slice(2))+'</h2>');else if(line.trim())out.push('<p>'+esc(line)+'</p>');else out.push('<br>')}flush();if(code)out.push('</code></pre>');return out.join('')};const statusLabel=r=>r.status==='PREPARING_PLAN'?'Preparando implementação local…':r.status==='APPLYING'?'Aplicando implementação local…':r.status==='APPLIED'?'Implementação local aplicada.':r.status==='PARTIAL'?'Aplicação parcial.':r.status==='SKIPPED'?'Aplicação ignorada.':r.status==='BLOCKED'?'Aplicação bloqueada.':r.status==='TESTING'?'Executando testes autorizados…':r.status==='TEST_RESULT'?'Resultado dos testes':r.status==='FORWARDING'?'Iniciando encaminhamento…':r.status==='FORWARD_RESULT'?'Encaminhamento iniciado; execução pelo Copilot não verificada.':r.status==='CANCELLED'?'Operação cancelada.':r.status==='FAILED'?'Falha na operação.':r.status==='ACCEPTED'?'Solução aceita localmente.':r.status;const planLabel=p=>p?.eligibility==='READY_TO_APPLY'?'READY_TO_APPLY':p?.eligibility==='NEEDS_ADAPTATION'?'NEEDS_ADAPTATION':p?.eligibility==='NOT_APPLICABLE'?'NOT_APPLICABLE':'';const planText=p=>{if(!p)return '';const files=p.files?.map(f=>f.relativePath).join('\\n')||'Nenhum arquivo proposto.';return '<h4>Prévia local — '+planLabel(p)+'</h4><p>Nenhum arquivo foi modificado. Copilot: '+p.copilotCalls+' chamada; comandos: '+p.commandsExecuted+' executados.</p><p>Arquivos:</p><pre>'+esc(files)+'</pre><pre>'+esc(p.preview)+'</pre>'+(p.reasonCodes?.length?'<p>Motivos: '+esc(p.reasonCodes.join(', '))+'</p>':'')};const testText=t=>'<h4>Testes Maven</h4><p><strong>'+esc(t.status==='PASSED'?'BUILD SUCCESS':t.status==='FAILED'?'BUILD FAILURE':'TESTES BLOQUEADOS')+'</strong> — '+esc(t.command)+(t.exitCode===undefined?'':' — código '+t.exitCode)+'</p><p>Testes: '+esc(t.totalTests===undefined?'não identificado':t.totalTests)+' total, '+esc(t.passedTests===undefined?'não identificado':t.passedTests)+' aprovados, '+esc(t.failedTests===undefined?'não identificado':t.failedTests)+' falhas, '+esc(t.errorTests===undefined?'não identificado':t.errorTests)+' erros, '+esc(t.skippedTests===undefined?'não identificado':t.skippedTests)+' ignorados.</p><pre>'+esc(t.output||'')+'</pre>';const resultText=r=>{let text='';if(r.application)text+='<h4>Resultado da aplicação</h4><p>'+esc(r.application.files.some(f=>f.status==='CREATED')?'':'Nenhum arquivo foi criado.')+'</p><pre>'+esc(r.application.files.map(f=>f.status+' '+f.relativePath+(f.reason?' — '+f.reason:'')).join('\\n'))+'</pre>';const reports=r.testHistory?.length?r.testHistory:(r.tests?[r.tests]:[]);for(const report of reports)text+=testText(report);return text};const render=(r,specs=[])=>{let a=document.getElementById(r.id);if(!a){a=document.createElement('article');a.id=r.id;h.append(a)}const wasNearBottom=nearBottom;const kind=r.result?.matchType||'';const label=kind==='FULL'?'Solução compatível encontrada':kind;const solution=r.result?.reusableSolution?md(r.result.reusableSolution):r.error?esc(r.error):r.status==='PENDING'?'Consultando memória local…':esc(r.resultMessage||'');a.innerHTML='<div class="meta">'+esc(statusLabel(r))+' • '+esc(label)+'</div><div class="user"><strong>Você</strong><br>'+esc(r.prompt)+'</div><div class="solution">'+solution+(r.plan?planText(r.plan):'')+resultText(r)+'</div>';const fingerprint=r.plan?.snapshot?.planSha256;if(fingerprint&&specs.some(spec=>spec.action==='APPLY_LOCAL'))api.postMessage({type:'previewRendered',id:r.id,fingerprint});const actions=document.createElement('div');actions.className='actions';for(const spec of specs){const b=document.createElement('button');b.textContent=spec.label;b.title=spec.tooltip;b.setAttribute('aria-label',spec.tooltip);b.onclick=()=>{b.disabled=true;api.postMessage({type:spec.action==='ACCEPT'?'accept':spec.action==='PREPARE_LOCAL'?'prepareLocal':spec.action==='APPLY_LOCAL'?'applyLocal':spec.action==='RUN_TESTS'?'runTests':'forward',id:r.id,fingerprint})};actions.append(b)}if(actions.childElementCount)a.append(actions);requestAnimationFrame(()=>{if(wasNearBottom){h.scrollTop=h.scrollHeight}else if(h.scrollHeight-h.scrollTop-h.clientHeight>48)n.style.display='block'})};f.onsubmit=e=>{e.preventDefault();if(p.value.trim()){api.postMessage({type:'submit',prompt:p.value});p.value=''}};window.onmessage=e=>{const m=e.data;if(m.type==='active-request')hideActions();if(m.type==='history')m.requests.forEach(x=>render(x.request,x.actions));if(m.type==='request')render(m.request,m.actions);if(m.type==='error'){const a=document.createElement('article');a.textContent=m.message;h.append(a)}};const previousMessageHandler=window.onmessage;window.onmessage=e=>{previousMessageHandler(e);if(e.data?.type==='stored-memory'){const x=e.data.memory,a=document.createElement('article');a.className='stored-memory';a.innerHTML='<div class="meta">Memória armazenada</div><div><strong>ID:</strong> '+esc(x.id)+'<br><strong>Origem:</strong> '+esc(x.provenance)+'<br><strong>Escopo:</strong> '+esc(x.scope)+'<br><strong>Contexto técnico:</strong> '+esc(x.contextKey)+'</div><h4>Solicitação original</h4><div class="user">'+esc(x.originalRequest)+'</div><h4>Resposta armazenada</h4><div class="solution">'+md(x.response)+'</div>';const wasNearBottom=nearBottom;h.append(a);requestAnimationFrame(()=>{if(wasNearBottom)h.scrollTop=h.scrollHeight;else if(h.scrollHeight-h.scrollTop-h.clientHeight>48)n.style.display='block'})}};api.postMessage({type:'ready'});` }
