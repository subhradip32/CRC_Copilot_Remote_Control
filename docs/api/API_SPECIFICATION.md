# API Specification — Copilot Remote Control

Base URL: `/api/v1`

## Authentication
Use short-lived access tokens, rotating refresh tokens, and separate device credentials for the extension. Enforce owner scoping on every resource.

## REST endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/auth/register` | Register |
| POST | `/auth/login` | Login |
| POST | `/auth/refresh` | Refresh |
| POST | `/auth/logout` | Logout |
| POST | `/auth/device/register` | Register device |
| GET | `/devices` | List devices |
| GET | `/devices/{id}` | Device details |
| POST | `/devices/heartbeat` | Heartbeat |
| DELETE | `/devices/{id}` | Revoke device |
| GET | `/workspaces` | List workspaces |
| GET | `/workspaces/{id}/sessions` | Workspace sessions |
| POST | `/sessions` | Register session |
| GET | `/sessions` | List sessions |
| GET | `/sessions/{id}` | Session details |
| POST | `/sessions/{id}/stop` | Request supported stop |
| GET | `/sessions/{id}/events` | Event history |
| GET | `/sessions/{id}/changes` | File changes |
| GET | `/sessions/{id}/summary` | Session summary |
| POST | `/approvals` | Create approval |
| GET | `/approvals` | Pending approvals |
| GET | `/approvals/{id}` | Approval details |
| POST | `/approvals/{id}/decision` | Approve/reject |
| GET | `/sessions/{id}/diffs` | Diff list |
| GET | `/diffs/{id}` | Diff metadata |
| GET | `/diffs/{id}/content` | Diff content |
| POST | `/sessions/{id}/instructions` | Submit instruction |
| GET | `/sessions/{id}/instructions` | List instructions |
| POST | `/instructions/{id}/cancel` | Cancel queued instruction |

## WebSockets
- `/ws/v1/extension`
- `/ws/v1/mobile`

### Extension -> backend
`extension.register`, `device.heartbeat`, `session.register`, `event.publish`, `approval.wait`, `instruction.acknowledge`

### Backend -> extension
`approval.decision`, `instruction.deliver`, `session.stop_requested`, `sync.request`

### Mobile -> backend
`mobile.subscribe`, `approval.decide`, `instruction.submit`, `notification.read`

### Backend -> mobile
`session.updated`, `event.created`, `approval.created`, `approval.updated`, `device.status`, `instruction.updated`, `sync.completed`

## Approval request example
```json
{
  "session_id": "uuid",
  "tool_name": "bash",
  "tool_args": {"command": "npm install axios"},
  "risk_level": "medium",
  "timeout_seconds": 90,
  "arguments_hash": "sha256-hash"
}
```

## Decision example
```json
{
  "decision": "approved",
  "feedback": "Approved for this session",
  "idempotency_key": "unique-request-id"
}
```

The API records and forwards the decision. The local extension must verify approval ID, session, tool name, canonical argument hash, expiry and replay status before allowing the waiting hook to proceed.

**Security rule:** No mobile-facing endpoint may execute arbitrary commands on the developer computer. Mobile sends decisions and instructions only.
