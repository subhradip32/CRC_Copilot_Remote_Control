import * as vscode from "vscode";

export function activate(context: vscode.ExtensionContext) {
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  status.text = "$(radio-tower) Remote Control";
  status.command = "copilotRemoteControl.showStatus";
  status.show();

  context.subscriptions.push(status);
  context.subscriptions.push(
    vscode.commands.registerCommand("copilotRemoteControl.registerWorkspace", async () => {
      if (!vscode.workspace.workspaceFolders?.length) {
        vscode.window.showWarningMessage("Open a workspace before registering.");
        return;
      }
      const name = await vscode.window.showInputBox({prompt:"Workspace display name", value:vscode.workspace.workspaceFolders[0].name});
      if (!name) return;
      const token = await context.secrets.get("copilotRemoteControl.accessToken");
      if (!token) {
        vscode.window.showWarningMessage("Configure backend authentication first.");
        return;
      }
      const apiUrl = vscode.workspace.getConfiguration("copilotRemoteControl").get<string>("apiUrl") || "http://localhost:8000";
      const root = vscode.workspace.workspaceFolders[0].uri.fsPath;
      const rootHash = require("crypto").createHash("sha256").update(root).digest("hex");
      const workspaceResponse = await fetch(`${apiUrl.replace(/\/$/, "")}/api/v1/workspaces`, {
        method:"POST",
        headers:{Authorization:`Bearer ${token}`, "Content-Type":"application/json"},
        body:JSON.stringify({name, root_hash:rootHash})
      });
      if (!workspaceResponse.ok) {
        vscode.window.showErrorMessage(`Workspace registration failed: ${await workspaceResponse.text()}`);
        return;
      }
      const workspace = await workspaceResponse.json() as {id:string};
      await context.globalState.update("copilotRemoteControl.workspaceId", workspace.id);
      const sessionResponse = await fetch(`${apiUrl.replace(/\/$/, "")}/api/v1/sessions`, {
        method:"POST",
        headers:{Authorization:`Bearer ${token}`, "Content-Type":"application/json"},
        body:JSON.stringify({workspace_id:workspace.id, external_session_id:"vscode-extension-test"})
      });
      if (!sessionResponse.ok) {
        vscode.window.showErrorMessage(`Session creation failed: ${await sessionResponse.text()}`);
        return;
      }
      const session = await sessionResponse.json() as {id:string};
      await context.globalState.update("copilotRemoteControl.sessionId", session.id);
      vscode.window.showInformationMessage(`Registered workspace "${name}" and test session.`);
    }),
    vscode.commands.registerCommand("copilotRemoteControl.configureBackend", async () => {
      const mode = await vscode.window.showQuickPick(["register", "login"], {placeHolder:"Choose authentication mode"});
      if (!mode) return;
      const email = await vscode.window.showInputBox({prompt:"Account email", ignoreFocusOut:true});
      const password = await vscode.window.showInputBox({prompt:"Password", password:true, ignoreFocusOut:true});
      if (!email || !password) return;
      const apiUrl = vscode.workspace.getConfiguration("copilotRemoteControl").get<string>("apiUrl") || "http://localhost:8000";
      const response = await fetch(`${apiUrl.replace(/\/$/, "")}/api/v1/auth/${mode}`, {
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({email,password})
      });
      if (!response.ok) {
        vscode.window.showErrorMessage(`Authentication failed: ${await response.text()}`);
        return;
      }
      const auth = await response.json() as {access_token:string};
      await context.secrets.store("copilotRemoteControl.accessToken", auth.access_token);
      vscode.window.showInformationMessage("Backend authentication configured.");
    }),
    vscode.commands.registerCommand("copilotRemoteControl.setup", async () => {
      const existingToken = await context.secrets.get("copilotRemoteControl.accessToken");
      const existingSession = context.globalState.get<string>("copilotRemoteControl.sessionId");
      if (existingToken && existingSession) {
        vscode.window.showInformationMessage("Copilot Remote Control is already configured.");
        return;
      }
      if (!vscode.workspace.workspaceFolders?.length) {
        vscode.window.showWarningMessage("Open a workspace before running one-time setup.");
        return;
      }

      let token = existingToken;
      if (!token) {
        const mode = await vscode.window.showQuickPick(["register", "login"], {placeHolder:"Choose account action"});
        const email = mode ? await vscode.window.showInputBox({prompt:"Account email", ignoreFocusOut:true}) : undefined;
        const password = mode ? await vscode.window.showInputBox({prompt:"Password", password:true, ignoreFocusOut:true}) : undefined;
        if (!mode || !email || !password) return;
        const apiUrl = vscode.workspace.getConfiguration("copilotRemoteControl").get<string>("apiUrl") || "http://localhost:8000";
        const authResponse = await fetch(`${apiUrl.replace(/\/$/, "")}/api/v1/auth/${mode}`, {
          method:"POST",
          headers:{"Content-Type":"application/json"},
          body:JSON.stringify({email,password})
        });
        if (!authResponse.ok) {
          vscode.window.showErrorMessage(`Authentication failed: ${await authResponse.text()}`);
          return;
        }
        token = (await authResponse.json() as {access_token:string}).access_token;
        await context.secrets.store("copilotRemoteControl.accessToken", token);
      }

      const apiUrl = vscode.workspace.getConfiguration("copilotRemoteControl").get<string>("apiUrl") || "http://localhost:8000";
      const root = vscode.workspace.workspaceFolders[0].uri.fsPath;
      const rootHash = require("crypto").createHash("sha256").update(root).digest("hex");
      let workspaceId = context.globalState.get<string>("copilotRemoteControl.workspaceId");
      if (!workspaceId) {
        const workspaceResponse = await fetch(`${apiUrl.replace(/\/$/, "")}/api/v1/workspaces`, {
          method:"POST",
          headers:{Authorization:`Bearer ${token}`, "Content-Type":"application/json"},
          body:JSON.stringify({name:vscode.workspace.workspaceFolders[0].name, root_hash:rootHash})
        });
        if (!workspaceResponse.ok) {
          vscode.window.showErrorMessage(`Workspace setup failed: ${await workspaceResponse.text()}`);
          return;
        }
        workspaceId = (await workspaceResponse.json() as {id:string}).id;
        await context.globalState.update("copilotRemoteControl.workspaceId", workspaceId);
      }

      let sessionId = context.globalState.get<string>("copilotRemoteControl.sessionId");
      if (!sessionId) {
        const sessionResponse = await fetch(`${apiUrl.replace(/\/$/, "")}/api/v1/sessions`, {
          method:"POST",
          headers:{Authorization:`Bearer ${token}`, "Content-Type":"application/json"},
          body:JSON.stringify({workspace_id:workspaceId, external_session_id:"vscode-current-workspace-session"})
        });
        if (!sessionResponse.ok) {
          vscode.window.showErrorMessage(`Session setup failed: ${await sessionResponse.text()}`);
          return;
        }
        sessionId = (await sessionResponse.json() as {id:string}).id;
        await context.globalState.update("copilotRemoteControl.sessionId", sessionId);
      }
      vscode.window.showInformationMessage("Copilot Remote Control setup complete.");
    }),
    vscode.commands.registerCommand("copilotRemoteControl.testFastApiApproval", async () => {
      const token = await context.secrets.get("copilotRemoteControl.accessToken");
      const sessionId = context.globalState.get<string>("copilotRemoteControl.sessionId");
      if (!token || !sessionId) {
        vscode.window.showWarningMessage("Configure backend authentication and register the workspace/session first.");
        return;
      }
      const command = await vscode.window.showInputBox({prompt:"Tool command to evaluate", value:"npm test"});
      if (command === undefined) return;
      const apiUrl = vscode.workspace.getConfiguration("copilotRemoteControl").get<string>("apiUrl") || "http://localhost:8000";
      const response = await fetch(`${apiUrl.replace(/\/$/, "")}/api/v1/hooks/pre-tool-use`, {
        method:"POST",
        headers:{Authorization:`Bearer ${token}`, "Content-Type":"application/json"},
        body:JSON.stringify({
          session_id:sessionId,
          tool_name:"bash",
          arguments:{command},
          timeout_seconds:30
        })
      });
      const result = await response.text();
      vscode.window.showInformationMessage(`FastAPI approval response (${response.status}): ${result}`);
    }),
    vscode.commands.registerCommand("copilotRemoteControl.showStatus", () => {
      vscode.window.showInformationMessage("Copilot Remote Control is active. Hook contract support must be verified for the installed Copilot release.");
    })
  );
}

export function deactivate() {}
