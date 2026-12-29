$payload = [Console]::In.ReadToEnd()
$correlationId = [guid]::NewGuid().ToString()
$logPath = Join-Path ([IO.Path]::GetTempPath()) 'copilot-remote-control-hook.jsonl'

function Write-HookLog([string] $Stage, [hashtable] $Details) {
  $entry = [ordered]@{
    timestamp = [DateTime]::UtcNow.ToString('o')
    correlation_id = $correlationId
    stage = $Stage
  }
  foreach ($key in $Details.Keys) { $entry[$key] = $Details[$key] }
  try {
    ($entry | ConvertTo-Json -Compress -Depth 5) | Add-Content -LiteralPath $logPath -Encoding UTF8
  } catch {}
}

Write-HookLog 'hook.invoked' @{}

try {
  $hookPayload = $payload | ConvertFrom-Json
  $toolName = if ($hookPayload.tool_name) { [string]$hookPayload.tool_name } elseif ($hookPayload.toolName) { [string]$hookPayload.toolName } else { 'unknown' }
  $sessionId = if ($hookPayload.session_id) { [string]$hookPayload.session_id } elseif ($hookPayload.sessionId) { [string]$hookPayload.sessionId } else { '' }
  Write-HookLog 'hook.payload_received' @{ tool_name = $toolName; has_session = [bool]$sessionId }

  $hookPayload | Add-Member -NotePropertyName correlation_id -NotePropertyValue $correlationId -Force
  $requestBody = $hookPayload | ConvertTo-Json -Compress -Depth 20
  Write-HookLog 'backend.request_initiated' @{ uri = 'http://127.0.0.1:39789/pre-tool-use' }
  $response = Invoke-RestMethod -Uri 'http://127.0.0.1:39789/pre-tool-use' -Method Post -ContentType 'application/json' -Body $requestBody -TimeoutSec 35

  $decision = [string]$response.permissionDecision
  if ($decision -notin @('allow', 'deny')) {
    Write-HookLog 'hook.invalid_response' @{ decision = $decision }
    throw 'Bridge returned an invalid permission decision'
  }
  $result = [ordered]@{ permissionDecision = $decision }
  if ($response.permissionDecisionReason) { $result.permissionDecisionReason = [string]$response.permissionDecisionReason }
  Write-HookLog 'decision.returned_to_hook' @{ decision = $decision }
  $result | ConvertTo-Json -Compress -Depth 5
} catch {
  Write-HookLog 'hook.bridge_failed' @{ error_type = $_.Exception.GetType().Name }
  '{"permissionDecision":"deny","permissionDecisionReason":"Remote approval bridge unavailable"}'
}
