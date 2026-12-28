import * as crypto from "crypto";
import * as http from "http";
import * as vscode from "vscode";

type WorkspaceRecord = { id: string; root_hash: string; name: string };
type SessionRecord = { id: string; external_session_id?: string | null };

const TOKEN_KEY = "copilotRemoteControl.accessToken";
const WORKSPACE_MAP_KEY = "copilotRemoteControl.workspaceMap";
const SESSION_MAP_KEY = "copilotRemoteControl.sessionMap";
const BRIDGE_PORT = 39789;

function bridgeLog(context: vscode.ExtensionContext, stage: string, correlationId?: string, fields: Record<string, unknown> = {}): void {
  const record = { timestamp: new Date().toISOString(), stage, correlation_id: correlationId, ...fields };
  const output = context.globalState.get<string>("copilotRemoteControl.outputChannelName");
  if (!output) console.log(JSON.stringify(record));
  else console.log(JSON.stringify(record));
}

function normalizeHookArguments(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    } catch { /* Keep the string below. */ }
  }
  return { value };
}

function sessionForCwd(context: vscode.ExtensionContext, cwd: string): string | undefined {
  const sessions = sessionMap(context);
  const folders = vscode.workspace.workspaceFolders || [];
  const matches = folders
    .map(folder => ({ folder, hash: rootHash(folder.uri.fsPath) }))
    .filter(item => cwd.toLowerCase().startsWith(item.folder.uri.fsPath.toLowerCase()))
    .sort((a, b) => b.folder.uri.fsPath.length - a.folder.uri.fsPath.length);
  return matches.length ? sessions[matches[0].hash] : undefined;
}

async function startHookBridge(context: vscode.ExtensionContext): Promise<http.Server> {
  const server = http.createServer(async (request, response) => {
    if (request.method !== "POST" || request.url !== "/pre-tool-use") {
      response.writeHead(404, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ error: "Not found" }));
      return;
    }
    let body = "";
    request.setEncoding("utf8");
    request.on("data", chunk => body += chunk);
    request.on("end", async () => {
      try {
        const payload = JSON.parse(body);
        const correlationId = String(payload.correlation_id || crypto.randomUUID());
        bridgeLog(context, "bridge.request_received", correlationId, { route: "/pre-tool-use" });
        const token = await context.secrets.get(TOKEN_KEY);
        const cwd = String(payload.cwd || vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || "");
        bridgeLog(context, "bridge.prerequisites", correlationId, {
          has_token: Boolean(token),
          has_cwd: Boolean(cwd),
          open_workspaces: (vscode.workspace.workspaceFolders || []).length,
        });
        let sessionId = sessionForCwd(context, cwd);
        if (token && !sessionId) {
          try {
            await syncWorkspaces(context, token);
            sessionId = sessionForCwd(context, cwd);
            bridgeLog(context, "bridge.session_synchronized", correlationId);
          } catch (error) {
            bridgeLog(context, "bridge.session_sync_failed", correlationId, { error_type: error instanceof Error ? error.name : "unknown" });
          }
        }
        if (!token || !sessionId) throw new Error("Remote Control setup or workspace session is missing");
        const toolName = String(payload.tool_name || payload.toolName || "unknown");
        const toolArguments = normalizeHookArguments(payload.tool_input ?? payload.toolArgs ?? payload);
        bridgeLog(context, "bridge.tool_parsed", correlationId, { tool_name: toolName, has_session: Boolean(sessionId) });
        bridgeLog(context, "bridge.backend_request_initiated", correlationId);
        const backendResponse = await fetch(`${apiUrl()}/api/v1/hooks/pre-tool-use`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ session_id: sessionId, tool_name: toolName, arguments: toolArguments, timeout_seconds: 30, correlation_id: correlationId }),
          signal: AbortSignal.timeout(35000),
        });
        const result = await backendResponse.json() as { permissionDecision?: string; permissionDecisionReason?: string };
        bridgeLog(context, "bridge.backend_response_received", correlationId, { status: backendResponse.status });
        response.writeHead(backendResponse.ok ? 200 : 502, { "Content-Type": "application/json" });
        response.end(JSON.stringify(backendResponse.ok ? result : {
          permissionDecision: "deny",
          permissionDecisionReason: "Remote approval service unavailable",
        }));
      } catch (error) {
        let correlationId: string | undefined;
        try {
          const payload = JSON.parse(body);
          correlationId = typeof payload.correlation_id === "string" ? payload.correlation_id : undefined;
        } catch { /* Invalid payload is logged below. */ }
        bridgeLog(context, "bridge.failed", correlationId, {
          error_type: error instanceof Error ? error.name : "unknown",
          error_message: error instanceof Error ? error.message : "unknown",
        });
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify({
          permissionDecision: "deny",
          permissionDecisionReason: error instanceof Error ? error.message : "Remote approval bridge failed",
        }));
      }
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(BRIDGE_PORT, "127.0.0.1", resolve);
  });
  return server;
}

