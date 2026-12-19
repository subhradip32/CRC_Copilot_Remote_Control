# Implementation Roadmap

## Eight-week indicative plan

| Week | Work | Exit deliverable |
|---|---|---|
| 1 | Monorepo, extension/backend bootstrap, database, auth | Development foundation |
| 2 | Workspace watcher, Git integration, diff, event normalization | Live workspace events |
| 3 | Copilot hooks, lifecycle/tool capture, timeout/failure validation | Agent observability |
| 4 | Expo app, auth, device registration, WebSocket feed | Mobile monitoring MVP |
| 5 | Local approval gateway, remote decisions, expiry, audit | Secure approval proof |
| 6 | Remote instructions, stop requests, summaries, test requests | Remote interaction |
| 7 | Offline queue, replay, push, revocation, security tests | Reliability milestone |
| 8 | Android/iOS builds, cloud deployment, performance and E2E | Release candidate |

## Critical first proof of concept
Do not start with mobile UI. First prove:
1. VS Code extension starts and registers.
2. Copilot Agent Hook fires for a supported session.
3. `preToolUse` request reaches a local gateway.
4. The gateway can wait for a simulated decision.
5. The hook returns the documented allow/deny response.
6. Timeout, offline and malformed response paths fail safely.

Only then build the cloud/mobile approval round trip.

## Release priorities
### MVP / P0
- One developer account
- Workspace monitoring and Git diffs
- Copilot lifecycle/tool events where exposed
- Mobile live activity feed
- Approval round trip for verified tool types
- Push notifications
- Session history

### V1 / P1
- Remote instructions
- Session stop requests where supported
- Multiple workspaces and computers
- Configurable notification and approval policies
- Offline synchronization

### V2 / P2
- Teams and multi-user administration
- Additional agent providers
- Advanced analytics
