import type { Metadata } from "next";
import "@fontsource-variable/dm-sans";
import "@fontsource/spectral/latin-400.css";
import "@fontsource/spectral/latin-400-italic.css";
import "@fontsource/spectral/latin-500.css";
import "./globals.css";
import "./booking.css";
import "./discovery.css";

export const metadata: Metadata = {
  title: "MedBook | Care workspace",
  description:
    "Find a doctor in Zimbabwe, compare consultation fees and book a clinic visit.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
