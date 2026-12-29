import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Alert } from "react-native";
import { useApp } from "../../src/context/AppContext";

export default function TasksScreen() {
  const { sessions, workspaces, approvals, loadData, busy, status, logout } = useApp();
  const router = useRouter();
  const activeSessions = sessions.filter(session => session.status !== "ended");
  const pending = approvals.filter(approval => approval.status?.toUpperCase() === "PENDING");

  const signOut = () => {
    Alert.alert("Log out?", "Remove the local session and return to sign in.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Log out",
        style: "destructive",
        onPress: async () => {
          await logout();
          router.replace("/sign-in");
        },
      },
    ]);
  };

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={busy} onRefresh={() => void loadData()} tintColor="#a78bfa" />}>
      <Text style={styles.kicker}>CONTROL CENTRE</Text>
      <View style={styles.headingRow}>
        <Text style={styles.title}>Current sessions</Text>
        <Pressable style={styles.logoutButton} onPress={signOut}><Text style={styles.logoutText}>Log out</Text></Pressable>
      </View>
      <Text style={styles.status}>{status}</Text>
      <View style={styles.summaryRow}>
        <View style={styles.summary}><Text style={styles.number}>{activeSessions.length}</Text><Text style={styles.label}>Active sessions</Text></View>
        <View style={styles.summary}><Text style={styles.number}>{pending.length}</Text><Text style={styles.label}>Needs review</Text></View>
      </View>
      {activeSessions.map(session => {
        const workspace = workspaces.find(item => item.id === session.workspace_id);
        return (
          <View key={session.id} style={styles.card}>
            <View style={styles.cardTop}><View style={styles.pill}><Text style={styles.pillText}>{session.status}</Text></View><Text style={styles.time}>{new Date(session.started_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</Text></View>
            <Text style={styles.cardTitle}>{session.external_session_id?.replace(/^vscode:/, "VS Code session ") || "Copilot session"}</Text>
            <Text style={styles.meta}>{workspace?.name || "Workspace"} · Session</Text>
          </View>
        );
      })}
      {activeSessions.length === 0 && <Text style={styles.empty}>No active sessions. Open a workspace and run One-Time Setup in VS Code.</Text>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#0b1020" },
  content: { padding: 20, paddingBottom: 40 },
  kicker: { color: "#7f89a7", fontSize: 11, fontWeight: "800", letterSpacing: 1.8 },
  headingRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { color: "#fff", fontSize: 24, fontWeight: "800", marginTop: 3, marginBottom: 4 },
  logoutButton: { borderWidth: 1, borderColor: "#fb7185", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 },
  logoutText: { color: "#fecdd3", fontSize: 12, fontWeight: "800" },
  status: { color: "#9aa4bd", fontSize: 12, marginBottom: 16 },
  summaryRow: { flexDirection: "row", gap: 12, marginBottom: 24 },
  summary: { flex: 1, backgroundColor: "#151b2e", borderRadius: 16, padding: 16 },
  number: { color: "#fff", fontSize: 28, fontWeight: "800" },
  label: { color: "#8e98b3", fontSize: 12 },
  card: { backgroundColor: "#151b2e", borderRadius: 16, padding: 16, marginBottom: 12, borderLeftWidth: 3, borderLeftColor: "#7c3aed" },
  cardTop: { flexDirection: "row", justifyContent: "space-between" },
  pill: { backgroundColor: "#20392f", borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 },
  pillText: { color: "#86efac", fontSize: 10, fontWeight: "800", textTransform: "uppercase" },
  time: { color: "#7f89a7", fontSize: 11 },
  cardTitle: { color: "#fff", fontSize: 16, fontWeight: "700", marginTop: 14 },
  meta: { color: "#8e98b3", fontSize: 12, marginTop: 5 },
  empty: { color: "#8e98b3", textAlign: "center", paddingVertical: 28 },
});
