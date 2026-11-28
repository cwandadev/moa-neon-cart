-- UNDO of 000028 (contact-to-buy products). Run in the Supabase SQL editor, AFTER the code has been put back. Safe to run twice.
-- Contact-to-buy products are ARCHIVED first (hidden, not deleted), so none of them suddenly becomes buyable.
-- You can restore one from Admin > Products. Which store each one pointed to is forgotten.

begin;

do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'products' and column_name = 'contact_only') then
    execute 'update public.products set archived_at = coalesce(archived_at, now()) where contact_only';
  end if;
end $$;

drop trigger if exists block_contact_order on public.order_items;
drop trigger if exists contact_product_store on public.products;
drop function if exists public.trg_block_contact_order();
drop function if exists public.trg_contact_product_store();
drop function if exists public.product_contact(text);

-- The shop order function, exactly as migration 000022 made it.
create or replace function public.catalog_products(
  p_search     text    default null,
  p_categories text[]  default null,
  p_min_price  int     default null,
  p_max_price  int     default null,
  p_in_stock   boolean default false,
  p_min_rating numeric default null,
  p_sort       text    default 'smart',
  p_limit      int     default 12,
  p_offset     int     default 0
) returns jsonb
language sql stable security definer set search_path = public as $$
  with base as (
    select
      p.*,
      c.name as category_name,
      (select count(*) from wishlist_items w where w.product_id = p.id) as wishlist_count,
      (select coalesce(sum(oi.qty), 0) from order_items oi where oi.product_id = p.id) as order_count,
      -- what counts for the smart order: paid, not cancelled, and recent activity worth more than old (half-life 30 days)
      (select coalesce(sum(oi.qty * power(0.5, greatest(0, extract(epoch from (now() - coalesce(o.paid_at, o.created_at)))) / 86400.0 / 30.0)), 0)
         from order_items oi join orders o on o.id = oi.order_id
        where oi.product_id = p.id and o.payment_status = 'paid' and o.fulfilment_status <> 'cancelled') as bought_recent,
      (select coalesce(sum(power(0.5, greatest(0, extract(epoch from (now() - w.created_at))) / 86400.0 / 30.0)), 0)
         from wishlist_items w where w.product_id = p.id) as wished_recent
    from products p
    join categories c on c.id = p.category_id
    where p.archived_at is null
      and (p_search is null or p_search = ''
           or p.name ilike '%' || p_search || '%'
           or c.name ilike '%' || p_search || '%'
           or array_to_string(p.tags, ' ') ilike '%' || p_search || '%')
      and (p_categories is null or cardinality(p_categories) = 0 or c.name = any (p_categories))
      and (p_min_price is null or p.price >= p_min_price)
      and (p_max_price is null or p.price <= p_max_price)
      and (not coalesce(p_in_stock, false) or p.stock > 0)
      and (p_min_rating is null or p.rating >= p_min_rating)
  ),
  scored as (
    select b.*,
      round((b.bought_recent * 3 + b.wished_recent * 1.6)::numeric, 3) as smart_score,
      (b.stock > 0 and b.created_at > now() - interval '14 days') as is_new
    from base b
  ),
  ranked as (
    select s.*,
      row_number() over (order by (s.stock > 0) desc, s.smart_score desc, s.created_at desc, s.id) as pop_rank,
      case when s.is_new then row_number() over (partition by s.is_new order by s.created_at desc, s.id) end as new_rank
    from scored s
  ),
  keyed as (
    -- a new product takes every fourth place (the 4th, 8th, 12th ...), unless it has already earned a better one;
    -- sold-out products go after everything else
    select r.*,
      case when r.stock > 0 then least(r.pop_rank::numeric, coalesce(r.new_rank * 4 - 0.5, 1e9)) else 1e6 + r.pop_rank end as smart_key
    from ranked r
  ),
  page as (
    select *
    from keyed
    order by
      case p_sort
        when 'price-asc'  then price::numeric
        when 'price-desc' then -price::numeric
        when 'rating'     then -rating::numeric
        when 'new'        then -(extract(epoch from created_at))::numeric
        else smart_key
      end asc,
      created_at desc, id
    limit least(greatest(coalesce(p_limit, 12), 1), 100)
    offset greatest(coalesce(p_offset, 0), 0)
  )
  select jsonb_build_object(
    'total', (select count(*) from base),
    'items', coalesce(
      (
        select jsonb_agg(to_jsonb(x) - 'bought_recent' - 'wished_recent' - 'pop_rank' - 'new_rank' - 'smart_key' - 'is_new' order by
          case p_sort
            when 'price-asc'  then x.price::numeric
            when 'price-desc' then -x.price::numeric
            when 'rating'     then -x.rating::numeric
            when 'new'        then -(extract(epoch from x.created_at))::numeric
            else x.smart_key
          end asc,
          x.created_at desc, x.id)
        from page x
      ),
      '[]'::jsonb
    )
  )
$$;
revoke all on function public.catalog_products(text, text[], int, int, boolean, numeric, text, int, int) from public, anon, authenticated;
grant execute on function public.catalog_products(text, text[], int, int, boolean, numeric, text, int, int) to anon, authenticated, service_role;

alter table public.products
  drop column if exists contact_only,
  drop column if exists contact_store_id;

notify pgrst, 'reload schema';
commit;