async function installCopilotHook(context: vscode.ExtensionContext): Promise<void> {
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) {
    vscode.window.showWarningMessage("Open the repository workspace before installing the Copilot approval hook.");
    return;
  }
  const hookDirectory = vscode.Uri.joinPath(folder.uri, ".github", "hooks");
  const scriptDirectory = vscode.Uri.joinPath(folder.uri, "scripts");
  await vscode.workspace.fs.createDirectory(hookDirectory);
  await vscode.workspace.fs.createDirectory(scriptDirectory);
  const bundledHook = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(context.extensionUri, "hooks", "remote-control.json"));
  const bundledScript = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(context.extensionUri, "hooks", "remote-control-hook.ps1"));
  await vscode.workspace.fs.writeFile(
    vscode.Uri.joinPath(hookDirectory, "remote-control.json"),
    bundledHook,
  );
  await vscode.workspace.fs.writeFile(
    vscode.Uri.joinPath(scriptDirectory, "remote-control-hook.ps1"),
    bundledScript,
  );
  vscode.window.showInformationMessage("Copilot Remote Control hook installed. Reload/reopen the workspace if Copilot does not load it immediately.");
}

function apiUrl(): string {
  return (vscode.workspace.getConfiguration("copilotRemoteControl").get<string>("apiUrl") || "http://localhost:8000").replace(/\/$/, "");
}

function rootHash(root: string): string {
  return crypto.createHash("sha256").update(root).digest("hex");
}

function workspaceMap(context: vscode.ExtensionContext): Record<string, string> {
  return context.globalState.get<Record<string, string>>(WORKSPACE_MAP_KEY) || {};
}

function sessionMap(context: vscode.ExtensionContext): Record<string, string> {
  return context.globalState.get<Record<string, string>>(SESSION_MAP_KEY) || {};
}

