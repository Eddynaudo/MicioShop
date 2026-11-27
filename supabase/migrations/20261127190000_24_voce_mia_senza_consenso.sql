-- 24 · La propria voce non richiede più la registrazione del consenso (l'app è privata di Eddy).
-- Per la voce di un'altra persona il consenso registrato resta obbligatorio.
create or replace function public.voce_set_audio(p_voice uuid, p_consent text, p_samples text[], p_seconds int) returns void language plpgsql security definer set search_path = public as $$
declare v public.voices; x text; pre text;
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  select * into v from public.voices where id = p_voice for update;
  if not found or v.status = 'eliminata' then raise exception 'Voce non trovata'; end if;
  pre := 'v/' || v.id || '/';
  if p_consent is null and not v.is_mine then raise exception 'Registrazione del consenso mancante'; end if;
  if p_consent is not null and (position(pre in p_consent) <> 1 or p_consent !~ '^[A-Za-z0-9_./-]+$') then raise exception 'Registrazione del consenso non valida'; end if;
  if coalesce(cardinality(p_samples), 0) < 1 or cardinality(p_samples) > 12 then raise exception 'Servono da 1 a 12 registrazioni'; end if;
  foreach x in array p_samples loop
    if position(pre in x) <> 1 or x !~ '^[A-Za-z0-9_./-]+$' then raise exception 'Percorso non valido'; end if;
    if not exists (select 1 from storage.objects where bucket_id = 'voci' and name = x) then raise exception 'Una registrazione non è stata caricata: riprova'; end if;
  end loop;
  if p_consent is not null and not exists (select 1 from storage.objects where bucket_id = 'voci' and name = p_consent) then raise exception 'Il consenso non è stato caricato: riprova'; end if;
  if coalesce(p_seconds, 0) < 30 then raise exception 'Servono almeno 30 secondi di voce (meglio 2 minuti)'; end if;
  update public.voices set consent_path = p_consent, consent_at = case when p_consent is null then null else now() end, consent_verified = null, consent_transcript = null,
    sample_paths = p_samples, sample_seconds = p_seconds, status = case when status = 'pronta' then status else 'bozza' end, error = null where id = v.id;
  insert into public.voice_events(voice_id, kind, detail) values (v.id, 'audio_caricato', jsonb_build_object('campioni', cardinality(p_samples), 'secondi', p_seconds, 'consenso', p_consent is not null));
end $$;
