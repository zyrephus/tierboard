-- Add rich company metadata columns and office macro_region (Issue #9)
-- Preserves company_offices.region (metro slugs used by CompanyScreen.tsx).

ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS stage text,
  ADD COLUMN IF NOT EXISTS hq_city text,
  ADD COLUMN IF NOT EXISTS founded_year integer,
  ADD COLUMN IF NOT EXISTS employee_count integer,
  ADD COLUMN IF NOT EXISTS employee_band text,
  ADD COLUMN IF NOT EXISTS valuation text,
  ADD COLUMN IF NOT EXISTS work_policy text,
  ADD COLUMN IF NOT EXISTS core_focus text[],
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS funding_summary text;

ALTER TABLE public.companies
  DROP CONSTRAINT IF EXISTS companies_stage_check,
  ADD CONSTRAINT companies_stage_check
    CHECK (stage IS NULL OR stage IN ('Public', 'Late', 'Growth', 'Early', 'Private', 'Subsidiary'));

ALTER TABLE public.companies
  DROP CONSTRAINT IF EXISTS companies_employee_band_check,
  ADD CONSTRAINT companies_employee_band_check
    CHECK (employee_band IS NULL OR employee_band IN ('<50', '50–250', '250–1k', '1k–10k', '10k+'));

ALTER TABLE public.companies
  DROP CONSTRAINT IF EXISTS companies_work_policy_check,
  ADD CONSTRAINT companies_work_policy_check
    CHECK (work_policy IS NULL OR work_policy IN ('In-Office', 'Hybrid', 'Remote'));

ALTER TABLE public.company_offices
  ADD COLUMN IF NOT EXISTS macro_region text;

ALTER TABLE public.company_offices
  DROP CONSTRAINT IF EXISTS company_offices_macro_region_check,
  ADD CONSTRAINT company_offices_macro_region_check
    CHECK (macro_region IS NULL OR macro_region IN ('North America', 'Europe', 'Asia-Pacific', 'Other'));
