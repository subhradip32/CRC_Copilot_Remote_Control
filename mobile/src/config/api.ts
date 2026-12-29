import { Platform } from "react-native";

const configuredApiUrl = process.env.EXPO_PUBLIC_API_URL;

function webHostname(): string {
  if (typeof window === "undefined" || !window.location?.hostname) return "127.0.0.1";
  return window.location.hostname === "localhost" ? "127.0.0.1" : window.location.hostname;
}

function resolveApiUrl(): string {
  if (Platform.OS === "web") {
    if (configuredApiUrl && configuredApiUrl !== "http://10.0.2.2:8000") return configuredApiUrl.replace(/\/$/, "");
    return `http://${webHostname()}:8000`;
  }
  return (configuredApiUrl || "http://10.0.2.2:8000").replace(/\/$/, "");
}

export const API_URL = resolveApiUrl();
