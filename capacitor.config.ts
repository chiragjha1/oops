import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.oops.edu",
  appName: "oops",
  webDir: "capacitor-web",
  server: {
    url: "https://oops-sepia.vercel.app",
    cleartext: false,
    androidScheme: "https",
    allowNavigation: [
      "oops-sepia.vercel.app",
      "*.supabase.co",
      "*.r2.cloudflarestorage.com",
    ],
  },
  android: {
    backgroundColor: "#000000",
    allowMixedContent: false,
  },
};

export default config;
