# Software Requirements Specification (SRS)
## Copilot Remote Control
**Version:** 1.0  
**Status:** Baseline specification  
**Date:** 19 December 2026  
**Target platforms:** Android and iOS  
**Deployment model:** Hybrid (local VS Code agent + cloud coordination backend)

---

## Document control

| Field | Value |
|---|---|
| Product | Copilot Remote Control |
| Document | Software Requirements Specification |
| Version | 1.0 |
| Intended audience | Product owner, software engineers, QA, security reviewers, DevOps |
| Primary user | Individual developer |
| Client platforms | Android and iOS |
| Desktop integration | VS Code extension |
| Backend | FastAPI |
| Database | PostgreSQL |
| Event/cache layer | Redis |
| Mobile framework | React Native + Expo |

## 1. Introduction

### 1.1 Purpose
This SRS defines the functional, non-functional, interface, data, security, deployment, testing and delivery requirements for Copilot Remote Control. The product allows a developer to monitor and interact with supported GitHub Copilot Agent sessions running in Visual Studio Code from a mobile device.

### 1.2 Product vision
Provide a secure mobile control centre that makes agent activity visible and allows the developer to inspect code changes, receive notifications, approve or reject supported tool operations, send additional instructions and manage sessions remotely.

### 1.3 Scope
The product consists of:
1. A VS Code extension installed on the developer's computer.
2. A local hook/approval gateway that retains authority over local execution.
3. A cloud backend for authentication, event routing, synchronization, approvals and notifications.
4. A React Native mobile application for Android and iOS.
5. PostgreSQL for persistent data and Redis for transient coordination/queues.

The developer machine initiates outbound secure connections to the cloud. The product must not require an inbound public port on the developer's machine for normal remote access.

### 1.4 Goals
- Observe supported Copilot session lifecycle and tool activity.
- Detect workspace file changes and provide code diffs.
- Notify the developer of important activity and approval requests.
- Permit remote approval/rejection of supported tool requests.
- Permit additional instructions and session-control requests where the Copilot runtime supports them.
- Preserve event history and an auditable record of decisions.
- Recover from network interruptions without silently losing acknowledged events.

### 1.5 Out of scope for initial release
- Replacing VS Code, Git or GitHub Copilot.
- General-purpose remote desktop or screen sharing.
- Unrestricted remote shell access.
- Automatic approval of arbitrary commands.
- Multi-tenant enterprise administration and team collaboration.
- Guaranteed control of operations for which the Copilot runtime exposes no supported interception or cancellation interface.

### 1.6 Definitions
| Term | Definition |
|---|---|
| Agent session | A Copilot Agent interaction/session observed by the extension |
| Tool request | A tool invocation exposed by the agent hook/runtime |
| Approval | A one-time decision bound to a specific tool request |
| Local gateway | Local component that validates and enforces decisions |
| Workspace | A VS Code project folder/repository registered with the system |
| Event envelope | Common, versioned structure for telemetry and state events |
| Diff | Before/after representation of a file change |
| Device | A registered developer computer or mobile device |

## 2. Overall description

### 2.1 Product perspective
Copilot Remote Control is an auxiliary system around VS Code and Copilot. It does not replace Copilot's own permission system. It adds remote observability and a remote decision channel while retaining local enforcement.

### 2.2 User classes
- **Developer / account owner:** registers devices, monitors sessions, inspects changes, approves/rejects requests, sends instructions and configures policies.
- **Local extension:** trusted local software component that observes the workspace and enforces validated decisions.
- **Backend services:** authenticate, route, persist and synchronize events.
- **Mobile client:** presents information and sends authenticated decisions/instructions.

### 2.3 Operating environment
- Desktop: supported VS Code installation on Windows, macOS or Linux, subject to extension and hook compatibility.
- Mobile: Android and iOS.
- Backend: containerized Linux deployment.
- Network: outbound HTTPS/WSS from extension and mobile client.
- Copilot integration: versioned adapter for the currently supported Copilot Agent Hooks contract.

