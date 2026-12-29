import { useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { useApp } from "../src/context/AppContext";
import { API_URL } from "../src/config/api";

export default function SignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { authenticate, busy } = useApp();
  const router = useRouter();

  const submit = async (mode: "login" | "register") => {
    if (!email.trim() || !password) return Alert.alert("Missing details", "Enter an email and password.");
    try {
      await authenticate(mode, email, password);
      router.replace("/(tabs)/tasks");
    } catch (error) {
      Alert.alert(mode === "login" ? "Login failed" : "Registration failed", error instanceof Error ? error.message : "Authentication failed");
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.brand}><Text style={styles.brandText}>CRC</Text></View>
      <Text style={styles.title}>Copilot Remote Control</Text>
      <Text style={styles.subtitle}>Monitor sessions and review agent approvals.</Text>
      <View style={styles.card}>
        <Text style={styles.label}>Email</Text>
        <TextInput style={styles.input} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="you@example.com" placeholderTextColor="#646d86" />
        <Text style={styles.label}>Password</Text>
        <TextInput style={styles.input} value={password} onChangeText={setPassword} secureTextEntry placeholder="Password" placeholderTextColor="#646d86" />
        <Pressable style={[styles.primary, busy && styles.disabled]} disabled={busy} onPress={() => void submit("login")}><Text style={styles.primaryText}>{busy ? "Signing in…" : "Login"}</Text></Pressable>
        <Pressable disabled={busy} onPress={() => void submit("register")}><Text style={styles.create}>Create account</Text></Pressable>
      </View>
      <Text style={styles.endpoint}>API · {API_URL}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#0b1020", padding: 24 },
  brand: { width: 58, height: 58, borderRadius: 18, backgroundColor: "#7c3aed", alignItems: "center", justifyContent: "center", marginBottom: 18 },
  brandText: { color: "#fff", fontWeight: "800" },
  title: { color: "#fff", fontSize: 30, fontWeight: "800", textAlign: "center" },
  subtitle: { color: "#9aa4bd", textAlign: "center", marginTop: 8, marginBottom: 24 },
  card: { width: "100%", maxWidth: 420, backgroundColor: "#151b2e", borderRadius: 20, padding: 20 },
  label: { color: "#b9c1d5", marginBottom: 8, marginTop: 8, fontSize: 13, fontWeight: "600" },
  input: { backgroundColor: "#0e1426", color: "#fff", borderWidth: 1, borderColor: "#29304a", borderRadius: 12, paddingHorizontal: 14, height: 48 },
  primary: { height: 48, borderRadius: 12, backgroundColor: "#7c3aed", alignItems: "center", justifyContent: "center", marginTop: 20 },
  primaryText: { color: "#fff", fontWeight: "800" },
  create: { color: "#a78bfa", fontWeight: "700", textAlign: "center", paddingVertical: 14 },
  disabled: { opacity: 0.55 },
  endpoint: { color: "#646d86", fontSize: 11, marginTop: 18 },
});
