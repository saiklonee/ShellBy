import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Shellby",
  description: "Live coding interviews that can run any code safely.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