### 2.4 Constraints and dependencies
- Copilot hook availability, event names, payloads, response formats and timeout behavior may vary by release and can be preview features.
- The implementation must verify the actual installed Copilot/VS Code contract before enabling enforcement.
- Not all terminal activity is observable through VS Code APIs. Shell integration and Copilot hooks provide complementary, incomplete sources.
- Filesystem events cannot prove that Copilot caused a change; attribution must be qualified.
- Mobile push delivery is best-effort and cannot be used as the authoritative approval channel.
- Background mobile execution is restricted by operating systems; the app reconnects and synchronizes when opened.

## 3. System architecture

### 3.1 Architectural decision
Use a hybrid architecture:
- Local VS Code extension and local policy gateway are the execution trust boundary.
- Cloud backend coordinates authenticated communication, state, event history and push notifications.
- Mobile clients communicate with the cloud using HTTPS/WSS.
- The extension maintains an outbound WSS connection to the backend.

### 3.2 Logical components

**VS Code extension (TypeScript)**
- Workspace observer
- Git observer
- Copilot hook adapter
- Diff engine
- Session manager
- Approval manager
- Terminal activity observer
- Sync/event outbox
- Local security manager

**Local hook and policy gateway**
- Receives hook invocations over authenticated local IPC.
- Validates tool request and policy.
- Creates a remote approval request when policy requires it.
- Waits for a bounded response.
- Validates decision binding, expiry and replay status.
- Returns the documented allow/deny response to the hook.
- Denies or falls back to safe native confirmation behavior on timeout or service failure; never converts failure into approval.

**Cloud backend (FastAPI modular monolith)**
- Authentication and device registry
- Workspace and session registry
- Event ingestion and dispatcher
- Approval service
- Diff metadata/content service
- Instruction service
- Notification worker
- Audit service
- Synchronization/replay service

**Mobile application (React Native + Expo)**
- Dashboard
- Devices/workspaces
- Session activity
- File changes and diff viewer
- Approval centre
- Remote instructions
- Session control requests
- History and settings

**Infrastructure**
- PostgreSQL
- Redis
- Push delivery through Expo Notifications / FCM / APNs
- Reverse proxy with HTTPS
- Docker Compose for initial deployment

### 3.3 Architecture principles
1. Local execution authority must remain local.
2. Cloud approval messages are decisions to be validated, not commands to execute.
3. No public inbound port is required on the developer machine.
4. Use at-least-once event delivery with idempotency and deduplication.
5. Push notifications are alerts only; authenticated APIs are the source of truth.
6. Avoid uploading entire repositories or secrets.
7. Keep integration adapters versioned and replaceable.

## 4. Functional requirements

Priority definitions: **P0** = required for MVP; **P1** = first full release; **P2** = later enhancement.

### 4.1 Account and device management
- FR-001 (P0): The system shall allow a user to register and authenticate.
- FR-002 (P0): The system shall register a desktop extension instance as a device.
- FR-003 (P0): The system shall register Android and iOS push tokens.
- FR-004 (P0): The user shall be able to view registered devices and online/offline status.
- FR-005 (P1): The user shall be able to revoke a device independently.
- FR-006 (P1): The system shall support multiple registered mobile devices and computers per account.

### 4.2 Workspace and session management
- FR-010 (P0): The extension shall register a workspace using a non-sensitive display name and stable root identifier/hash.
- FR-011 (P0): The extension shall create or update session records when supported agent lifecycle events are received.
- FR-012 (P0): The mobile client shall list workspaces and sessions.
- FR-013 (P0): The mobile client shall display session status, start time, current prompt where permitted, and recent activity.
- FR-014 (P1): The user shall be able to request session stop through supported runtime mechanisms.
- FR-015 (P1): The system shall display whether a stop request is accepted, pending, unsupported or failed.

### 4.3 Agent activity monitoring
- FR-020 (P0): The Copilot integration adapter shall normalize supported lifecycle events.
- FR-021 (P0): The system shall record session start, prompt submission, tool request, tool completion, tool failure and session/turn completion where exposed.
- FR-022 (P0): The mobile client shall display a chronological activity feed.
- FR-023 (P0): The system shall distinguish observed events from inferred or correlated activity.
- FR-024 (P1): The system should display subagent activity when supported by the runtime.
- FR-025 (P1): The user shall be able to filter activity by event type and session.

