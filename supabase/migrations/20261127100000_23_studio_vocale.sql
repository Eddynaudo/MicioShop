-- 23 · Studio vocale privato («Timbro»): voci clonate con consenso registrato, testo → voce e voce → voce
-- · il sito diventa un'app privata: tutto dietro l'accesso dello staff (tecnico/titolare)
-- · il motore vocale è ElevenLabs, raggiunto solo dalla funzione server "voce" (chiave ELEVENLABS_API_KEY nei Secrets)
-- · ogni voce nasce da una registrazione guidata e da un consenso letto a voce dalla persona; senza consenso non si clona
-- · il negozio di felpe è stato tolto dal sito (ramo git «negozio-felpe»); le tabelle storiche restano

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('voci', 'voci', false, 31457280, array['audio/wav','audio/x-wav','audio/wave','audio/mpeg','audio/mp4','audio/webm'])
on conflict (id) do nothing;
create policy "staff carica audio voci" on storage.objects for insert to authenticated with check (bucket_id = 'voci' and public.is_manager());
create policy "staff ascolta audio voci" on storage.objects for select to authenticated using (bucket_id = 'voci' and public.is_manager());

create table if not exists public.voices (
  id uuid primary key default gen_random_uuid(),
  owner uuid references public.profiles(id) default auth.uid(),
  name text not null,                          -- nome della voce nell'app
  person_name text not null,                   -- la persona a cui appartiene la voce
  is_mine boolean not null default true,
  consent_text text not null,                  -- la frase che la persona ha letto
  consent_path text,                           -- registrazione del consenso (bucket privato "voci")
  consent_transcript text,                     -- cosa ha capito la trascrizione automatica
  consent_verified boolean,                    -- true = la frase di consenso è stata riconosciuta
  consent_at timestamptz,
  sample_paths text[] not null default '{}',
  sample_seconds int not null default 0,
  eleven_voice_id text,
  status text not null default 'bozza' check (status in ('bozza','in_clonazione','pronta','errore','eliminata')),
  error text,
  settings jsonb not null default '{}',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.voice_clips (
  id uuid primary key default gen_random_uuid(),
  voice_id uuid not null references public.voices(id),
  kind text not null check (kind in ('tts','sts')),
  title text,
  text text,
  source_path text,
  audio_path text not null,
  model text, settings jsonb, chars int not null default 0,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists voice_clips_created_idx on public.voice_clips (created_at desc);
create table if not exists public.voice_events (
  id bigserial primary key,
  voice_id uuid references public.voices(id),
  kind text not null, detail jsonb,
  actor jsonb not null default public.actor(), at timestamptz not null default now()
);

alter table public.voices enable row level security;
alter table public.voice_clips enable row level security;
alter table public.voice_events enable row level security;
create policy "staff legge" on public.voices for select to authenticated using (public.is_manager());
create policy "staff legge" on public.voice_clips for select to authenticated using (public.is_manager());
create policy "staff rinomina" on public.voice_clips for update to authenticated using (public.is_manager()) with check (public.is_manager());
create policy "staff legge" on public.voice_events for select to authenticated using (public.is_manager());
create trigger voices_touch before update on public.voices for each row execute function public.touch_updated();
create trigger voices_no_delete before delete on public.voices for each row execute function public.gift_no_delete();
create trigger voice_events_no_delete before delete on public.voice_events for each row execute function public.gift_no_delete();
create trigger voice_events_locked before update on public.voice_events for each row execute function public.events_locked_g();

-- ===== funzioni dello staff =====
create or replace function public.voce_staff_ok() returns boolean language sql stable security definer set search_path = public as $$ select public.is_manager() $$;

-- nuova voce (bozza): il testo del consenso lo compone il server con nome e data
create or replace function public.voce_create(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare v public.voices; v_name text := public._clean_text(p->>'name', 60); v_person text := public._clean_text(p->>'person_name', 80);
  d text := to_char(now() at time zone 'Europe/Rome', 'FMDD/MM/YYYY');
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  if v_name is null then raise exception 'Dai un nome alla voce'; end if;
  if v_person is null then raise exception 'Scrivi nome e cognome della persona a cui appartiene la voce'; end if;
  insert into public.voices(name, person_name, is_mine, consent_text)
  values (v_name, v_person, coalesce((p->>'is_mine')::boolean, true),
    'Io, ' || v_person || ', acconsento che la mia voce venga registrata e clonata con l''intelligenza artificiale, per uso privato in questa applicazione. Oggi è il ' || d || '.')
  returning * into v;
  insert into public.voice_events(voice_id, kind) values (v.id, 'creata');
  return to_jsonb(v);
end $$;

-- registra i file caricati (consenso e campioni): solo percorsi dentro la cartella della voce
create or replace function public.voce_set_audio(p_voice uuid, p_consent text, p_samples text[], p_seconds int) returns void language plpgsql security definer set search_path = public as $$
declare v public.voices; x text; pre text;
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  select * into v from public.voices where id = p_voice for update;
  if not found or v.status = 'eliminata' then raise exception 'Voce non trovata'; end if;
  pre := 'v/' || v.id || '/';
  if p_consent is null or position(pre in p_consent) <> 1 or p_consent !~ '^[A-Za-z0-9_./-]+$' then raise exception 'Registrazione del consenso mancante'; end if;
  if coalesce(cardinality(p_samples), 0) < 1 or cardinality(p_samples) > 12 then raise exception 'Servono da 1 a 12 registrazioni'; end if;
  foreach x in array p_samples loop
    if position(pre in x) <> 1 or x !~ '^[A-Za-z0-9_./-]+$' then raise exception 'Percorso non valido'; end if;
    if not exists (select 1 from storage.objects where bucket_id = 'voci' and name = x) then raise exception 'Una registrazione non è stata caricata: riprova'; end if;
  end loop;
  if not exists (select 1 from storage.objects where bucket_id = 'voci' and name = p_consent) then raise exception 'Il consenso non è stato caricato: riprova'; end if;
  if coalesce(p_seconds, 0) < 30 then raise exception 'Servono almeno 30 secondi di voce (meglio 2 minuti)'; end if;
  update public.voices set consent_path = p_consent, consent_at = now(), consent_verified = null, consent_transcript = null,
    sample_paths = p_samples, sample_seconds = p_seconds, status = case when status = 'pronta' then status else 'bozza' end, error = null where id = v.id;
  insert into public.voice_events(voice_id, kind, detail) values (v.id, 'audio_caricato', jsonb_build_object('campioni', cardinality(p_samples), 'secondi', p_seconds));
end $$;

create or replace function public.voce_rename(p_voice uuid, p_name text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  if public._clean_text(p_name, 60) is null then raise exception 'Scrivi un nome'; end if;
  update public.voices set name = public._clean_text(p_name, 60) where id = p_voice and status <> 'eliminata';
end $$;

create or replace function public.voce_settings(p_voice uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  update public.voices set settings = coalesce(p, '{}') where id = p_voice and status <> 'eliminata';
end $$;

create or replace function public.voce_clip_delete(p_clip uuid) returns text language plpgsql security definer set search_path = public as $$
declare pth text;
begin
  if not public.is_manager() then raise exception 'Permesso negato'; end if;
  delete from public.voice_clips where id = p_clip returning audio_path into pth;
  return pth;
end $$;

-- ===== solo per la funzione server "voce" (ruolo service_role) =====
create or replace function public.voce_srv_get(p_voice uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then raise exception 'Permesso negato'; end if;
  return (select to_jsonb(v) from public.voices v where v.id = p_voice);
end $$;

create or replace function public.voce_srv_set(p_voice uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then raise exception 'Permesso negato'; end if;
  if p ? 'status' and p->>'status' not in ('bozza','in_clonazione','pronta','errore','eliminata') then raise exception 'Stato non valido'; end if;
  update public.voices set
    status = coalesce(p->>'status', status),
    eleven_voice_id = case when p ? 'eleven_voice_id' then p->>'eleven_voice_id' else eleven_voice_id end,
    error = case when p ? 'error' then left(p->>'error', 300) else error end,
    consent_transcript = case when p ? 'consent_transcript' then left(p->>'consent_transcript', 1000) else consent_transcript end,
    consent_verified = case when p ? 'consent_verified' then (p->>'consent_verified')::boolean else consent_verified end,
    sample_paths = case when p->>'status' = 'eliminata' then '{}' else sample_paths end,
    consent_path = case when p->>'status' = 'eliminata' then null else consent_path end
  where id = p_voice;
  insert into public.voice_events(voice_id, kind, detail) values (p_voice, coalesce(p->>'event', 'aggiornata'), p - 'consent_transcript');
end $$;

create or replace function public.voce_srv_clip(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then raise exception 'Permesso negato'; end if;
  insert into public.voice_clips(voice_id, kind, title, text, source_path, audio_path, model, settings, chars, created_by)
  values ((p->>'voice_id')::uuid, p->>'kind', left(p->>'title', 120), left(p->>'text', 6000), p->>'source_path', p->>'audio_path', p->>'model', p->'settings',
    coalesce((p->>'chars')::int, 0), nullif(p->>'created_by', '')::uuid)
  returning id into v_id;
  return v_id;
end $$;

-- il sito non è più un negozio
update public.settings set data = data || '{"businessLine":"voce"}'::jsonb where id = 1;
