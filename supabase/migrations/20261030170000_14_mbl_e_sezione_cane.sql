-- MicioShop · 14 · Titolare di nuovo MBL (partita IVA di Eddy) e interruttore della sezione cane
update public.settings set data = data || jsonb_build_object(
  'ragioneSociale', 'MBL di Pietro M. Pallavicino',
  'partitaIva', '02194410995',
  'sede', 'Via XX Settembre 3/5, 16121 Genova (GE)',
  'emailPrivacy', 'mblwebapp@gmail.com',
  'email', 'mblwebapp@gmail.com',
  'caneAttivo', false
) where id = 1;

-- Con la sezione cane spenta il sito non accetta prodotti per cani (lo staff sì, negli ordini telefonici).
-- Gli abbonamenti già attivi non cambiano.
do $do$
declare d text := pg_get_functiondef('public.place_order(jsonb)'::regprocedure);
  marker text := E'  if z is null then raise exception ''Il comune scelto non è tra quelli serviti''; end if;\n';
begin
  if position('caneAttivo' in d) > 0 then return; end if;
  if position(marker in d) = 0 then raise exception 'place_order: punto di inserimento non trovato'; end if;
  d := replace(d, marker, marker ||
    E'  if v_source = ''sito'' and not coalesce((s->>''caneAttivo'')::boolean, true)\n' ||
    E'     and exists (select 1 from jsonb_array_elements(p->''items'') x join public.products pr on pr.id = x->>''id'' where pr.species = ''cane'') then\n' ||
    E'    raise exception ''Per ora vendiamo solo prodotti per il gatto: togli dal carrello i prodotti per il cane'';\n' ||
    E'  end if;\n');
  execute d;
end $do$;
