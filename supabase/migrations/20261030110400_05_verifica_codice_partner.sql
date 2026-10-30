-- MicioShop · 05 · Verifica di un codice partner dal carrello (mostra lo sconto prima della conferma)
create or replace function public.coupon_info(p_code text, p_phone text default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c public.coupons;
begin
  select * into c from public.coupons where code = upper(trim(coalesce(p_code, ''))) and active;
  if not found then raise exception 'Codice sconto non valido'; end if;
  if c.first_order_only and nullif(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), '') is not null
     and exists (select 1 from public.orders o where regexp_replace(o.phone, '\D', '', 'g') = regexp_replace(p_phone, '\D', '', 'g') and o.status <> 'annullato') then
    raise exception 'Il codice % vale solo per il primo ordine', c.code;
  end if;
  return jsonb_build_object('code', c.code, 'percent', c.percent, 'first_order_only', c.first_order_only);
end $$;
revoke execute on function public.coupon_info(text, text) from public;
grant execute on function public.coupon_info(text, text) to anon, authenticated;
