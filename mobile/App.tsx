import React, { useCallback, useEffect, useState } from "react";
import { Alert, Button, Platform, ScrollView, Text, TextInput, View } from "react-native";
import { StatusBar } from "expo-status-bar";

const configuredApiUrl = process.env.EXPO_PUBLIC_API_URL;
const API_URL = (
  Platform.OS === "web"
    ? (configuredApiUrl && configuredApiUrl !== "http://10.0.2.2:8000" ? configuredApiUrl : "http://127.0.0.1:8000")
    : (configuredApiUrl || "http://10.0.2.2:8000")
).replace(/\/$/, "");
const WS_URL = API_URL.replace(/^http/, "ws");

type Approval = {
  id: string;
  tool_name: string;
  arguments: unknown;
  status: string;
  expires_at: string;
};
type Workspace = { id: string; name: string; status: string };
type Session = { id: string; status: string; external_session_id?: string | null; started_at: string };

function isExpired(expiresAt: string) {
  const expires = new Date(expiresAt);
  return Number.isNaN(expires.getTime()) || expires.getTime() <= Date.now();
}

async function readResponse(response: Response) {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { detail: text || "Unexpected server response" };
  }
}

async function fetchWithTimeout(input: string | URL, init: RequestInit = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input.toString(), { ...init, signal: controller.signal });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`Request timed out after ${timeoutMs / 1000}s`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export default function App() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [, setClock] = useState(Date.now());

  const authenticatedHeaders = useCallback(() => ({
    Authorization: `Bearer ${token}`,
  }), [token]);

  const loadData = useCallback(async () => {
    if (!token) return;
    setBusy(true);
    try {
      const [approvalResponse, workspaceResponse, sessionResponse] = await Promise.all([
        fetchWithTimeout(`${API_URL}/api/v1/approvals`, { headers: authenticatedHeaders() }),
        fetchWithTimeout(`${API_URL}/api/v1/workspaces`, { headers: authenticatedHeaders() }),
        fetchWithTimeout(`${API_URL}/api/v1/sessions`, { headers: authenticatedHeaders() }),
      ]);
      if (!approvalResponse.ok || !workspaceResponse.ok || !sessionResponse.ok) {
        throw new Error("One or more authenticated API requests failed.");
      }
      setApprovals(await approvalResponse.json());
      setWorkspaces(await workspaceResponse.json());
      setSessions(await sessionResponse.json());
      setStatus("Connected");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to load data";
      setStatus(message);
    } finally {
      setBusy(false);
    }
  }, [authenticatedHeaders, token]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!token) return;
    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    const connect = () => {
      socket = new WebSocket(`${WS_URL}/ws/v1/mobile?token=${encodeURIComponent(token)}`);
      socket.onmessage = event => {
        try {
          const message = JSON.parse(String(event.data));
          if (message.type === "approval.created" && message.approval) {
            setApprovals(current => {
              if (current.some(item => item.id === message.approval.id)) return current;
              return [message.approval, ...current];
            });
          }
          if (message.type === "approval.updated") {
            setApprovals(current => current.map(item =>
              item.id === message.approval_id ? { ...item, status: message.status } : item
            ));
          }
        } catch {
          // Ignore malformed realtime messages; the REST initial load remains authoritative.
        }
      };
      socket.onclose = () => {
        if (!stopped) reconnectTimer = setTimeout(connect, 3000);
      };
      socket.onerror = () => socket?.close();
    };
    connect();
    return () => {
      stopped = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [token]);

  async function authenticate(mode: "register" | "login") {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) {
      Alert.alert("Missing details", "Enter an email and password.");
      return;
    }
    setBusy(true);
    setStatus("");
    try {
      const response = await fetchWithTimeout(`${API_URL}/api/v1/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail, password }),
      });
      const data = await readResponse(response) as { access_token?: string; detail?: string };
      if (!response.ok || !data.access_token) {
        Alert.alert(mode === "register" ? "Registration failed" : "Login failed", data.detail || "Check the API address and backend.");
        setStatus(`Unable to ${mode}: ${data.detail || `HTTP ${response.status}`}`);
        return;
      }
      setToken(data.access_token);
      setStatus("Signed in");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Network request failed";
      Alert.alert("Cannot reach backend", `${message}\nAPI: ${API_URL}`);
      setStatus(message);
    } finally {
      setBusy(false);
    }
  }

  async function decide(id: string, decision: "approved" | "rejected") {
    setBusy(true);
    try {
      const response = await fetchWithTimeout(`${API_URL}/api/v1/approvals/${id}/decision`, {
        method: "POST",
        headers: { ...authenticatedHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ decision, idempotency_key: `${id}-${decision}` }),
      });
      const data = await readResponse(response) as { detail?: string };
      if (!response.ok) throw new Error(data.detail || `HTTP ${response.status}`);
      await loadData();
      Alert.alert("Decision recorded", `${decision} request ${id}`);
    } catch (error) {
      Alert.alert("Decision failed", error instanceof Error ? error.message : "Unable to send decision");
    } finally {
      setBusy(false);
    }
  }

  function logout() {
    setToken("");
    setApprovals([]);
    setWorkspaces([]);
    setSessions([]);
    setStatus("");
  }

  if (!token) {
    return (
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24, gap: 12 }}>
        <Text style={{ fontSize: 28, fontWeight: "700" }}>Copilot Remote Control</Text>
        <Text>API: {API_URL}</Text>
        <TextInput
          placeholder="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          style={{ borderWidth: 1, borderColor: "#888", padding: 12, borderRadius: 6 }}
        />
        <TextInput
          placeholder="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          style={{ borderWidth: 1, borderColor: "#888", padding: 12, borderRadius: 6 }}
        />
        <Button title={busy ? "Working..." : "Register"} disabled={busy} onPress={() => void authenticate("register")} />
        <Button title={busy ? "Working..." : "Login"} disabled={busy} onPress={() => void authenticate("login")} />
        {!!status && <Text>{status}</Text>}
        <StatusBar style="auto" />
      </ScrollView>
    );
  }

  const pendingApprovals = approvals.filter(
    approval => approval.status === "pending" && !isExpired(approval.expires_at)
  );
  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
      <Text style={{ fontSize: 26, fontWeight: "700" }}>Copilot Remote Control</Text>
      <Text>{status}</Text>
      <Button title={busy ? "Loading..." : "Refresh"} disabled={busy} onPress={() => void loadData()} />
      <View style={{ gap: 6 }}>
        <Text style={{ fontSize: 20, fontWeight: "700" }}>Workspaces ({workspaces.length})</Text>
        {workspaces.map(workspace => <Text key={workspace.id}>• {workspace.name} — {workspace.status}</Text>)}
        {workspaces.length === 0 && <Text>No workspaces registered.</Text>}
      </View>
      <View style={{ gap: 6 }}>
        <Text style={{ fontSize: 20, fontWeight: "700" }}>Sessions ({sessions.length})</Text>
        {sessions.map(session => (
          <Text key={session.id}>• {session.external_session_id || "VS Code session"} — {session.status}</Text>
        ))}
        {sessions.length === 0 && <Text>No sessions registered.</Text>}
      </View>
      <View style={{ gap: 10 }}>
        <Text style={{ fontSize: 20, fontWeight: "700" }}>Pending approvals ({pendingApprovals.length})</Text>
        {pendingApprovals.map(approval => (
          <View key={approval.id} style={{ borderWidth: 1, borderRadius: 8, padding: 12, gap: 8 }}>
            <Text style={{ fontWeight: "700" }}>{approval.tool_name}</Text>
            <Text>{JSON.stringify(approval.arguments)}</Text>
            <Text>Expires: {approval.expires_at}</Text>
            <Button title="Approve" disabled={busy} onPress={() => void decide(approval.id, "approved")} />
            <Button title="Reject" disabled={busy} onPress={() => void decide(approval.id, "rejected")} />
          </View>
        ))}
        {pendingApprovals.length === 0 && <Text>No pending approvals.</Text>}
      </View>
      <Button title="Logout" onPress={logout} />
      <StatusBar style="auto" />
    </ScrollView>
  );
}
