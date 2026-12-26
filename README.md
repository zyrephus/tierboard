# Tierboard

[Tierboard](https://tierboard.xyz) is a community-powered ranking of companies by perceived career prestige. Visitors choose between pairs of companies, and those comparisons contribute to a shared leaderboard and company history.

## Features

- Vote in pairwise matchups, including a gauntlet that carries the winner forward, or skip to a new pair.
- Browse and filter the leaderboard by sector, explore company profiles and compare historical rankings on a chart.
- Suggest missing companies or changes to sector tags.
- See company updates through Supabase Realtime. Votes are recorded immediately; rankings are recomputed in batches, rather than after each vote.

The ranking uses a regularized Bradley–Terry model fitted to deduplicated comparisons. Its display score is called Aura; the database retains the historical `elo` column name. The production methodology describes an hourly recomputation. See the [methodology page](https://tierboard.xyz/methodology) and the ranking migration for details. Cohort options exist in the UI, but the current store uses global rankings and submits votes to the `all` cohort.

## Stack and architecture

- Next.js 16 App Router, React 19 and TypeScript; styling uses CSS and Tailwind CSS 4.
- Supabase provides Postgres, client queries, Realtime, storage and database functions. Next.js route handlers validate vote and suggestion requests; the suggestion handler uses a server-side service role. Optional Upstash Redis provides shared rate limiting, and Vercel Analytics is integrated.
- `app/` contains routes, pages and API handlers; `components/` contains the UI; `lib/` contains client state, Supabase access and ranking-related helpers. `supabase/migrations/` contains incremental database changes and `supabase/tests/database/` contains SQL tests. `public/` holds static assets.

## Local development

Use Node.js 20.9 or newer and npm. The app requires access to a compatible Supabase project with its existing schema and data. **The migrations in this repository are incremental, not a complete initial schema or seed**: they depend on existing tables, functions and scheduling configuration. Obtain a compatible development database/schema from the project maintainers before expecting voting, rankings, history or suggestions to work. Use a development project rather than production data for local changes.

1. Install dependencies:

   ```sh
   npm ci
   ```

2. Create `.env.local` in the repository root with values for the development Supabase project:

   ```dotenv
   NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_supabase_publishable_key
   SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
   VOTE_SECRET=your_vote_secret
   ```

   `VOTE_SECRET` must match the database's `app_secrets` entry named `vote_secret`. The service-role key is used by the suggestions API and must remain server-side. Never commit `.env.local` or expose server secrets to the browser.

   Optionally set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` to enable rate limiting; without both, requests are not rate limited. `IP_HASH_SALT` optionally changes the salt used for suggestion IP hashes (the default is `tierboard`).

3. Start the development server:

   ```sh
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000). The app reads company and sector data from Supabase, so a working connection and appropriate database permissions are needed for a populated board.

For a production build and local production server:

```sh
npm run build
npm start
```

The repository also includes database tests under `supabase/tests/database/`; they require a suitably configured Supabase database and its existing schema. There is no npm test or lint script currently defined.
