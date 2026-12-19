# Copilot Remote Control — SRS Bundle

This bundle contains the baseline Software Requirements Specification and implementation-supporting artifacts.

## Contents
- `Copilot_Remote_Control_SRS.docx` — formatted SRS document
- `Copilot_Remote_Control_SRS.md` — complete Markdown source
- `api/API_SPECIFICATION.md` — REST and WebSocket interface summary
- `events/EVENT_CONTRACTS.md` — event envelope and event catalogue
- `database/schema.sql` — initial PostgreSQL schema
- `architecture/system_architecture.mmd` — Mermaid system architecture
- `architecture/approval_sequence.mmd` — Mermaid approval sequence
- `roadmap/IMPLEMENTATION_ROADMAP.md` — eight-week implementation plan

## Important implementation note
Copilot Agent Hooks and tool interception behavior must be validated against the installed VS Code/Copilot version. The local extension/gateway is the enforcement boundary. Cloud and mobile components coordinate decisions but must never directly execute arbitrary commands.

## Suggested next step
Build the local proof of concept for `preToolUse` approval and timeout behavior before implementing the full mobile/cloud system.
