-- 22 · Felpe: tolta la personalizzazione con la foto del cliente (si vendono solo le grafiche del negozio)
-- Le colonne per le foto restano per lo storico; il server rifiuta righe senza grafica e lo spazio "felpe-clienti" non accetta più caricamenti.

create or replace function private._felpe_line(it jsonb, c jsonb, p_check boolean default true) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare m public.apparel_models; d public.designs; col jsonb; v_size text := btrim(coalesce(it->>'size', '')); q int; unit int; v int;
begin
  select * into m from public.apparel_models where id = nullif(it->>'model_id', '')::uuid and active;
  if not found then raise exception 'Modello di felpa non disponibile'; end if;
  select x into col from jsonb_array_elements(m.colors) x where x->>'name' = it->>'color' limit 1;
  if col is null then raise exception 'Colore non disponibile per %', m.name; end if;
  if not (v_size = any(m.sizes)) or (col->'variants'->>v_size) is null then raise exception 'Taglia % non disponibile in %', v_size, col->>'name'; end if;
  v := (col->'variants'->>v_size)::int;
  begin q := (it->>'qty')::int; exception when others then q := null; end;
  if q is null or q < 1 or q > 10 then raise exception 'Quantità non valida'; end if;
  if nullif(it->>'design_id', '') is null then raise exception 'Scegli una delle nostre grafiche'; end if;
  select * into d from public.designs where id = (it->>'design_id')::uuid and active;
  if not found then raise exception 'Grafica non più disponibile'; end if;
  unit := m.price_cents + d.extra_cents;
  return jsonb_build_object('model_id', m.id, 'design_id', d.id, 'title', m.name || ' · ' || d.title, 'color', col->>'name', 'size', v_size, 'variant_id', v, 'qty', q, 'unit_cents', unit);
end $$;

alter policy "clienti caricano foto felpa" on storage.objects with check (false);
update public.settings set data = jsonb_set(data, '{felpe}', (data->'felpe') - 'personalizzazioneCent' - 'minPx') where id = 1 and data ? 'felpe';
