import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ServiceWorkerRegister } from "./service-worker-register";

export const metadata: Metadata = {
  title: "Nisarga — Your network, naturally connected",
  description: "A connected business identity and relationship workspace.",
  applicationName: "Nisarga",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = { themeColor: "#090D0B", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><ServiceWorkerRegister />{children}</body></html>;
}