### 4.4 Workspace and Git monitoring
- FR-030 (P0): The extension shall detect file creation, modification and deletion within configured workspaces.
- FR-031 (P0): The extension shall debounce and group related filesystem events.
- FR-032 (P0): The extension shall calculate content hashes and generate diffs for supported text files.
- FR-033 (P0): The system shall display changed file paths, change type, additions/deletions and diff content on mobile.
- FR-034 (P0): The extension shall collect Git status/diff metadata when a Git repository is available.
- FR-035 (P0): The system shall classify attribution as `copilot_correlated`, `workspace_external` or `unknown`.
- FR-036 (P1): The mobile client should support unified and side-by-side diff views.
- FR-037 (P1): The system should support syntax highlighting for common languages.
- FR-038 (P1): The system shall avoid transmitting unchanged file content and shall fetch diffs on demand where practical.

### 4.5 Approval management
- FR-040 (P0): The local hook gateway shall receive supported pre-tool-use requests.
- FR-041 (P0): The system shall create an approval record for requests requiring remote approval.
- FR-042 (P0): The mobile application shall receive an alert for a pending approval.
- FR-043 (P0): The mobile application shall display tool name, sanitized arguments, risk level, session, expiry and context.
- FR-044 (P0): An authenticated user shall be able to approve or reject a pending request.
- FR-045 (P0): The local gateway shall validate the approval against the original approval ID, session, tool name, canonical arguments hash and expiry.
- FR-046 (P0): Approval decisions shall be one-time and idempotent.
- FR-047 (P0): Expired, replayed, mismatched or unauthenticated decisions shall be rejected.
- FR-048 (P0): Network failure, timeout or unavailable mobile device shall never be interpreted as approval.
- FR-049 (P0): The system shall retain an audit record of request, decision, actor and outcome.
- FR-050 (P1): The user shall be able to configure risk-based approval policies.
- FR-051 (P1): The system shall support a local-only policy mode when cloud connectivity is unavailable.
- FR-052 (P1): Native VS Code permission controls shall remain available as a fallback/safety layer.

### 4.6 Proposed default action policy
The following is a configurable starting policy, not a claim that every action is independently interceptable by Copilot hooks.

| Action class | Default treatment |
|---|---|
| Read workspace file | Allow and record |
| Modify/create source file | Record and notify by preference |
| Delete file | Require approval where tool interception is available |
| Run tests/lint | Allow or notify, configurable |
| Install dependencies | Require approval |
| Arbitrary shell command | Require approval |
| Git commit/push | Require approval |
| Change branch | Require approval |
| Delete branch | Require approval |
| Access secrets/credentials | Deny by default |
| Modify security settings | Require approval |

### 4.7 Remote instructions and controls
- FR-060 (P1): The mobile user shall be able to submit additional instructions to a selected session.
- FR-061 (P1): Instructions shall be delivered only through a supported Copilot interaction mechanism.
- FR-062 (P1): The extension shall acknowledge whether an instruction is queued, delivered, accepted, rejected, cancelled or failed.
- FR-063 (P1): The user shall be able to request a session stop where supported.
- FR-064 (P1): The user shall be able to request a session summary.
- FR-065 (P1): The user shall be able to request a test run through a supported agent interaction, not an unrestricted remote shell.
- FR-066 (P1): The system shall clearly identify best-effort controls that cannot interrupt an in-flight tool operation.

### 4.8 Notifications
- FR-070 (P0): The system shall generate notifications for approval requests, agent errors, session completion and device disconnection.
- FR-071 (P0): The user shall configure notification categories.
- FR-072 (P0): Push payloads shall not contain source code, secrets or full terminal output.
- FR-073 (P0): The app shall retrieve authoritative notification and approval state from the backend after opening.
- FR-074 (P1): The app shall support notification actions/deep links where supported by the platform.
- FR-075 (P1): The system shall prevent duplicate user-visible alerts for retried events.

