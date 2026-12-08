-- Perivelle Studio — Phase 3 payment status
-- Additive migration: adds a payment_status column to commission_requests.
-- Existing orders are backfilled to 'Unpaid' by the column default.
-- Safe to re-run: the column addition is idempotent (add column if not exists).

begin;

-- Fail with a clear prerequisite message rather than partially migrating
-- an incomplete project.
do $$
begin
  if to_regclass('public.commission_requests') is null then
    raise exception 'Prerequisite missing: table public.commission_requests does not exist.';
  end if;
end;
$$;

-- Payment status per order. Plain text (no CHECK constraint) so the allowed
-- values can change later without a new migration. Allowed values:
-- 'Unpaid' (default), 'Partially paid', 'Paid', 'Refunded'.
-- Revenue is computed in the admin dashboard from quoted_price (USD):
-- total revenue sums quoted_price for 'Paid' orders, outstanding sums it
-- for 'Unpaid' orders. 'Partially paid' amounts are not split yet.
alter table public.commission_requests
  add column if not exists payment_status text not null default 'Unpaid';

commit;
