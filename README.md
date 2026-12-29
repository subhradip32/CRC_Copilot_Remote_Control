# Copilot Remote Control

A local-first MVP monorepo for monitoring and coordinating supported GitHub Copilot Agent activity.

## Components

- `backend/`: FastAPI API and SQLite development database (Docker deployment)
- `vs-extention/`: VS Code extension bootstrap
- `mobile/`: React Native/Expo mobile approval client
- `infra/`: Docker Compose deployment
- `docs/`: SRS and implementation specifications
- `shared/`: cross-component event schema

## Backend quick start

From the repository root:

```powershell
.\.venv\Scripts\Activate.ps1
python -m pip install -r backend\requirements.txt
uvicorn backend.app:app --reload
```

API docs: `http://localhost:8000/docs`.

## FastAPI hook approval

The hook bridge calls FastAPI's `/api/v1/hooks/pre-tool-use` endpoint to create an approval and receives an approval ID. The bridge polls the authenticated approval-status REST endpoint for the decision. The mobile app uses authenticated REST polling to display approvals and submit decisions. There is no WebSocket dependency in the approval flow and no Node gateway in the runtime.

## Mobile

```powershell
cd mobile
npm install
npx expo start
```

Set `EXPO_PUBLIC_API_URL` when the API is not at `http://localhost:8000`.

## VS Code extension

```powershell
cd vs-extention
npm install
npm run compile
```

Open the folder in VS Code and press F5 with an Extension Development Host launch configuration. The installed Copilot Agent Hooks contract must be validated before enforcement integration is enabled.

## Docker Compose

```powershell
cd infra
docker compose up --build
```

## Tests

```powershell
.\.venv\Scripts\python.exe -m pytest backend\tests -q
```

## Security boundary

This project must not expose an unrestricted remote shell. Cloud/mobile clients may submit decisions and instructions only. Hook timeout, unavailable cloud behavior, and malformed decisions must fail closed or fall back to native confirmation as documented by the installed runtime.
