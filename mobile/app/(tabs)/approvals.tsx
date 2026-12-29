import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useApp } from "../../src/context/AppContext";

function isExpired(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) || date.getTime() <= Date.now();
}

export default function ApprovalsScreen() {
  const { approvals, decide, busy, loadData, killSwitchActive, setKillSwitch } = useApp();
  const pending = approvals.filter(item => item.status?.toUpperCase() === "PENDING" && !isExpired(item.expires_at));

  const submit = async (id: string, decision: "approved" | "rejected") => {
    try { await decide(id, decision); } catch (error) { Alert.alert("Decision failed", error instanceof Error ? error.message : "Unable to send decision"); }
  };

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={busy} onRefresh={() => void loadData()} tintColor="#a78bfa" />}>
      <View style={[styles.killCard, killSwitchActive && styles.killActive]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.killTitle}>Kill switch</Text>
          <Text style={styles.killText}>{killSwitchActive ? "Active — new and pending approvals are denied" : "Denied approvals globally when activated"}</Text>
        </View>
        <Pressable style={[styles.killButton, killSwitchActive && styles.killButtonActive]} disabled={busy} onPress={() => void setKillSwitch(!killSwitchActive)}>
          <Text style={styles.killButtonText}>{killSwitchActive ? "Deactivate" : "Activate"}</Text>
        </Pressable>
      </View>
      <Text style={styles.title}>Approval queue</Text>
      {pending.map(approval => (
        <View key={approval.id} style={styles.card}>
          <View style={styles.cardTop}><Text style={styles.tool}>{approval.tool_name}</Text><Text style={styles.risk}>{approval.risk_level || "standard"}</Text></View>
          <Text style={styles.context}>{approval.workspace_name || "Workspace"} · {approval.external_session_id || approval.session_id}</Text>
          <Text style={styles.arguments} numberOfLines={4}>{typeof approval.arguments === "string" ? approval.arguments : JSON.stringify(approval.arguments, null, 2)}</Text>
          <Text style={styles.expires}>Expires {new Date(approval.expires_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</Text>
          <View style={styles.actions}>
            <Pressable style={[styles.reject, busy && styles.disabled]} disabled={busy} onPress={() => void submit(approval.id, "rejected")}><Text style={styles.rejectText}>Reject</Text></Pressable>
            <Pressable style={[styles.approve, busy && styles.disabled]} disabled={busy} onPress={() => void submit(approval.id, "approved")}><Text style={styles.approveText}>Approve</Text></Pressable>
          </View>
        </View>
      ))}
      {pending.length === 0 && <Text style={styles.empty}>No pending approvals.</Text>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#0b1020" },
  content: { padding: 20, paddingBottom: 40 },
  title: { color: "#fff", fontSize: 24, fontWeight: "800", marginBottom: 12 },
  killCard: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#151b2e", borderRadius: 16, padding: 14, marginBottom: 18, borderWidth: 1, borderColor: "#29304a" },
  killActive: { borderColor: "#fb7185" },
  killTitle: { color: "#fff", fontSize: 15, fontWeight: "800" },
  killText: { color: "#8e98b3", fontSize: 11, marginTop: 3 },
  killButton: { backgroundColor: "#4c1d30", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  killButtonActive: { backgroundColor: "#7c3aed" },
  killButtonText: { color: "#fff", fontSize: 12, fontWeight: "800" },
  card: { backgroundColor: "#151b2e", borderRadius: 16, padding: 16, marginBottom: 12 },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  tool: { color: "#fff", fontSize: 17, fontWeight: "800" },
  context: { color: "#8e98b3", fontSize: 11, marginTop: 5 },
  risk: { color: "#94a3b8", backgroundColor: "#29304a", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, fontSize: 10, fontWeight: "700", textTransform: "uppercase" },
  arguments: { color: "#bdc5d8", backgroundColor: "#0e1426", borderRadius: 10, padding: 12, marginTop: 14, fontFamily: "monospace", fontSize: 12 },
  expires: { color: "#7f89a7", fontSize: 11, marginTop: 10 },
  actions: { flexDirection: "row", gap: 10, marginTop: 14 },
  reject: { flex: 1, height: 44, borderRadius: 12, borderWidth: 1, borderColor: "#fb7185", alignItems: "center", justifyContent: "center" },
  rejectText: { color: "#fecdd3", fontWeight: "800" },
  approve: { flex: 1, height: 44, borderRadius: 12, backgroundColor: "#7c3aed", alignItems: "center", justifyContent: "center" },
  approveText: { color: "#fff", fontWeight: "800" },
  disabled: { opacity: 0.55 },
  empty: { color: "#8e98b3", textAlign: "center", paddingVertical: 28 },
});
