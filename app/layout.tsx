import type { Metadata } from "next";
import { Plus_Jakarta_Sans, Inter } from "next/font/google";
import "./globals.css";

const display = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const sans = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "MedBook Zimbabwe — Book trusted doctors in seconds",
  description:
    "MedBook Zimbabwe makes it effortless to find verified doctors, view real-time availability and book appointments with EcoCash, OneMoney or cash.",
  metadataBase: new URL("https://medbook.zw"),
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} dark`}>
      <body className="font-sans bg-bg text-foreground antialiased">
        {children}
      </body>
    </html>
  );
}
