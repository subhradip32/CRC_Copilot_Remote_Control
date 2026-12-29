from typing import Any
from pydantic import BaseModel


class AuthRequest(BaseModel):
    email: str
    password: str


class DeviceRequest(BaseModel):
    name: str
    platform: str
    public_key: str | None = None


class WorkspaceRequest(BaseModel):
    name: str
    root_hash: str
    device_id: str | None = None


class SessionRequest(BaseModel):
    workspace_id: str
    external_session_id: str | None = None


class EventRequest(BaseModel):
    sequence_number: int
    event_type: str
    payload: dict[str, Any] = {}


class ApprovalRequest(BaseModel):
    session_id: str
    tool_name: str
    arguments: dict[str, Any]
    risk_level: str = "medium"
    timeout_seconds: int = 90


class DecisionRequest(BaseModel):
    decision: str
    feedback: str | None = None
    idempotency_key: str | None = None


class InstructionRequest(BaseModel):
    instruction: str


class PreToolUseRequest(BaseModel):
    session_id: str
    tool_name: str
    arguments: dict[str, Any] = {}
    timeout_seconds: int = 30
    correlation_id: str | None = None


class KillSwitchRequest(BaseModel):
    active: bool
