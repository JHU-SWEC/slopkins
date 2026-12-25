import type { ExpoConfig } from "expo/config";

/**
 * The app's name and ids live only here, so a rename is one edit. The bundle
 * id can't change once a build has been sent to Apple.
 */
const NAME = "Slopkins";
const BUNDLE_ID = "com.slopkins.app";

// Set per profile in eas.json. Each variant installs beside the others, so a
// tester's phone can hold the store app and a preview at once.
type Variant = "development" | "preview" | "production";
const variant = (process.env.APP_VARIANT ?? "development") as Variant;
const suffix: Record<Variant, { name: string; id: string }> = {
  development: { name: " (dev)", id: ".dev" },
  preview: { name: " (preview)", id: ".preview" },
  production: { name: "", id: "" },
};

// The EAS project, made by `npx eas-cli init`. Needed for push and over-the-air updates.
const projectId = process.env.EAS_PROJECT_ID;

// The website's links open in the app (app/+native-intent.ts). The site has to
// name this app back: app/.well-known/apple-app-site-association.
const site = process.env.EXPO_PUBLIC_SITE_URL ?? "";
const associatedDomains = site.startsWith("https://") ? [`applinks:${new URL(site).host}`] : [];

const config: ExpoConfig = {
  name: NAME + suffix[variant].name,
  slug: "slopkins",
  scheme: "slopkins",
  version: "1.0.0",
  platforms: ["ios"],
  orientation: "portrait",
  userInterfaceStyle: "automatic",
  icon: "./assets/icon.png",
  backgroundColor: "#faf9f7",
  ios: {
    bundleIdentifier: BUNDLE_ID + suffix[variant].id,
    supportsTablet: false,
    usesAppleSignIn: true,
    associatedDomains,
    config: { usesNonExemptEncryption: false },
  },
  // A new native build gets its own update channel, so an over-the-air update
  // never lands on a build it wasn't made for.
  runtimeVersion: { policy: "fingerprint" },
  updates: projectId ? { url: `https://u.expo.dev/${projectId}` } : { enabled: false },
  extra: projectId ? { eas: { projectId } } : {},
  plugins: [
    "expo-router",
    "expo-apple-authentication",
    ["expo-secure-store", { faceIDPermission: false }],
    "expo-web-browser",
    ["expo-notifications", { mode: variant === "development" ? "development" : "production" }],
    ["expo-splash-screen", {
      image: "./assets/logo.png",
      imageWidth: 180,
      backgroundColor: "#faf9f7",
      dark: { image: "./assets/logo-dark.png", backgroundColor: "#0d1117" },
    }],
    ["expo-image-picker", {
      // Choosing a photo uses the system picker, which needs no permission.
      photosPermission: false,
      microphonePermission: false,
      cameraPermission: "Slopkins uses the camera to take a photo of your plate for your post.",
    }],
  ],
};

export default config;
