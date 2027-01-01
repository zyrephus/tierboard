import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Prestige Chart",
  description: "Compare tech companies on TierBoard's historical prestige chart and see how community-voted rankings move over time.",
  alternates: { canonical: "/chart" },
};

export default function ChartLayout({ children }: { children: React.ReactNode }) {
  return children;
}
