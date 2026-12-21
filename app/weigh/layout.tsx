import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Log weight · Family Planner",
  description: "Quick weigh-in entry for the family planner.",
  appleWebApp: { capable: true, title: "Weigh-in" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function WeighLayout({ children }: { children: React.ReactNode }) {
  return children;
}