### 4.9 History, audit and synchronization
- FR-080 (P0): The system shall persist session events with per-session sequence numbers.
- FR-081 (P0): The extension shall maintain a durable local outbox for events awaiting backend acknowledgement.
- FR-082 (P0): The backend shall deduplicate events using event IDs and sequence numbers.
- FR-083 (P0): The client shall resume from the last acknowledged sequence after reconnecting.
- FR-084 (P0): The system shall maintain approval and instruction history.
- FR-085 (P1): The user shall search/filter historical sessions and events.
- FR-086 (P1): The system shall support configurable retention and deletion policies.

## 5. External interface requirements

### 5.1 VS Code extension interface
The extension shall use supported VS Code extension APIs for workspace, document, terminal and command integration. Relevant APIs include filesystem watchers, document save/change events, terminal lifecycle events and the Git extension API/CLI where available.

### 5.2 Copilot integration
The integration shall use a versioned adapter around the documented Agent Hooks interface available in the installed Copilot/VS Code version. Candidate lifecycle/tool events include session start/end, prompt submission, pre-tool use, post-tool use, tool failure and agent stop, subject to the active contract.

The implementation shall:
- Validate hook input against schemas.
- Handle unknown fields and future event versions safely.
- Use documented hook output and exit semantics.
- Test hook timeout and failure behavior.
- Never assume an HTTP timeout or transport failure is equivalent to a deny unless verified by the actual hook contract.
- Retain native permission controls and local enforcement.

