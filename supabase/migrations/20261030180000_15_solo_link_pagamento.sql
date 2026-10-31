-- MicioShop · 15 · Si paga solo con il link di pagamento, in anticipo: niente contanti, POS o carta alla consegna.
-- Vale per sito, ordini telefonici e abbonamenti. La merce parte solo quando l'ordine risulta pagato.
update public.settings set data = (data - 'pagamentoAllaConsegna') where id = 1;

do $do$
declare d text;
begin
  d := pg_get_functiondef('public._make_order'::regproc);
  if position('v_pay text := ''link_pagamento'';' in d) = 0 then
    if position('v_pay text := coalesce(p->>''payment'', ''link_pagamento'');' in d) = 0 then raise exception '_make_order: riga del pagamento non trovata'; end if;
    execute replace(d, 'v_pay text := coalesce(p->>''payment'', ''link_pagamento'');', 'v_pay text := ''link_pagamento'';');
  end if;
  d := pg_get_functiondef('public.place_order(jsonb)'::regprocedure);
  if position('coalesce(p->>''payment'', ''link_pagamento''),' in d) > 0 then
    execute replace(d, 'coalesce(p->>''payment'', ''link_pagamento''),', '''link_pagamento'',');
  end if;
end $do$;
