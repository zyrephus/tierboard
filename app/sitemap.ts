import type { MetadataRoute } from "next";
import { getServerSupabase } from "@/lib/supabase-server";

export const revalidate = 3600;

const BASE = "https://tierboard.xyz";

async function companyIds(): Promise<string[]> {
  const supabase = getServerSupabase();
  if (!supabase) return [];
  try {
    const { data, error } = await supabase.from("companies").select("id").order("id").limit(1000);
    if (error || !data) return [];
    return data.map((r: { id: string }) => r.id).filter(Boolean);
  } catch {
    return [];
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: BASE, lastModified: now, changeFrequency: "daily", priority: 1 },
    { url: `${BASE}/board`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${BASE}/chart`, lastModified: now, changeFrequency: "daily", priority: 0.7 },
    { url: `${BASE}/methodology`, lastModified: now, changeFrequency: "monthly", priority: 0.6 },
    { url: `${BASE}/about`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
    { url: `${BASE}/privacy`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/terms`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
  ];
  const ids = await companyIds();
  const companyRoutes: MetadataRoute.Sitemap = ids.map((id) => ({
    url: `${BASE}/company/${encodeURIComponent(id)}`,
    lastModified: now,
    changeFrequency: "daily",
    priority: 0.7,
  }));
  return [...staticRoutes, ...companyRoutes];
}
