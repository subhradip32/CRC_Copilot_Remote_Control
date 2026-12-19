# Event Contracts — Copilot Remote Control

## Common event envelope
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

## Event catalogue
- Device: `device.connected`, `device.disconnected`
- Session: `session.started`, `session.prompt_submitted`, `session.completed`, `session.ended`
- Agent: `agent.tool_requested`, `agent.tool_completed`, `agent.tool_failed`, `agent.error`
- Files: `file.created`, `file.modified`, `file.deleted`
- Approval: `approval.requested`, `approval.approved`, `approval.rejected`, `approval.expired`
- Instructions: `instruction.received`, `instruction.acknowledged`
- Terminal: `terminal.command_started`, `terminal.command_completed`

## File change example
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

Attribution values:
- `copilot_correlated`: change occurred during a known Copilot tool execution window.
- `workspace_external`: change occurred outside a known agent operation.
- `unknown`: attribution cannot be established.

## Tool request example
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

## Delivery semantics
Use at-least-once delivery, not exactly-once assumptions. Require unique event IDs, per-session monotonic sequence numbers, acknowledgements, retries with exponential backoff and jitter, idempotent processing, replay from last acknowledged sequence and dead-letter handling.
