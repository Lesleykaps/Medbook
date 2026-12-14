import type { Metadata, Viewport } from "next";
import { OfflineNotice } from "@/components/ui/offline-notice";
import "./tokens.css";
import "./globals.css";
import "./booking.css";
import "./discovery.css";
import "./foundations.css";
import "./marketplace.css";
import "./patient-portal.css";
import "./modern-care.css";
import "./(v2-auth)/auth.css";

const shareHost =
  process.env.VERCEL_ENV === "production"
    ? (process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL)
    : process.env.VERCEL_URL;
export const metadata: Metadata = {
  metadataBase: new URL(
    shareHost ? "https://" + shareHost : "http://localhost:3000",
  ),
  title: "MedBook Zimbabwe",
  applicationName: "MedBook",
  robots: { index: process.env.VERCEL_ENV === "production" && process.env.MEDBOOK_V2_CRAWLABLE === "1",
    follow: process.env.VERCEL_ENV === "production" && process.env.MEDBOOK_V2_CRAWLABLE === "1" },
  description:
    "Find verified independent healthcare practitioners and manage appointments with MedBook Zimbabwe.",
  icons: {
    icon: [
      { url: "/brand/mark.svg", type: "image/svg+xml" },
      { url: "/brand/icon-32.png", sizes: "32x32" },
    ],
    apple: "/brand/icon-192.png",
  },
  manifest: "/manifest.webmanifest",
};
export const viewport: Viewport = {
  themeColor: "#103D35",
  colorScheme: "light",
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-ZW">
      <body className="antialiased">
        <OfflineNotice />
        <a className="ui-skip" href="#main-content">Skip to main content</a>
        {children}
      </body>
    </html>
  );
}
