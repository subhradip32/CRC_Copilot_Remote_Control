import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as SecureStore from "expo-secure-store";
import { StatusBar } from "expo-status-bar";

const configuredApiUrl = process.env.EXPO_PUBLIC_API_URL;
const webHost = typeof window !== "undefined" && window.location?.hostname
  ? window.location.hostname
  : "127.0.0.1";
const webBackendHost = webHost === "localhost" ? "127.0.0.1" : webHost;
const API_URL = (
  Platform.OS === "web"
    ? (configuredApiUrl && configuredApiUrl !== "http://10.0.2.2:8000"
      ? configuredApiUrl
      : `http://${webBackendHost}:8000`)
    : (configuredApiUrl || "http://10.0.2.2:8000")
).replace(/\/$/, "");
const WS_URL = API_URL.replace(/^http/, "ws");
const TOKEN_KEY = "copilot_remote_control_token";

type Approval = { id: string; tool_name: string; arguments: unknown; status: string; expires_at: string; risk_level?: string };
type Workspace = { id: string; name: string; status: string; root_hash: string };
type Session = { id: string; status: string; external_session_id?: string | null; started_at: string; workspace_id: string };

async function readResponse(response: Response) {
  const text = await response.text();
  try { return text ? JSON.parse(text) : {}; } catch { return { detail: text || "Unexpected server response" }; }
}