### 5.3 REST API
Base path: `/api/v1`

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/auth/register` | Create account |
| POST | `/auth/login` | Authenticate |
| POST | `/auth/refresh` | Refresh token |
| POST | `/auth/logout` | Revoke token |
| POST | `/auth/device/register` | Register device |
| GET | `/devices` | List devices |
| GET | `/devices/{id}` | Device details |
| POST | `/devices/heartbeat` | Device heartbeat |
| DELETE | `/devices/{id}` | Revoke device |
| GET | `/workspaces` | List workspaces |
| GET | `/workspaces/{id}/sessions` | List workspace sessions |
| POST | `/sessions` | Register session |
| GET | `/sessions` | List sessions |
| GET | `/sessions/{id}` | Session details |
| POST | `/sessions/{id}/stop` | Request stop |
| GET | `/sessions/{id}/events` | Event history |
| GET | `/sessions/{id}/changes` | File changes |
| GET | `/sessions/{id}/summary` | Session summary |
| POST | `/approvals` | Create approval |
| GET | `/approvals` | List pending approvals |
| GET | `/approvals/{id}` | Approval details |
| POST | `/approvals/{id}/decision` | Submit decision |
| GET | `/sessions/{id}/diffs` | List diffs |
| GET | `/diffs/{id}` | Diff metadata |
| GET | `/diffs/{id}/content` | Diff content |
| POST | `/sessions/{id}/instructions` | Submit instruction |
| GET | `/sessions/{id}/instructions` | List instructions |
| POST | `/instructions/{id}/cancel` | Cancel queued instruction |

No mobile-facing endpoint shall execute an arbitrary command on the developer computer.

### 5.4 WebSocket interfaces
- `/ws/v1/extension`: authenticated extension connection.
- `/ws/v1/mobile`: authenticated mobile connection.

Extension-to-backend message types:
`extension.register`, `device.heartbeat`, `session.register`, `event.publish`, `approval.wait`, `instruction.acknowledge`.

Backend-to-extension:
`approval.decision`, `instruction.deliver`, `session.stop_requested`, `sync.request`.

Mobile-to-backend:
`mobile.subscribe`, `approval.decide`, `instruction.submit`, `notification.read`.

Backend-to-mobile:
`session.updated`, `event.created`, `approval.created`, `approval.updated`, `device.status`, `instruction.updated`, `sync.completed`.

### 5.5 Push notification interface
Use Expo Notifications with platform delivery through FCM/APNs as applicable. Push notifications are best-effort alerts. They must not be treated as the approval system's source of truth.

## 6. Event contract

All events shall use a common envelope:

```json
{
  "event_id": "uuid",
  "event_type": "file.modified",
  "schema_version": "1.0",
  "user_id": "uuid",
  "device_id": "uuid",
  "workspace_id": "uuid",
  "session_id": "uuid",
  "sequence_number": 102,
  "timestamp": "2026-12-19T13:45:00Z",
  "source": "vscode_extension",
  "payload": {}
}
```

### 6.1 Event catalogue
- `device.connected`, `device.disconnected`
- `session.started`, `session.prompt_submitted`, `session.completed`, `session.ended`
- `agent.tool_requested`, `agent.tool_completed`, `agent.tool_failed`
- `file.created`, `file.modified`, `file.deleted`
- `approval.requested`, `approval.approved`, `approval.rejected`, `approval.expired`
- `instruction.received`, `instruction.acknowledged`
- `terminal.command_started`, `terminal.command_completed`
- `agent.error`

### 6.2 File event example
```json
{
  "event_type": "file.modified",
  "payload": {
    "path": "src/authentication.py",
    "change_type": "modified",
    "old_hash": "sha256-old",
    "new_hash": "sha256-new",
    "insertions": 18,
    "deletions": 4,
    "diff_id": "uuid",
    "attribution": "copilot_correlated"
  }
}
```

### 6.3 Tool request example
```json
{
  "event_type": "agent.tool_requested",
  "payload": {
    "tool_call_id": "tool-123",
    "tool_name": "bash",
    "arguments": {"command": "pytest tests/"},
    "requires_approval": true
  }
}
```

### 6.4 Delivery semantics
Use at-least-once delivery with:
- Unique event IDs.
- Per-session monotonically increasing sequence numbers.
- Acknowledgements.
- Exponential backoff with jitter.
- Idempotent processing.
- Replay from last acknowledged sequence.
- Dead-letter handling for repeatedly failing events.

## 7. Data requirements and database schema

PostgreSQL is the primary persistent store. Use UUID identifiers, UTC timestamps, JSONB for extensible payloads and explicit ownership foreign keys.

### 7.1 Tables
- `users`: account identity and authentication metadata.
- `devices`: desktop/mobile device identity and status.
- `push_tokens`: platform push token registry.
- `workspaces`: registered workspace metadata.
- `sessions`: agent session lifecycle and current state.
- `events`: normalized event history.
- `file_changes`: file metadata and diff references.
- `approvals`: tool request, argument hash, risk and expiry.
- `approval_decisions`: one-time device/user decision.
- `instructions`: remote instruction lifecycle.
- `notifications`: notification delivery/read state.
- `audit_logs`: actor, action and immutable audit metadata.

### 7.2 Initial SQL schema
See `database/schema.sql` in the project bundle.

### 7.3 Data handling
- Store relative paths, not absolute paths, wherever possible.
- Redact secrets before persistence or transmission.
- Store large diffs outside the event payload and retrieve on demand.
- Use hashes to avoid retransmitting unchanged content.
- Define retention and deletion policies.
- Restrict database access by service role and user ownership.
- Add row-level security or equivalent tenant scoping before multi-user expansion.

## 8. Security and privacy requirements

- SR-001: All external communication shall use HTTPS/WSS.
- SR-002: Access tokens shall be short-lived; refresh tokens shall rotate and be revocable.
- SR-003: Each device shall have a distinct identity and revocation path.
- SR-004: Every API and WebSocket subscription shall enforce user/device/workspace/session ownership.
- SR-005: Approval decisions shall bind to approval ID, session ID, tool name, canonical argument hash and expiry.
- SR-006: Approval decisions shall be one-time and replay-resistant.
- SR-007: Local IPC shall authenticate the caller and validate message schemas.
- SR-008: The system shall never expose an unrestricted remote shell endpoint.
- SR-009: Secrets, environment variables, private keys and credential files shall be excluded/redacted by default.
- SR-010: Push payloads shall contain minimal metadata only.
- SR-011: Device revocation shall invalidate future access and active sessions/tokens.
- SR-012: Audit records shall capture approval requests, decisions, actors and outcomes.
- SR-013: On network failure or approval expiry, the local policy shall fail closed or defer to a safe native confirmation path; it shall never silently approve.
- SR-014: Sensitive mobile decisions should require device authentication/biometric confirmation where available.
- SR-015: Rate limits and abuse controls shall apply to authentication, event ingestion and decision APIs.

## 9. Non-functional requirements

Targets are initial engineering objectives and must be validated through testing.

| ID | Requirement | Target |
|---|---|---|
| NFR-001 | Event delivery latency | <1 second under normal network conditions |
| NFR-002 | Push dispatch latency | <3 seconds under normal conditions |
| NFR-003 | Approval propagation | <1 second under normal conditions |
| NFR-004 | Dashboard load | <2 seconds on healthy connection |
| NFR-005 | Reconnection | Automatic with exponential backoff |
| NFR-006 | Event integrity | No silent loss of acknowledged events |
| NFR-007 | Approval integrity | No replay or argument substitution |
| NFR-008 | Initial concurrency | At least 5 sessions/account |
| NFR-009 | Initial mobile devices | At least 3/account |
| NFR-010 | Local event buffer | Target 10,000 events, bounded by disk policy |
| NFR-011 | Backend availability | Initial target 99.5% |
| NFR-012 | Cross-platform support | Android and iOS from shared mobile codebase |

### 9.1 Reconnection
- Heartbeat interval: 30 seconds.
- Offline threshold: 90 seconds without heartbeat.
- Reconnect delays: 1, 2, 4, 8, 16 seconds, capped at 30 seconds with jitter.
- Replay from last acknowledged event sequence.
- Pending approval timeout: configurable; initial default 90 seconds.
- Expired approval shall not become an approval.

### 9.2 Performance and scale
The first release targets a single developer account and modest concurrency. Keep services modular and instrumented so horizontal scaling can be introduced later without premature microservice decomposition.

## 10. Mobile application requirements

### 10.1 Navigation
- Dashboard
- Devices
- Workspaces
- Sessions
- Activity
- Changes / Diff viewer
- Approvals
- Instructions
- History
- Settings

### 10.2 Dashboard
Show connected devices, active sessions, recent events, pending approvals and connectivity status.

### 10.3 Approval screen
Display the action description, tool name, sanitized arguments, risk, workspace/session, expiry and decision controls. Require confirmation for high-risk actions.

### 10.4 Diff screen
Display file path, change type, added/deleted line counts and unified/side-by-side diff. Load large diffs on demand.

### 10.5 Background behavior
Do not depend on a permanently running background WebSocket. Use push for alerts; reconnect and synchronize when the app is foregrounded.

## 11. VS Code extension requirements

### 11.1 Suggested internal modules
- `WorkspaceObserver`
- `GitObserver`
- `CopilotHookAdapter`
- `DiffEngine`
- `SessionManager`
- `ApprovalManager`
- `TerminalObserver`
- `SyncEngine`
- `LocalSecurityManager`

### 11.2 Workspace monitoring
Use filesystem watchers, document save/change events and Git status/diff. Debounce events and avoid treating every intermediate editor keystroke as a separate Copilot operation.

### 11.3 Attribution
Filesystem change alone cannot establish Copilot authorship. Use:
- `copilot_correlated`: change occurred within a known Copilot tool execution window.
- `workspace_external`: change occurred outside a known agent operation.
- `unknown`: attribution cannot be established.

### 11.4 Terminal observability
Combine Copilot tool hooks and VS Code shell integration where possible. Clearly mark partial observability. Do not claim to audit every shell command through terminal lifecycle APIs alone.

## 12. Backend implementation requirements

Use a modular monolith initially.

Suggested modules:
- `api/auth.py`
- `api/devices.py`
- `api/workspaces.py`
- `api/sessions.py`
- `api/events.py`
- `api/approvals.py`
- `api/diffs.py`
- `api/instructions.py`
- `api/notifications.py`
- `core/security.py`
- `core/permissions.py`
- `services/event_service.py`
- `services/approval_service.py`
- `services/notification_service.py`
- `services/session_service.py`
- `services/sync_service.py`
- `workers/`

Recommended libraries:
- FastAPI
- Pydantic
- SQLAlchemy 2.x
- Alembic
- PostgreSQL driver
- Redis client
- Pytest

## 13. Technology stack

| Layer | Technology |
|---|---|
| VS Code extension | TypeScript, VS Code Extension API |
| Agent integration | Copilot Agent Hooks adapter |
| Local gateway | Node.js/TypeScript local IPC process |
| Backend | Python, FastAPI |
| API validation | Pydantic |
| ORM/migrations | SQLAlchemy 2.x, Alembic |
| Database | PostgreSQL |
| Queue/cache | Redis |
| Mobile | React Native, Expo, TypeScript |
| Push | Expo Notifications, FCM, APNs |
| Communication | REST, WebSocket, HTTPS/WSS |
| Deployment | Docker, Docker Compose, reverse proxy |
| Testing | Pytest, Vitest, Jest/React Native Testing Library |
| Observability | Structured logs, metrics, OpenTelemetry (planned) |

## 14. Repository structure

```text
copilot-remote-control/
├── vscode-extension/
│   ├── src/
│   │   ├── extension.ts
│   │   ├── observers/
│   │   ├── hooks/
│   │   ├── approval/
│   │   ├── session/
│   │   ├── git/
│   │   ├── diff/
│   │   ├── transport/
│   │   ├── security/
│   │   └── commands/
│   ├── hooks/
│   └── package.json
├── backend/
│   ├── app/
│   ├── migrations/
│   ├── tests/
│   └── pyproject.toml
├── mobile/
│   ├── app/
│   ├── components/
│   ├── services/
│   ├── hooks/
│   ├── store/
│   └── notifications/
├── shared/
│   ├── event-contracts/
│   ├── api-types/
│   └── schemas/
├── infrastructure/
│   ├── docker-compose.yml
│   ├── nginx/
│   └── scripts/
├── docs/
├── README.md
└── LICENSE
```

## 15. Development roadmap

Eight-week indicative implementation plan:

| Week | Focus | Deliverable |
|---|---|---|
| 1 | Monorepo, extension/backend bootstrap, database, auth | Development foundation |
| 2 | Workspace watcher, Git integration, diff, event normalization | Live workspace events |
| 3 | Copilot hooks, lifecycle/tool capture, timeout/failure validation | Agent observability |
| 4 | Expo app, auth, device registration, WebSocket feed | Mobile monitoring MVP |
| 5 | Local approval gateway, remote decisions, expiry, audit | Secure approval proof |
| 6 | Remote instructions, stop requests, summaries, test requests | Remote interaction |
| 7 | Offline queue, replay, push, revocation, security tests | Reliability milestone |
| 8 | Android/iOS builds, cloud deployment, performance and E2E | Release candidate |

### 15.1 Implementation order
The first engineering proof of concept must be:
1. A VS Code extension.
2. A local FastAPI server.
3. A real Copilot Agent Hook integration.
4. A captured `preToolUse` request.
5. A locally enforced allow/deny response.
6. A simulated approval response and timeout test.

Only after the hook's actual contract, blocking behavior, timeout semantics and failure behavior are verified should the cloud/mobile approval workflow be built.

## 16. Testing and acceptance criteria

### 16.1 Unit tests
- Hook payload parsing and validation.
- Event normalization.
- File watcher debounce.
- Diff generation and hashing.
- Approval expiry.
- Argument hash verification.
- Event deduplication.
- Notification routing.
- Secret redaction.

### 16.2 Integration tests
- Extension-to-backend communication.
- Hook-to-local-gateway IPC.
- Mobile WebSocket connection.
- Approval round trip.
- Database transaction consistency.
- Event replay after disconnection.
- Device revocation.

### 16.3 Security tests
- Expired token rejection.
- Replayed approval rejection.
- Cross-user session access denial.
- Tool argument substitution rejection.
- Path traversal protection.
- Secret redaction.
- Rate limiting.
- Local IPC authentication.
- Network loss during pending approval.

### 16.4 End-to-end acceptance scenario
A Copilot Agent session shall:
1. Start and appear on mobile.
2. Submit a prompt and appear in the activity feed.
3. Create a file and produce a file event.
4. Modify a file and produce a viewable diff.
5. Request a tool operation requiring approval.
6. Trigger a mobile push notification.
7. Receive an approval or rejection from mobile.
8. Have the local hook enforce the decision.
9. Record the tool outcome and audit entry.
10. Complete the turn and display the final status.
11. Recover event history after a simulated network interruption.

### 16.5 Release checklist
- Extension installs and connects.
- Copilot lifecycle events are captured.
- File changes and Git diffs are visible.
- Attribution is appropriately qualified.
- Mobile authentication works on Android and iOS.
- Live activity feed works.
- Push notifications work in background.
- Approval requests are bound to exact tool arguments.
- Approve/reject round trip is verified against the actual Copilot runtime.
- Timeout and offline behavior fail safely.
- Replayed decisions are rejected.
- Device revocation works.
- Secrets are redacted.
- Audit history is persisted.

## 17. Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Copilot hooks change or remain preview | High | Versioned adapter, contract tests, feature detection |
| Hook timeout/failure semantics differ | Critical | Validate actual runtime; local policy gateway; native fallback |
| Not all tools are interceptable | High | Clearly mark coverage; retain native permissions |
| Filesystem attribution is ambiguous | Medium | Correlation windows and explicit attribution labels |
| Terminal APIs have incomplete visibility | Medium | Combine hooks and shell integration; state limitations |
| Mobile push is delayed/dropped | Medium | API synchronization is authoritative |
| Laptop sleeps or loses connectivity | High | Durable outbox, replay and fail-closed approval expiry |
| Source code/secret leakage | Critical | Minimize payloads, redact, fetch diffs on demand |
| Remote instruction cannot interrupt tool | Medium | Best-effort semantics and clear status |

## 18. Release plan

**MVP**
- One developer account.
- One or more registered devices.
- VS Code workspace monitoring.
- Copilot lifecycle/tool events where exposed.
- Mobile live activity feed.
- Diff viewer.
- Approval round trip for verified tool types.
- Push notifications.
- Session history.

**V1**
- Remote instructions.
- Session stop requests.
- Multiple workspaces and computers.
- Configurable notification and approval policies.
- Better offline synchronization.

**V2**
- Multiple users and teams.
- Additional agent provider adapters.
- Advanced analytics and usage insights.
- Organization-level policies and administration.

## 19. Final architectural decisions

| Area | Decision |
|---|---|
| Architecture | Hybrid |
| Desktop integration | TypeScript VS Code extension |
| Agent integration | Versioned Copilot Hooks adapter |
| Local execution | Local policy/approval gateway |
| Backend | FastAPI modular monolith |
| Database | PostgreSQL |
| Cache/queue | Redis |
| Mobile | React Native + Expo |
| Platforms | Android and iOS |
| Communication | REST + WebSocket |
| Push | Expo Notifications with FCM/APNs |
| Deployment | Docker Compose initially |
| Repository | Monorepo |
| Authentication | Short-lived JWT + device identity |
| Approval authority | Local enforcement |
| Initial product scope | Single developer |

**Final principle:** The mobile device controls decisions, the cloud coordinates communication, and the local extension retains execution authority.

---

## Appendix A — Implementation caveat
This specification describes the intended product behavior. It does not imply that every Copilot tool, terminal command, pause operation or cancellation action is currently exposed through a supported public API. Before implementing an enforcement feature, verify the exact current VS Code/Copilot hook schema, supported tools, hook response contract and timeout/failure semantics against the installed version.

## Appendix B — Suggested official references
- VS Code Agent Hooks documentation: https://code.visualstudio.com/docs/copilot/customization/hooks
- VS Code Extension API: https://code.visualstudio.com/api
- VS Code Terminal Shell Integration: https://code.visualstudio.com/docs/terminal/shell-integration
- Expo Notifications: https://docs.expo.dev/versions/latest/sdk/notifications/
- FastAPI: https://fastapi.tiangolo.com/
- PostgreSQL: https://www.postgresql.org/docs/
- Redis: https://redis.io/docs/
