-- Only the verified Google identity in the current session can select a workspace.
create or replace function public.tempo_space(workspace uuid, expected bigint default null, content jsonb default null)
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
  -- Avoid transferring the full workspace on unchanged background checks.
  select revision, case when content is null and revision is distinct from expected then payload end
    into current_revision, snapshot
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
