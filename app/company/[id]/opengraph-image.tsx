import { ImageResponse } from "next/og";
import { getServerSupabase } from "@/lib/supabase-server";

export const revalidate = 3600;
export const alt = "Company prestige on TierBoard";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

type Tier = "S" | "A" | "B" | "C" | "D" | "F";

// Mirrors lib/tier.ts (kept inline: Satori-safe, no client imports).
function tierFor(rank: number): Tier {
  if (rank <= 20) return "S";
  if (rank <= 50) return "A";
  if (rank <= 100) return "B";
  if (rank <= 200) return "C";
  return "D";
}

// Hex equivalents of the OKLCH finishes in components/TierEmblem.tsx.
const FINISH: Record<Tier, { top: string; bottom: string; fg: string }> = {
  S: { top: "#fde4e4", bottom: "#f0a2a2", fg: "#6b2326" },
  A: { top: "#fdeccb", bottom: "#e9b766", fg: "#5e3d06" },
  B: { top: "#e4e6fd", bottom: "#9ea6ea", fg: "#262c6b" },
  C: { top: "#dcf1e6", bottom: "#85c7a6", fg: "#14462e" },
  D: { top: "#e9edf1", bottom: "#b3bcc6", fg: "#2f3a45" },
  F: { top: "#ececec", bottom: "#b5b5b5", fg: "#333333" },
};

interface Data {
  name: string;
  elo: number;
  rank: number | null;
  stage: string | null;
  hq: string | null;
  sectors: string[];
}

async function loadCompany(id: string): Promise<Data | null> {
  const supabase = getServerSupabase();
  if (!supabase) return null;
  try {
    const { data: row, error } = await supabase
      .from("companies")
      .select("id, name, elo, games, stage, hq_city, company_sectors(sector_id)")
      .eq("id", id)
      .maybeSingle();
    if (error || !row) return null;

    const ranked = Number(row.games ?? 0) > 0;
    let rank: number | null = null;
    if (ranked) {
      const { count } = await supabase
        .from("companies")
        .select("id", { count: "exact", head: true })
        .gt("games", 0)
        .gt("elo", row.elo);
      rank = (count ?? 0) + 1;
    }

    const sectorIds = ((row.company_sectors ?? []) as { sector_id: string }[]).map((s) => s.sector_id);
    let labels = sectorIds;
    if (sectorIds.length) {
      const { data: secs } = await supabase.from("sectors").select("id, label").in("id", sectorIds);
      const map = new Map((secs ?? []).map((s: { id: string; label: string }) => [s.id, s.label]));
      labels = sectorIds.map((s) => map.get(s) ?? s);
    }

    return {
      name: row.name,
      elo: Math.round(Number(row.elo)),
      rank,
      stage: row.stage ?? null,
      hq: row.hq_city ?? null,
      sectors: labels.slice(0, 2),
    };
  } catch {
    return null;
  }
}

function prettify(id: string): string {
  return id
    .split("-")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await loadCompany(id);
  const name = data?.name ?? (prettify(id) || "TierBoard");
  const tier = data?.rank != null ? tierFor(data.rank) : null;
  const finish = tier ? FINISH[tier] : null;

  const pill = (label: string, key: string, strong = false) => (
    <div
      key={key}
      style={{
        display: "flex",
        padding: "10px 24px",
        marginRight: 14,
        borderRadius: 999,
        fontSize: 28,
        background: strong ? "#0f172a" : "#ffffff",
        color: strong ? "#fcfcfd" : "#334155",
        border: strong ? "1px solid #0f172a" : "1px solid rgba(15,23,42,0.14)",
      }}
    >
      {label}
    </div>
  );

  const pills: ReturnType<typeof pill>[] = [];
  if (data?.stage) pills.push(pill(data.stage, "stage", true));
  data?.sectors.forEach((s) => pills.push(pill(s, `s-${s}`)));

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
          padding: "64px 80px",
          color: "#0f172a",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 30, fontWeight: 700 }}>
          <div style={{ display: "flex" }}>TierBoard</div>
          <div style={{ display: "flex", fontSize: 26, fontWeight: 400, color: "#64748b" }}>Tech prestige, voted</div>
        </div>

        <div style={{ display: "flex", alignItems: "center" }}>
          {finish && tier ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: 200,
                height: 200,
                marginRight: 56,
                borderRadius: 46,
                fontSize: 104,
                fontWeight: 700,
                color: finish.fg,
                backgroundImage: `linear-gradient(180deg, ${finish.top}, ${finish.bottom})`,
              }}
            >
              {tier}
            </div>
          ) : null}
          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <div
              style={{
                display: "flex",
                fontSize: name.length > 18 ? 84 : 112,
                fontWeight: 700,
                letterSpacing: -4,
                lineHeight: 1.05,
              }}
            >
              {name}
            </div>
            {data ? (
              <div style={{ display: "flex", alignItems: "baseline", marginTop: 22, fontSize: 40, color: "#475569" }}>
                {data.rank != null ? (
                  <div style={{ display: "flex", marginRight: 36, color: "#0f172a", fontWeight: 700 }}>{`Rank #${data.rank}`}</div>
                ) : null}
                <div style={{ display: "flex" }}>{`Aura ${data.elo}`}</div>
              </div>
            ) : (
              <div style={{ display: "flex", marginTop: 22, fontSize: 36, color: "#475569" }}>
                Community-voted prestige ranking
              </div>
            )}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            {pills}
            {data?.hq ? (
              <div style={{ display: "flex", fontSize: 28, color: "#64748b", marginLeft: 6 }}>{`HQ ${data.hq}`}</div>
            ) : null}
          </div>
          <div style={{ display: "flex", fontSize: 26, color: "#94a3b8" }}>tierboard.xyz</div>
        </div>
      </div>
    ),
    { ...size },
  );
}
