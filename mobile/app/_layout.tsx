import { Slot, useRouter, useSegments } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AppProvider, useApp } from "../src/context/AppContext";

function RootNavigator() {
  const { token, loading } = useApp();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    const inTabs = segments[0] === "(tabs)";
    if (!loading && !token && inTabs) router.replace("/sign-in");
    if (!loading && token && segments[0] === "sign-in") router.replace("/(tabs)/tasks");
  }, [loading, token, segments, router]);

  if (loading) {
    return <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#0b1020" }}><ActivityIndicator color="#a78bfa" /></View>;
  }
  return <Slot />;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <RootNavigator />
      </AppProvider>
    </SafeAreaProvider>
  );
}
