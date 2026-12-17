create schema if not exists tempo_private;
revoke all on schema tempo_private from public, anon, authenticated;

create table tempo_private.invites (
  email text primary key check (email = lower(trim(email)))
);
create table tempo_private.versions (
  owner uuid not null references auth.users(id) on delete cascade,
  revision bigint not null,
  saved_at timestamptz not null default now(),
  payload jsonb not null check (
    jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 4194304
  ),
  primary key (owner, revision)
);
alter table tempo_private.invites enable row level security;
alter table tempo_private.versions enable row level security;
revoke all on all tables in schema tempo_private from public, anon, authenticated;

-- Only the verified Google identity in the current session can select a workspace.
create function public.tempo_space(workspace uuid, expected bigint default null, content jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  account uuid := auth.uid();
  google_id text;
  current_revision bigint;
  snapshot jsonb;
begin
  select i.provider_id into google_id
  from auth.identities i
  join tempo_private.invites a on a.email = lower(i.identity_data->>'email')
  where i.user_id = account and i.provider = 'google'
    and i.identity_data->>'email_verified' = 'true'
    and auth.jwt()->'app_metadata'->>'provider' = 'google';
  if google_id is null or workspace is distinct from account then
    raise insufficient_privilege using message = 'Compte non autorisé';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(account::text, 0));
  select revision, payload into current_revision, snapshot
    from tempo_private.versions where owner = account order by revision desc limit 1;
  current_revision := coalesce(current_revision, 0);
  if content is not null then
    if expected is distinct from current_revision then
      raise exception using errcode = 'PT409', message = 'Version modifiée';
    end if;
    current_revision := current_revision + 1;
    insert into tempo_private.versions(owner, revision, payload)
      values (account, current_revision, content);
    delete from tempo_private.versions where owner = account and revision <= current_revision - 10;
    snapshot := null;
  end if;
  return jsonb_build_object('owner', account, 'sub', google_id,
    'revision', current_revision, 'payload', snapshot);
end;
$$;
revoke all on function public.tempo_space(uuid,bigint,jsonb) from public, anon;
grant execute on function public.tempo_space(uuid,bigint,jsonb) to authenticated;
