import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NeVAS AI · Preventive Wellness & DecisionOS",
  description:
    "Unified 3-class XGBoost + Cost-Calibrated 2-Threshold Policy Engine for Preventive Care & Embedded Payments.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "NeVAS AI",
  },
};

export const viewport: Viewport = {
  themeColor: "#020617",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased">
        {children}
      </body>
    </html>
  );
}