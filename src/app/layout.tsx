import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TruthScan | ESG Disclosure Intelligence",
  description: "Evidence-led BRSR disclosure analysis across Environmental, Social and Governance topics."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