async function fetchWithTimeout(input: string, init: RequestInit = {}, timeoutMs = 20000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try { return await fetch(input, { ...init, signal: controller.signal }); }
  catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw new Error(`Request timed out after ${timeoutMs / 1000}s`);
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Unable to reach ${API_URL}. Fetch failed: ${message}`);
  } finally { clearTimeout(timeout); }
}

async function getStoredToken(): Promise<string | null> {
  try { return await SecureStore.getItemAsync(TOKEN_KEY); }
  catch {
    if (typeof localStorage !== "undefined") return localStorage.getItem(TOKEN_KEY);
    return null;
  }
}

async function storeToken(token: string) {
  try { await SecureStore.setItemAsync(TOKEN_KEY, token); }
  catch { if (typeof localStorage !== "undefined") localStorage.setItem(TOKEN_KEY, token); }
}

async function removeStoredToken() {
  try { await SecureStore.deleteItemAsync(TOKEN_KEY); }
  catch { if (typeof localStorage !== "undefined") localStorage.removeItem(TOKEN_KEY); }
}

function isExpired(expiresAt: string) {
  const expires = new Date(expiresAt);
  return Number.isNaN(expires.getTime()) || expires.getTime() <= Date.now();
}

export default function App() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(true);
  const [status, setStatus] = useState("");
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [tab, setTab] = useState<"tasks" | "approvals" | "workspaces">("tasks");

  useEffect(() => {
    getStoredToken().then(saved => {
      setToken(saved || "");
      setBusy(false);
    });
  }, []);

  const authenticatedHeaders = useCallback(() => ({ Authorization: `Bearer ${token}` }), [token]);

  const loadData = useCallback(async () => {
    if (!token) return;
    setBusy(true);
    try {
      const [approvalResponse, workspaceResponse, sessionResponse] = await Promise.all([
        fetchWithTimeout(`${API_URL}/api/v1/approvals`, { headers: authenticatedHeaders() }),
        fetchWithTimeout(`${API_URL}/api/v1/workspaces`, { headers: authenticatedHeaders() }),
        fetchWithTimeout(`${API_URL}/api/v1/sessions`, { headers: authenticatedHeaders() }),
      ]);
      if (!approvalResponse.ok || !workspaceResponse.ok || !sessionResponse.ok) throw new Error("One or more authenticated API requests failed.");
      setApprovals(await approvalResponse.json());
      setWorkspaces(await workspaceResponse.json());
      setSessions(await sessionResponse.json());
      setStatus("Connected");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Unable to load data");
    } finally { setBusy(false); }
  }, [authenticatedHeaders, token]);

  useEffect(() => { void loadData(); }, [loadData]);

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
            console.log(JSON.stringify({ stage: "mobile.approval_event_received", approval_id: message.approval.id, correlation_id: message.approval.correlation_id }));
            setApprovals(current => current.some(item => item.id === message.approval.id) ? current : [message.approval, ...current]);
          }
          if (message.type === "approval.updated") {
            setApprovals(current => current.map(item => item.id === message.approval_id ? { ...item, status: message.status } : item));
          }
        } catch { /* REST remains authoritative. */ }
      };
      socket.onclose = () => { if (!stopped) reconnectTimer = setTimeout(connect, 3000); };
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
    try {
      const response = await fetchWithTimeout(`${API_URL}/api/v1/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail, password }),
      });
      const data = await readResponse(response) as { access_token?: string; detail?: string };
      if (!response.ok || !data.access_token) {
        Alert.alert(mode === "register" ? "Registration failed" : "Login failed", data.detail || "Check the API address.");
        return;
      }
      await storeToken(data.access_token);
      setToken(data.access_token);
      setPassword("");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Network request failed";
      Alert.alert("Cannot reach backend", `${message}\nAPI: ${API_URL}`);
    } finally { setBusy(false); }
  }

  async function decide(id: string, decision: "approved" | "rejected") {
    setBusy(true);
    console.log(JSON.stringify({ stage: "mobile.decision_initiated", approval_id: id, decision }));
    try {
      const response = await fetchWithTimeout(`${API_URL}/api/v1/approvals/${id}/decision`, {
        method: "POST",
        headers: { ...authenticatedHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ decision, idempotency_key: `${id}-${decision}` }),
      });
      const data = await readResponse(response) as { detail?: string };
      if (!response.ok) throw new Error(data.detail || `HTTP ${response.status}`);
      console.log(JSON.stringify({ stage: "mobile.decision_received", approval_id: id, decision }));
      await loadData();
    } catch (error) {
      Alert.alert("Decision failed", error instanceof Error ? error.message : "Unable to send decision");
    } finally { setBusy(false); }
  }

  async function logout() {
    await removeStoredToken();
    setToken("");
    setApprovals([]);
    setWorkspaces([]);
    setSessions([]);
  }

  const pending = useMemo(() => approvals.filter(item => item.status === "pending" && !isExpired(item.expires_at)), [approvals]);
  const activeSessions = useMemo(() => sessions.filter(item => item.status !== "ended"), [sessions]);

  if (!token) {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar style="light" />
        <ScrollView contentContainerStyle={styles.authContainer}>
          <View style={styles.brandMark}><Text style={styles.brandMarkText}>CRC</Text></View>
          <Text style={styles.authTitle}>Copilot Remote Control</Text>
          <Text style={styles.authSubtitle}>Monitor sessions and review agent tasks from anywhere.</Text>
          <View style={styles.authCard}>
            <Text style={styles.label}>Email</Text>
            <TextInput style={styles.input} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="you@example.com" />
            <Text style={styles.label}>Password</Text>
            <TextInput style={styles.input} value={password} onChangeText={setPassword} secureTextEntry placeholder="Password" />
            <Pressable style={[styles.primaryButton, busy && styles.disabled]} disabled={busy} onPress={() => void authenticate("login")}>
              <Text style={styles.primaryButtonText}>{busy ? "Signing in..." : "Login"}</Text>
            </Pressable>
            <Pressable style={styles.secondaryButton} disabled={busy} onPress={() => void authenticate("register")}>
              <Text style={styles.secondaryButtonText}>Create account</Text>
            </Pressable>
          </View>
          <Text style={styles.endpoint}>API · {API_URL}</Text>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <View>
          <Text style={styles.headerKicker}>CONTROL CENTRE</Text>
          <Text style={styles.headerTitle}>Good to see you</Text>
        </View>
        <Pressable style={styles.avatar} onPress={() => void logout()}><Text style={styles.avatarText}>OUT</Text></Pressable>
      </View>
      <View style={styles.connectionRow}>
        <View style={[styles.connectionDot, status === "Connected" ? styles.online : styles.offline]} />
        <Text style={styles.connectionText}>{status || "Connecting"}</Text>
        <Pressable onPress={() => void loadData()}><Text style={styles.refreshText}>Refresh</Text></Pressable>
      </View>
      <View style={styles.tabs}>
        {(["tasks", "approvals", "workspaces"] as const).map(item => (
          <Pressable key={item} style={[styles.tab, tab === item && styles.activeTab]} onPress={() => setTab(item)}>
            <Text style={[styles.tabText, tab === item && styles.activeTabText]}>
              {item === "tasks" ? "Tasks" : item === "approvals" ? `Approvals${pending.length ? ` ${pending.length}` : ""}` : "Workspaces"}
            </Text>
          </Pressable>
        ))}
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {tab === "tasks" && (
          <>
            <View style={styles.summaryRow}>
              <View style={styles.summaryCard}><Text style={styles.summaryNumber}>{activeSessions.length}</Text><Text style={styles.summaryLabel}>Active tasks</Text></View>
              <View style={styles.summaryCard}><Text style={styles.summaryNumber}>{pending.length}</Text><Text style={styles.summaryLabel}>Needs review</Text></View>
            </View>
            <Text style={styles.sectionTitle}>Current sessions</Text>
            {activeSessions.map(session => {
              const workspace = workspaces.find(item => item.id === session.workspace_id);
              return (
                <View key={session.id} style={styles.taskCard}>
                  <View style={styles.taskTop}><View style={styles.statusPill}><View style={styles.statusDot} /><Text style={styles.statusPillText}>{session.status}</Text></View><Text style={styles.taskTime}>{new Date(session.started_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</Text></View>
                  <Text style={styles.taskTitle}>{session.external_session_id?.replace(/^vscode:/, "VS Code session ") || "Copilot session"}</Text>
                  <Text style={styles.taskMeta}>{workspace?.name || "Workspace"} · Session</Text>
                </View>
              );
            })}
            {activeSessions.length === 0 && <Text style={styles.empty}>No active sessions. Open a workspace and run One-Time Setup in VS Code.</Text>}
          </>
        )}
        {tab === "approvals" && (
          <>
            <Text style={styles.sectionTitle}>Approval queue</Text>
            {pending.map(approval => (
              <View key={approval.id} style={styles.approvalCard}>
                <View style={styles.taskTop}><Text style={styles.toolName}>{approval.tool_name}</Text><Text style={[styles.risk, approval.risk_level === "high" && styles.riskHigh]}>{approval.risk_level || "standard"}</Text></View>
                <Text style={styles.arguments} numberOfLines={4}>{typeof approval.arguments === "string" ? approval.arguments : JSON.stringify(approval.arguments, null, 2)}</Text>
                <Text style={styles.expires}>Expires {new Date(approval.expires_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</Text>
                <View style={styles.actionRow}>
                  <Pressable style={[styles.rejectButton, busy && styles.disabled]} disabled={busy} onPress={() => void decide(approval.id, "rejected")}><Text style={styles.rejectText}>Reject</Text></Pressable>
                  <Pressable style={[styles.approveButton, busy && styles.disabled]} disabled={busy} onPress={() => void decide(approval.id, "approved")}><Text style={styles.approveText}>Approve</Text></Pressable>
                </View>
              </View>
            ))}
            {pending.length === 0 && <Text style={styles.empty}>No pending approvals.</Text>}
          </>
        )}
        {tab === "workspaces" && (
          <>
            <Text style={styles.sectionTitle}>Your workspaces</Text>
            {workspaces.map(workspace => (
              <View key={workspace.id} style={styles.workspaceCard}>
                <View style={styles.folderIcon}><Text style={styles.folderIconText}>F</Text></View>
                <View style={styles.workspaceCopy}><Text style={styles.workspaceName}>{workspace.name}</Text><Text style={styles.workspaceMeta}>{workspace.status} · {workspace.root_hash.slice(0, 10)}</Text></View>
              </View>
            ))}
            {workspaces.length === 0 && <Text style={styles.empty}>No workspaces registered.</Text>}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#0b1020" },
  authContainer: { flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  brandMark: { width: 58, height: 58, borderRadius: 18, backgroundColor: "#7c3aed", alignItems: "center", justifyContent: "center", marginBottom: 18 },
  brandMarkText: { color: "#fff", fontWeight: "800", letterSpacing: 1 },
  authTitle: { color: "#fff", fontSize: 30, fontWeight: "800", textAlign: "center" },
  authSubtitle: { color: "#9aa4bd", textAlign: "center", maxWidth: 360, marginTop: 8, marginBottom: 24 },
  authCard: { width: "100%", maxWidth: 420, backgroundColor: "#151b2e", borderRadius: 20, padding: 20 },
  label: { color: "#b9c1d5", marginBottom: 8, marginTop: 8, fontSize: 13, fontWeight: "600" },
  input: { backgroundColor: "#0e1426", color: "#fff", borderWidth: 1, borderColor: "#29304a", borderRadius: 12, paddingHorizontal: 14, height: 48 },
  primaryButton: { height: 48, borderRadius: 12, backgroundColor: "#7c3aed", alignItems: "center", justifyContent: "center", marginTop: 20 },
  primaryButtonText: { color: "#fff", fontWeight: "800" },
  secondaryButton: { height: 44, alignItems: "center", justifyContent: "center" },
  secondaryButtonText: { color: "#a78bfa", fontWeight: "700" },
  disabled: { opacity: 0.55 },
  endpoint: { color: "#646d86", fontSize: 11, marginTop: 18 },
  header: { paddingHorizontal: 20, paddingTop: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  headerKicker: { color: "#7f89a7", fontSize: 11, fontWeight: "800", letterSpacing: 1.8 },
  headerTitle: { color: "#fff", fontSize: 24, fontWeight: "800", marginTop: 3 },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#252d48", alignItems: "center", justifyContent: "center" },
  avatarText: { color: "#cbd3ea", fontSize: 10, fontWeight: "800" },
  connectionRow: { marginHorizontal: 20, marginTop: 14, flexDirection: "row", alignItems: "center" },
  connectionDot: { width: 8, height: 8, borderRadius: 4, marginRight: 7 },
  online: { backgroundColor: "#34d399" }, offline: { backgroundColor: "#fb7185" },
  connectionText: { color: "#9aa4bd", flex: 1, fontSize: 12 },
  refreshText: { color: "#a78bfa", fontWeight: "700", fontSize: 12 },
  tabs: { flexDirection: "row", marginHorizontal: 20, marginTop: 18, backgroundColor: "#151b2e", borderRadius: 14, padding: 4 },
  tab: { flex: 1, height: 38, alignItems: "center", justifyContent: "center", borderRadius: 10 },
  activeTab: { backgroundColor: "#2b3352" },
  tabText: { color: "#7f89a7", fontSize: 12, fontWeight: "700" },
  activeTabText: { color: "#fff" },
  content: { padding: 20, paddingBottom: 40 },
  summaryRow: { flexDirection: "row", gap: 12, marginBottom: 24 },
  summaryCard: { flex: 1, backgroundColor: "#151b2e", borderRadius: 16, padding: 16 },
  summaryNumber: { color: "#fff", fontSize: 28, fontWeight: "800" },
  summaryLabel: { color: "#8e98b3", marginTop: 3, fontSize: 12 },
  sectionTitle: { color: "#fff", fontSize: 18, fontWeight: "800", marginBottom: 12 },
  taskCard: { backgroundColor: "#151b2e", borderRadius: 16, padding: 16, marginBottom: 12, borderLeftWidth: 3, borderLeftColor: "#7c3aed" },
  taskTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  statusPill: { flexDirection: "row", alignItems: "center", backgroundColor: "#20392f", borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 },
  statusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#34d399", marginRight: 5 },
  statusPillText: { color: "#86efac", fontSize: 10, textTransform: "uppercase", fontWeight: "800" },
  taskTime: { color: "#747d99", fontSize: 11 },
  taskTitle: { color: "#fff", fontSize: 16, fontWeight: "700", marginTop: 14 },
  taskMeta: { color: "#8e98b3", fontSize: 12, marginTop: 5 },
  empty: { color: "#8e98b3", textAlign: "center", paddingVertical: 28 },
  approvalCard: { backgroundColor: "#151b2e", borderRadius: 16, padding: 16, marginBottom: 12 },
  toolName: { color: "#fff", fontSize: 17, fontWeight: "800" },
  risk: { color: "#94a3b8", backgroundColor: "#29304a", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, fontSize: 10, fontWeight: "700", textTransform: "uppercase" },
  riskHigh: { color: "#fecaca", backgroundColor: "#4c1d30" },
  arguments: { color: "#bdc5d8", backgroundColor: "#0e1426", borderRadius: 10, padding: 12, marginTop: 14, fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace", fontSize: 12 },
  expires: { color: "#747d99", fontSize: 11, marginTop: 10 },
  actionRow: { flexDirection: "row", gap: 10, marginTop: 14 },
  rejectButton: { flex: 1, height: 44, borderRadius: 10, borderWidth: 1, borderColor: "#4a526d", alignItems: "center", justifyContent: "center" },
  rejectText: { color: "#cbd3ea", fontWeight: "700" },
  approveButton: { flex: 1, height: 44, borderRadius: 10, backgroundColor: "#7c3aed", alignItems: "center", justifyContent: "center" },
  approveText: { color: "#fff", fontWeight: "800" },
  workspaceCard: { backgroundColor: "#151b2e", borderRadius: 16, padding: 14, marginBottom: 12, flexDirection: "row", alignItems: "center" },
  folderIcon: { width: 42, height: 42, borderRadius: 12, backgroundColor: "#252d48", alignItems: "center", justifyContent: "center", marginRight: 12 },
  folderIconText: { color: "#a78bfa", fontWeight: "800" },
  workspaceCopy: { flex: 1 },
  workspaceName: { color: "#fff", fontSize: 15, fontWeight: "700" },
  workspaceMeta: { color: "#7f89a7", fontSize: 11, marginTop: 4 },
});
