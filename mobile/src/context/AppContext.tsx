import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import * as SecureStore from "expo-secure-store";
import { API_URL } from "../config/api";

export type Approval = { id: string; session_id: string; workspace_id?: string; workspace_name?: string; external_session_id?: string | null; tool_name: string; arguments: unknown; status: string; expires_at: string; risk_level?: string };
export type Workspace = { id: string; name: string; status: string; root_hash: string };
export type Session = { id: string; status: string; external_session_id?: string | null; started_at: string; workspace_id: string };

const TOKEN_KEY = "copilot_remote_control_token";

async function getStoredToken() {
  try { return await SecureStore.getItemAsync(TOKEN_KEY); }
  catch { return typeof localStorage === "undefined" ? null : localStorage.getItem(TOKEN_KEY); }
}

async function storeToken(token: string) {
  try { await SecureStore.setItemAsync(TOKEN_KEY, token); }
  catch { if (typeof localStorage !== "undefined") localStorage.setItem(TOKEN_KEY, token); }
}

async function removeStoredToken() {
  try { await SecureStore.deleteItemAsync(TOKEN_KEY); }
  catch { if (typeof localStorage !== "undefined") localStorage.removeItem(TOKEN_KEY); }
}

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

type AppContextValue = {
  token: string | null;
  loading: boolean;
  busy: boolean;
  status: string;
  approvals: Approval[];
  workspaces: Workspace[];
  sessions: Session[];
  authenticate: (mode: "login" | "register", email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  loadData: () => Promise<void>;
  decide: (id: string, decision: "approved" | "rejected") => Promise<void>;
  killSwitchActive: boolean;
  setKillSwitch: (active: boolean) => Promise<void>;
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [killSwitchActive, setKillSwitchActive] = useState(false);

  useEffect(() => {
    getStoredToken().then(saved => setToken(saved)).finally(() => setLoading(false));
  }, []);

  const headers = useCallback(() => ({ Authorization: `Bearer ${token}` }), [token]);

  const loadData = useCallback(async () => {
    if (!token) return;
    setBusy(true);
    try {
      const [a, w, s] = await Promise.all([
        fetchWithTimeout(`${API_URL}/api/v1/approvals`, { headers: headers() }),
        fetchWithTimeout(`${API_URL}/api/v1/workspaces`, { headers: headers() }),
        fetchWithTimeout(`${API_URL}/api/v1/sessions`, { headers: headers() }),
      ]);
      if (!a.ok || !w.ok || !s.ok) throw new Error("One or more authenticated API requests failed.");
      setApprovals(await a.json());
      setWorkspaces(await w.json());
      setSessions(await s.json());
      setStatus("Connected");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Unable to load data");
    } finally { setBusy(false); }
  }, [headers, token]);

  useEffect(() => { void loadData(); }, [loadData]);

  useEffect(() => {
    if (!token) return;
    const interval = setInterval(() => { void loadData(); }, 2000);
    return () => clearInterval(interval);
  }, [token, loadData]);

  useEffect(() => {
    if (!token) return;
    void (async () => {
      try {
        const response = await fetchWithTimeout(`${API_URL}/api/v1/kill-switch`, { headers: headers() });
        if (response.ok) setKillSwitchActive((await response.json()).active);
      } catch { /* Status is refreshed with approval data. */ }
    })();
  }, [token, headers]);

  const authenticate = useCallback(async (mode: "login" | "register", email: string, password: string) => {
    setBusy(true);
    try {
      const response = await fetchWithTimeout(`${API_URL}/api/v1/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
      });
      const data = await readResponse(response) as { access_token?: string; detail?: string };
      if (!response.ok || !data.access_token) throw new Error(data.detail || "Authentication failed");
      await storeToken(data.access_token);
      setToken(data.access_token);
    } finally { setBusy(false); }
  }, []);

  const logout = useCallback(async () => {
    await removeStoredToken();
    setToken(null);
    setApprovals([]);
    setWorkspaces([]);
    setSessions([]);
    setKillSwitchActive(false);
  }, []);

  const decide = useCallback(async (id: string, decision: "approved" | "rejected") => {
    setBusy(true);
    try {
      const response = await fetchWithTimeout(`${API_URL}/api/v1/approvals/${id}/decision`, {
        method: "POST",
        headers: { ...headers(), "Content-Type": "application/json" },
        body: JSON.stringify({ decision, idempotency_key: `${id}-${decision}` }),
      });
      if (!response.ok) throw new Error((await readResponse(response) as { detail?: string }).detail || `HTTP ${response.status}`);
      await loadData();
    } finally { setBusy(false); }
  }, [headers, loadData]);

  const setKillSwitch = useCallback(async (active: boolean) => {
    setBusy(true);
    try {
      const response = await fetchWithTimeout(`${API_URL}/api/v1/kill-switch`, {
        method: "POST",
        headers: { ...headers(), "Content-Type": "application/json" },
        body: JSON.stringify({ active }),
      });
      if (!response.ok) throw new Error((await readResponse(response) as { detail?: string }).detail || `HTTP ${response.status}`);
      setKillSwitchActive(active);
      await loadData();
    } finally { setBusy(false); }
  }, [headers, loadData]);

  const value = useMemo(() => ({ token, loading, busy, status, approvals, workspaces, sessions, authenticate, logout, loadData, decide, killSwitchActive, setKillSwitch }),
    [token, loading, busy, status, approvals, workspaces, sessions, authenticate, logout, loadData, decide, killSwitchActive, setKillSwitch]);
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp must be used within AppProvider");
  return value;
}
