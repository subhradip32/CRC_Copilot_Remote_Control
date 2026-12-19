# Copilot Remote Control - Startup and Test Guide

This guide starts the MVP implementation. It covers the FastAPI backend, Expo mobile app, and VS Code extension. FastAPI is also the pre-tool-use approval service; no Node gateway is used.

## MVP boundaries

- The implemented approval flow coordinates decisions through the backend and mobile app.
- FastAPI remains the approval policy boundary for project hook integrations.
- The VS Code extension is an activation/register/test scaffold. It does not claim to intercept Copilot hooks unless the installed Copilot/VS Code release exposes and has been validated against a compatible hook contract.
- The backend development implementation uses SQLite. Docker Compose is also runnable, but PostgreSQL/Redis production integration is not implemented by this MVP.
- Do not use this MVP as an unrestricted remote shell or as a production security boundary.

## Prerequisites

- Windows 10/11
- Python 3.14 or a compatible supported Python 3 release
- Node.js 20 or newer (SDK 58-compatible LTS recommended)
- npm
- VS Code
- Expo Go on Android/iOS, or Android/iOS simulators
- Docker Desktop if using Compose

The mobile project uses Expo SDK 58. If dependencies are missing or stale:

```powershell
cd mobile
npm.cmd install
npx.cmd expo install --fix
npx.cmd expo-doctor
```

## 1. Start the backend

From the repository root:

```powershell
.\.venv\Scripts\Activate.ps1
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
.\.venv\Scripts\python.exe -m uvicorn backend.app:app --reload --host 0.0.0.0 --port 8000
```

If `.venv` has not been created:

```powershell
py -3.14 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r backend\requirements.txt
python -m uvicorn backend.app:app --reload --host 0.0.0.0 --port 8000
```

Verify:

```powershell
Invoke-RestMethod http://127.0.0.1:8000/api/v1/health
```

Open API documentation at `http://127.0.0.1:8000/docs`.

For an emulator or physical device, stop any backend process bound only to `127.0.0.1` and restart it with `--host 0.0.0.0`. Windows Firewall may prompt for Private-network access; allow it. An equivalent one-time firewall rule can be created from an elevated PowerShell:

```powershell
New-NetFirewallRule -DisplayName "Copilot Remote Control Backend" -Direction Inbound -Protocol TCP -LocalPort 8000 -Action Allow -Profile Private
```

## 2. Start the Expo mobile app

In a third terminal:

```powershell
cd mobile
npm.cmd install
npx.cmd expo install --fix
npm.cmd start
```

Scan the QR code in Expo Go or select a simulator.

Create or edit `mobile/.env` for the environment you are testing. Expo reads `EXPO_PUBLIC_*` values from `.env`:

- Expo web or iOS simulator: `http://127.0.0.1:8000`
- Android emulator: `http://10.0.2.2:8000`
- Physical Android/iOS device: `http://<development-PC-LAN-IP>:8000`

Physical-device `mobile/.env` example:

```dotenv
EXPO_PUBLIC_API_URL=http://192.168.1.4:8000
```

Then:

```powershell
npm.cmd start -- --clear
```

For a physical device, set `EXPO_PUBLIC_API_URL` in `mobile/.env` to your PC's LAN address (for example `http://192.168.1.4:8000`) and restart Expo. The backend must listen on `0.0.0.0`, and Windows Firewall must allow inbound TCP 8000 on the active private network. For an Android emulator, use `http://10.0.2.2:8000` instead.

The mobile app can register/login and view/approve/reject pending approvals.

## 3. Run the VS Code extension

1. Open the repository root in VS Code.
2. Open [vs-extention/.vscode/launch.json](vs-extention/.vscode/launch.json).
3. Press **F5** and choose `Run Copilot Remote Control`.
4. In the Extension Development Host, open a project/workspace folder.
5. Press **Ctrl+Shift+P** and run:
   - `Copilot Remote Control: Configure Backend Authentication`
   - `Copilot Remote Control: Register Workspace`
   - `Copilot Remote Control: Test FastAPI Approval`

The first command creates or logs in to the backend account and stores the access token in VS Code SecretStorage.

The `Register Workspace` command registers a workspace and creates a test session.

The `Test FastAPI Approval` command sends `npm test` directly to FastAPI `/api/v1/hooks/pre-tool-use`. FastAPI creates the approval, broadcasts it to mobile, waits for a bounded decision, and returns allow/deny.

## 4. End-to-end approval test

1. Start backend.
2. Start Expo and register/login in the mobile app.
3. Start the extension host and configure backend authentication.
4. In the extension host, run `Register Workspace`.
5. Run `Test FastAPI Approval`.
6. FastAPI will create a pending approval in the backend.
7. Open the Expo app and press Refresh.
8. Approve or reject the request in the app.
9. FastAPI should return the matching decision before timeout.

If the FastAPI approval timeout occurs:

- Confirm backend is running.
- Confirm the extension API URL is `http://127.0.0.1:8000`.
- Confirm the FastAPI URL is `http://127.0.0.1:8000`.
- Confirm the mobile app and extension logged into the same account.
- Confirm the mobile app can reach the backend.
- FastAPI should fail closed on timeout or backend failure.

## 5. Automated tests

Backend:

```powershell
.\.venv\Scripts\python.exe -m pytest backend\tests -q
```

VS Code extension:

```powershell
cd vs-extention
npm.cmd run compile
```

Expo:

```powershell
cd mobile
npx.cmd expo-doctor
npm.cmd run web -- --port 8082
```

Open `http://localhost:8082` for web testing. Web mode automatically uses `http://127.0.0.1:8000` when the `.env` value is the Android emulator address `http://10.0.2.2:8000`.

The mobile app reports API connection failures on-screen and in alerts. Android development HTTP traffic is enabled through `expo-build-properties`; production builds should use HTTPS.

The Expo app receives approvals over `/ws/v1/mobile`; it does not poll approval endpoints. It performs one initial authenticated REST load, then receives `approval.created` and `approval.updated` WebSocket messages. Keep the backend reachable and the WebSocket path available through the deployment proxy.

For VS-Code setup, run `Copilot Remote Control: One-Time Setup` once. It persists authentication/workspace/session state and does not prompt again while those values exist. The project cannot discover an internal Copilot Chat/Agent session identifier from public VS Code extension APIs unless the installed runtime exposes a supported session API or hook. The one-time setup associates a persistent workspace session identifier; native Copilot Chat terminal prompts are separate and do not automatically enter FastAPI hook approvals.

Expired approvals are marked expired by the backend and are excluded from the pending approval list by expiry time. The VS Code terminal permission shown for native Copilot tool use is separate from project approvals created by `Test FastAPI Approval`; native Copilot permission cannot be controlled by this app unless the installed runtime exposes and is integrated with a supported hook contract.

## 6. Docker Compose (MVP)

From `infra`:

```powershell
docker compose up --build
```

This starts the backend and Redis containers (the Redis service is not yet wired into application persistence). The backend currently uses SQLite at `/data/copilot.db`; PostgreSQL/Redis application integration remains incomplete.

## 7. Current limitations

- No verified installed Copilot Agent Hooks contract integration is included.
- No arbitrary remote command execution.
- No production PostgreSQL migrations or Redis application integration.
- No WebSocket live push implementation.
- Push notifications, FCM/APNs, and best-effort Expo notifications are not configured.
- Mobile and extension should use HTTPS/authenticated deployment configuration for anything beyond local testing.
