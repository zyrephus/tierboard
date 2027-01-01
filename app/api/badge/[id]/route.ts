import { NextResponse } from 'next/server';
import { getServerSupabase } from '@/lib/supabase-server';
import {
  isValidCompanyId,
  parseBadgeOptions,
  renderNotFoundBadge,
  renderPrestigeBadge,
} from '@/lib/badge';

const SVG_HEADERS = {
  'Content-Type': 'image/svg+xml; charset=utf-8',
  'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
  'X-Content-Type-Options': 'nosniff',
} as const;

const NO_STORE_SVG_HEADERS = {
  'Content-Type': 'image/svg+xml; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
} as const;

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const options = parseBadgeOptions(searchParams);

  if (!isValidCompanyId(id)) {
    return new NextResponse(renderNotFoundBadge(options), {
      status: 404,
      headers: SVG_HEADERS,
    });
  }

  const supabase = getServerSupabase();
  if (!supabase) {
    return new NextResponse(renderNotFoundBadge(options), {
      status: 404,
      headers: NO_STORE_SVG_HEADERS,
    });
  }

  try {
    const { data: row, error } = await supabase
      .from('companies')
      .select('id, name, elo, games, delta_24h')
      .eq('id', id)
      .maybeSingle();

    if (error) {
      return new NextResponse(renderNotFoundBadge(options), {
        status: 503,
        headers: NO_STORE_SVG_HEADERS,
      });
    }

    if (!row) {
      return new NextResponse(renderNotFoundBadge(options), {
        status: 404,
        headers: SVG_HEADERS,
      });
    }

    const ranked = Number(row.games ?? 0) > 0;
    let rank: number | null = null;
    if (ranked) {
      const { count, error: countError } = await supabase
        .from('companies')
        .select('id', { count: 'exact', head: true })
        .gt('games', 0)
        .gt('elo', row.elo);
      if (countError || count === null) {
        return new NextResponse(renderNotFoundBadge(options), {
          status: 503,
          headers: NO_STORE_SVG_HEADERS,
        });
      }
      rank = count + 1;
    }

    const svg = renderPrestigeBadge(
      {
        id: row.id,
        name: row.name,
        elo: Math.round(Number(row.elo)),
        rank,
        delta24h: row.delta_24h != null ? Number(row.delta_24h) : null,
      },
      options,
    );

    return new NextResponse(svg, {
      status: 200,
      headers: SVG_HEADERS,
    });
  } catch {
    return new NextResponse(renderNotFoundBadge(options), {
      status: 503,
      headers: NO_STORE_SVG_HEADERS,
    });
  }
}
