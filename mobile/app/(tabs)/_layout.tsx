import { Tabs } from "expo-router";

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: "#0b1020" },
        headerTintColor: "#fff",
        tabBarStyle: { backgroundColor: "#151b2e", borderTopColor: "#29304a" },
        tabBarActiveTintColor: "#a78bfa",
        tabBarInactiveTintColor: "#7f89a7",
      }}
    >
      <Tabs.Screen name="tasks" options={{ title: "Tasks", tabBarLabel: "Tasks" }} />
      <Tabs.Screen name="approvals" options={{ title: "Approvals", tabBarLabel: "Approvals" }} />
      <Tabs.Screen name="workspaces" options={{ title: "Workspaces", tabBarLabel: "Workspaces" }} />
    </Tabs>
  );
}
