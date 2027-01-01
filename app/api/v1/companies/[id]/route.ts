import { NextRequest, NextResponse } from 'next/server';
import { getServerSupabase } from '@/lib/supabase-server';
import {
  API_V1_CACHE_CONTROL,
  API_V1_CORS_HEADERS,
  apiErrorBody,
  buildCompanyDetail,
  buildRankedDataset,
  generateWeakEtag,
  isNotModified,
  isValidCompanyId,
  type RawCompanyRow,
  type RawOfficeRow,
} from '@/lib/api-v1';

const PUBLIC_COMPANY_SELECT =
  'id, name, tagline, elo, votes, wins, losses, delta_24h, games, index_se, logo_url, website_url, stage, hq_city, founded_year, employee_band, valuation, work_policy, core_focus, description, funding_summary, company_sectors(sector_id)';

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      ...API_V1_CORS_HEADERS,
      'Access-Control-Max-Age': '86400',
    },
  });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;

  if (!isValidCompanyId(id)) {
    return NextResponse.json(
      apiErrorBody(
        'invalid_parameter',
        "Parameter 'id' must match ^[a-z0-9_-]{1,80}$.",
        'id',
      ),
      {
        status: 400,
        headers: {
          ...API_V1_CORS_HEADERS,
          'Cache-Control': 'no-store',
        },
      },
    );
  }

  const supabase = getServerSupabase();
  if (!supabase) {
    return NextResponse.json(
      apiErrorBody(
        'service_unavailable',
        'Public rankings data source is currently unavailable.',
      ),
      {
        status: 503,
        headers: {
          ...API_V1_CORS_HEADERS,
          'Cache-Control': 'no-store',
        },
      },
    );
  }

  try {
    const [companiesRes, officesRes, snapshotRes] = await Promise.all([
      supabase
        .from('companies')
        .select(PUBLIC_COMPANY_SELECT)
        .order('elo', { ascending: false }),
      supabase
        .from('company_offices')
        .select('city, region, macro_region, country, is_hq')
        .eq('company_id', id)
        .order('is_hq', { ascending: false }),
      supabase
        .from('elo_snapshots')
        .select('t')
        .order('t', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    if (companiesRes.error) {
      return NextResponse.json(
        apiErrorBody('upstream_error', 'Failed to load company record.'),
        {
          status: 503,
          headers: {
            ...API_V1_CORS_HEADERS,
            'Cache-Control': 'no-store',
          },
        },
      );
    }

    const updatedAt =
      !snapshotRes.error && snapshotRes.data?.t
        ? new Date(snapshotRes.data.t as string).toISOString()
        : null;

    const dataset = buildRankedDataset(
      (companiesRes.data ?? []) as unknown as RawCompanyRow[],
    );
    const officeRows = (
      officesRes.error ? [] : (officesRes.data ?? [])
    ) as unknown as RawOfficeRow[];

    const envelope = buildCompanyDetail(id, dataset, officeRows, updatedAt);
    if (!envelope) {
      return NextResponse.json(
        apiErrorBody('not_found', `Company '${id}' was not found.`),
        {
          status: 404,
          headers: {
            ...API_V1_CORS_HEADERS,
            'Cache-Control': 'no-store',
          },
        },
      );
    }

    const etag = generateWeakEtag(envelope);
    const responseHeaders: Record<string, string> = {
      ...API_V1_CORS_HEADERS,
      'Cache-Control': API_V1_CACHE_CONTROL,
      ETag: etag,
    };

    if (isNotModified(req.headers.get('if-none-match'), etag)) {
      return new NextResponse(null, {
        status: 304,
        headers: responseHeaders,
      });
    }

    return NextResponse.json(envelope, {
      status: 200,
      headers: responseHeaders,
    });
  } catch {
    return NextResponse.json(
      apiErrorBody('upstream_error', 'Failed to load company record.'),
      {
        status: 503,
        headers: {
          ...API_V1_CORS_HEADERS,
          'Cache-Control': 'no-store',
        },
      },
    );
  }
}
