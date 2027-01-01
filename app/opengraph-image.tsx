import { ImageResponse } from "next/og";
import { getServerSupabase } from "@/lib/supabase-server";

export const revalidate = 3600;
export const alt = "TierBoard — Tech prestige, voted";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

async function loadStats(): Promise<{ companies: number; votes: number } | null> {
  const supabase = getServerSupabase();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.from("companies").select("votes").limit(1000);
    if (error || !data || data.length === 0) return null;
    const total = data.reduce((s: number, r: { votes: number | null }) => s + (r.votes ?? 0), 0);
    return { companies: data.length, votes: Math.round(total / 2) };
  } catch {
    return null;
  }
}

const TIERS: { t: string; top: string; bottom: string; fg: string }[] = [
  { t: "S", top: "#fde4e4", bottom: "#f0a2a2", fg: "#6b2326" },
  { t: "A", top: "#fdeccb", bottom: "#e9b766", fg: "#5e3d06" },
  { t: "B", top: "#e4e6fd", bottom: "#9ea6ea", fg: "#262c6b" },
  { t: "C", top: "#dcf1e6", bottom: "#85c7a6", fg: "#14462e" },
  { t: "D", top: "#e9edf1", bottom: "#b3bcc6", fg: "#2f3a45" },
  { t: "F", top: "#ececec", bottom: "#b5b5b5", fg: "#333333" },
];

export default async function Image() {
  const stats = await loadStats();
  const statLine = stats
    ? `${stats.companies.toLocaleString("en-US")} companies · ${stats.votes.toLocaleString("en-US")} votes and counting`
    : "Head-to-head votes · live rankings";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#fcfcfd",
          backgroundImage:
            "linear-gradient(to right, rgba(15,23,42,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(15,23,42,0.05) 1px, transparent 1px)",
          backgroundSize: "60px 60px",
          padding: "72px 80px",
          color: "#0f172a",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", fontSize: 30, fontWeight: 700, letterSpacing: -0.5 }}>
          <div style={{ display: "flex", width: 14, height: 14, borderRadius: 4, background: "#9ea6ea", marginRight: 14 }} />
          tierboard.xyz
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 168, fontWeight: 700, letterSpacing: -8, lineHeight: 1 }}>TierBoard</div>
          <div style={{ display: "flex", fontSize: 56, color: "#475569", marginTop: 20, letterSpacing: -1.5 }}>
            Tech prestige, voted
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", fontSize: 28, color: "#64748b" }}>{statLine}</div>
          <div style={{ display: "flex" }}>
            {TIERS.map((x) => (
              <div
                key={x.t}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 64,
                  height: 64,
                  marginLeft: 12,
                  borderRadius: 15,
                  fontSize: 34,
                  fontWeight: 700,
                  color: x.fg,
                  backgroundImage: `linear-gradient(180deg, ${x.top}, ${x.bottom})`,
                }}
              >
                {x.t}
              </div>
            ))}
          </div>
        </div>
      </div>
    ),
    { ...size },
  );
}
