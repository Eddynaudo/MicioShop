-- MicioShop · 16 · Niente diete veterinarie: si eliminano i 5 prodotti segnaposto (mai ordinati) e la categoria.
delete from public.products p where p.category = 'dieta'
  and not exists (select 1 from public.order_items oi where oi.product_id = p.id);
update public.products set category = 'secco', available = false where category = 'dieta'; -- solo se qualcuno fosse già stato ordinato
alter table public.products drop constraint if exists products_category_check;
alter table public.products add constraint products_category_check check (category in ('umido','secco','lettiera','snack','accessori'));
