import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useApp } from "../../src/context/AppContext";

export default function WorkspacesScreen() {
  const { workspaces, busy, loadData } = useApp();
  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={busy} onRefresh={() => void loadData()} tintColor="#a78bfa" />}>
      <Text style={styles.title}>Your workspaces</Text>
      {workspaces.map(workspace => (
        <View key={workspace.id} style={styles.card}>
          <View style={styles.icon}><Text style={styles.iconText}>F</Text></View>
          <View style={styles.copy}><Text style={styles.name}>{workspace.name}</Text><Text style={styles.meta}>{workspace.status} · {workspace.root_hash.slice(0, 10)}</Text></View>
        </View>
      ))}
      {workspaces.length === 0 && <Text style={styles.empty}>No workspaces registered.</Text>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#0b1020" },
  content: { padding: 20, paddingBottom: 40 },
  title: { color: "#fff", fontSize: 24, fontWeight: "800", marginBottom: 12 },
  card: { flexDirection: "row", alignItems: "center", backgroundColor: "#151b2e", borderRadius: 16, padding: 14, marginBottom: 12 },
  icon: { width: 44, height: 44, borderRadius: 12, backgroundColor: "#2b3352", alignItems: "center", justifyContent: "center", marginRight: 12 },
  iconText: { color: "#a78bfa", fontWeight: "800" },
  copy: { flex: 1 },
  name: { color: "#fff", fontSize: 15, fontWeight: "700" },
  meta: { color: "#8e98b3", fontSize: 11, marginTop: 4 },
  empty: { color: "#8e98b3", textAlign: "center", paddingVertical: 28 },
});