async function authenticate(context: vscode.ExtensionContext, forcePrompt = false): Promise<string | undefined> {
  const existing = await context.secrets.get(TOKEN_KEY);
  if (existing && !forcePrompt) return existing;

  const mode = await vscode.window.showQuickPick(["register", "login"], { placeHolder: "Choose account action" });
  const email = mode ? await vscode.window.showInputBox({ prompt: "Account email", ignoreFocusOut: true }) : undefined;
  const password = mode ? await vscode.window.showInputBox({ prompt: "Password", password: true, ignoreFocusOut: true }) : undefined;
  if (!mode || !email || !password) return;

  const response = await fetch(`${apiUrl()}/api/v1/auth/${mode}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
  });
  if (!response.ok) {
    vscode.window.showErrorMessage(`Authentication failed: ${await response.text()}`);
    return;
  }
  const auth = await response.json() as { access_token: string };
  await context.secrets.store(TOKEN_KEY, auth.access_token);
  return auth.access_token;
}

async function authenticatedRequest(token: string, path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${apiUrl()}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...init.headers },
  });
}

async function syncWorkspaces(context: vscode.ExtensionContext, token: string): Promise<void> {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders?.length) return;

  const workspaceResponse = await authenticatedRequest(token, "/api/v1/workspaces");
  if (!workspaceResponse.ok) throw new Error(`Unable to load workspaces: ${await workspaceResponse.text()}`);
  const serverWorkspaces = await workspaceResponse.json() as WorkspaceRecord[];
  const workspaces = { ...workspaceMap(context) };
  const sessions = { ...sessionMap(context) };

  for (const folder of folders) {
    const hash = rootHash(folder.uri.fsPath);
    let workspace = serverWorkspaces.find(item => item.root_hash === hash);
    let workspaceId = workspace?.id || workspaces[hash];
    if (!workspace) {
      const created = await authenticatedRequest(token, "/api/v1/workspaces", {
        method: "POST",
        body: JSON.stringify({ name: folder.name, root_hash: hash }),
      });
      if (!created.ok) throw new Error(`Workspace setup failed: ${await created.text()}`);
      workspaceId = (await created.json() as { id: string }).id;
      workspaces[hash] = workspaceId;
      workspace = { id: workspaceId, root_hash: hash, name: folder.name };
    } else {
      workspaces[hash] = workspace.id;
      workspaceId = workspace.id;
    }

    const externalSessionId = `vscode:${hash}`;
    if (!sessions[hash]) {
      const sessionResponse = await authenticatedRequest(token, "/api/v1/sessions");
      if (sessionResponse.ok) {
        const serverSessions = await sessionResponse.json() as SessionRecord[];
        const existing = serverSessions.find(item => item.external_session_id === externalSessionId);
        if (existing) sessions[hash] = existing.id;
      }
    }
    if (!sessions[hash]) {
      const created = await authenticatedRequest(token, "/api/v1/sessions", {
        method: "POST",
        body: JSON.stringify({ workspace_id: workspaceId, external_session_id: externalSessionId }),
      });
      if (!created.ok) throw new Error(`Session setup failed: ${await created.text()}`);
      sessions[hash] = (await created.json() as { id: string }).id;
    }
  }

  await context.globalState.update(WORKSPACE_MAP_KEY, workspaces);
  await context.globalState.update(SESSION_MAP_KEY, sessions);
  await context.globalState.update("copilotRemoteControl.workspaceId", workspaces[rootHash(folders[0].uri.fsPath)]);
  await context.globalState.update("copilotRemoteControl.sessionId", sessions[rootHash(folders[0].uri.fsPath)]);
}

async function ensureConfigured(context: vscode.ExtensionContext, prompt: boolean): Promise<string | undefined> {
  const token = prompt ? await authenticate(context, false) : await context.secrets.get(TOKEN_KEY);
  if (!token) return;
  try {
    await syncWorkspaces(context, token);
  } catch (error) {
    vscode.window.showErrorMessage(error instanceof Error ? error.message : "Remote Control setup failed");
    return;
  }
  return token;
}

export function activate(context: vscode.ExtensionContext) {
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  status.text = "$(radio-tower) Remote Control";
  status.command = "copilotRemoteControl.showStatus";
  status.show();

  void ensureConfigured(context, false);
  void startHookBridge(context)
    .then(server => context.subscriptions.push({ dispose: () => server.close() }))
    .catch(error => {
      if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE") {
        console.error("Unable to start Copilot Remote Control hook bridge", error);
      }
    });

  context.subscriptions.push(status);
  context.subscriptions.push(
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      void (async () => {
        const token = await context.secrets.get(TOKEN_KEY);
        if (token) await syncWorkspaces(context, token);
      })();
    }),
    vscode.commands.registerCommand("copilotRemoteControl.setup", async () => {
      const token = await context.secrets.get(TOKEN_KEY);
      if (token) {
        await syncWorkspaces(context, token);
        vscode.window.showInformationMessage("Copilot Remote Control is already configured; workspaces and sessions are synchronized.");
        return;
      }
      await ensureConfigured(context, true);
    }),
    vscode.commands.registerCommand("copilotRemoteControl.configureBackend", async () => {
      const token = await context.secrets.get(TOKEN_KEY);
      if (token) {
        vscode.window.showInformationMessage("Backend authentication is already configured.");
        return;
      }
      await authenticate(context, false);
    }),
    vscode.commands.registerCommand("copilotRemoteControl.registerWorkspace", async () => {
      const token = await context.secrets.get(TOKEN_KEY);
      if (!token) {
        vscode.window.showWarningMessage("Run Copilot Remote Control: One-Time Setup first.");
        return;
      }
      await syncWorkspaces(context, token);
      vscode.window.showInformationMessage("Current workspaces and sessions synchronized.");
    }),
    vscode.commands.registerCommand("copilotRemoteControl.installHook", async () => {
      await installCopilotHook(context);
    }),
    vscode.commands.registerCommand("copilotRemoteControl.testFastApiApproval", async () => {
      const token = await context.secrets.get(TOKEN_KEY);
      const folders = vscode.workspace.workspaceFolders;
      const sessionId = folders?.length
        ? sessionMap(context)[rootHash(folders[0].uri.fsPath)]
        : context.globalState.get<string>("copilotRemoteControl.sessionId");
      if (!token || !sessionId) {
        vscode.window.showWarningMessage("Run one-time setup and open a workspace first.");
        return;
      }
      const command = await vscode.window.showInputBox({ prompt: "Tool command to evaluate", value: "npm test" });
      if (command === undefined) return;
      const response = await authenticatedRequest(token, "/api/v1/hooks/pre-tool-use", {
        method: "POST",
        body: JSON.stringify({ session_id: sessionId, tool_name: "bash", arguments: { command }, timeout_seconds: 30 }),
      });
      vscode.window.showInformationMessage(`FastAPI approval response (${response.status}): ${await response.text()}`);
    }),
    vscode.commands.registerCommand("copilotRemoteControl.showStatus", () => {
      const count = vscode.workspace.workspaceFolders?.length || 0;
      const token = context.secrets.get(TOKEN_KEY);
      void token.then(value => {
        const sessions = sessionMap(context);
        const folder = vscode.workspace.workspaceFolders?.[0];
        const sessionId = folder ? sessions[rootHash(folder.uri.fsPath)] : undefined;
        vscode.window.showInformationMessage(
          `Copilot Remote Control active; ${count} open workspace${count === 1 ? "" : "s"}; authentication ${value ? "configured" : "missing"}; session ${sessionId || "missing"}.`,
        );
      });
    }),
  );
}

export function deactivate() {}
