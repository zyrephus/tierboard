import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Leaderboard",
  description: "The full TierBoard leaderboard: every tech company ranked by community-voted prestige, with live ELO, tiers and 24h movement.",
  alternates: { canonical: "/board" },
};

export default function BoardLayout({ children }: { children: React.ReactNode }) {
  return children;
}
