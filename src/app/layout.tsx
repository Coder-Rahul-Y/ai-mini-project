import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Neuroevolution Creatures",
  description:
    "Evolving virtual creatures with neural networks and a genetic algorithm, simulated in planck.js.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900">{children}</body>
    </html>
  );
}