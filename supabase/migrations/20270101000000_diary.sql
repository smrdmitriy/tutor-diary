begin;
create table public.invitations(
 teacher text primary key check(teacher in ('Анна','Дмитрий')),
 digest bytea not null unique, claimed uuid unique);
create table public.profiles(
 id uuid primary key references auth.users,
 teacher text unique not null references public.invitations,
 active boolean not null default true);
create table public.user_settings(
 id uuid primary key references public.profiles, dark boolean not null default false);
create table public.students(id uuid primary key,name text not null check(length(trim(name))>0),archived boolean not null);
create table public.lesson_series(id uuid primary key);
create function public.valid_slot(x jsonb) returns boolean language sql immutable set search_path='' as $$
 select coalesce(jsonb_typeof(x)='object' and (x->>'date')::date>=date '2027-01-01'
 and x->>'time' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
 and (x->>'duration')::integer between 1 and 1440 and (x->>'n')::integer>=0
 and x->>'teacher' in ('Анна','Дмитрий') and length(trim(x->>'name'))>0
 and jsonb_typeof(x->'weekly')='boolean' and jsonb_typeof(x->'stop')='boolean',false)
$$;
create table public.lesson_series_versions(
 revision bigint primary key, series uuid not null references public.lesson_series,
 student uuid not null references public.students, payload jsonb not null check(public.valid_slot(payload)));
create table public.lesson_occurrences(
 series uuid not null references public.lesson_series, n integer not null,
 student uuid not null references public.students, payload jsonb not null check(public.valid_slot(payload) and payload ? 'status' and payload->'status' in ('0','1','2')),
 primary key(series,n));
create table public.diary_revision(id boolean primary key check(id),revision bigint not null);
insert into public.diary_revision values(true,0);

create function public.claim_invite() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update public.invitations set claimed=new.id
 where teacher=new.raw_user_meta_data->>'teacher' and claimed is null
 and digest=sha256(convert_to(new.raw_user_meta_data->>'invite','UTF8'));
 if not found then raise exception 'Недействительное приглашение'; end if;
 new.raw_user_meta_data=new.raw_user_meta_data-'invite';
 return new;
end $$;
create trigger require_invite before insert on auth.users for each row execute function public.claim_invite();
create function public.add_teacher() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.profiles(id,teacher) select new.id,teacher from public.invitations where claimed=new.id;
 insert into public.user_settings(id) values(new.id);
 return new;
end $$;
create trigger create_teacher after insert on auth.users for each row execute function public.add_teacher();

create function public.allowed() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.profiles p join auth.users u on u.id=p.id
 where p.id=auth.uid() and p.active and u.email_confirmed_at is not null)
$$;
do $$
declare t text;
begin
 foreach t in array array['profiles','invitations','user_settings','students','lesson_series','lesson_series_versions','lesson_occurrences','diary_revision'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public, anon, authenticated',t);
 if t<>'invitations' then
 execute format('grant select on public.%I to authenticated',t);
 execute format('create policy teachers on public.%I for select to authenticated using (public.allowed() %s)',t,case when t='user_settings' then 'and id=auth.uid()' else '' end);
 end if;
 end loop;
end $$;
grant update(dark) on public.user_settings to authenticated;
create policy own on public.user_settings for update to authenticated using(public.allowed() and id=auth.uid());

create function public.diary() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('revision',revision,
 'students',coalesce((select jsonb_agg(s) from public.students s),'[]'),
 'versions',coalesce((select jsonb_agg(payload order by revision) from public.lesson_series_versions),'[]'),
 'marks',coalesce((select jsonb_agg(payload) from public.lesson_occurrences),'[]'))
 from public.diary_revision where public.allowed()
$$;
create function public.save_diary(expected bigint,people jsonb,template jsonb,records jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare x jsonb; rev bigint;
begin
 if not public.allowed() then raise exception 'Нет доступа'; end if;
 update public.diary_revision set revision=revision+1 where revision=expected returning revision into rev;
 if not found then raise exception 'conflict'; end if;
 for x in select jsonb_array_elements(people) loop
 insert into public.students values((x->>'id')::uuid,x->>'name',(x->>'archived')::boolean)
 on conflict(id) do update set archived=excluded.archived;
 end loop;
 if template is not null then
 insert into public.lesson_series values((template->>'series')::uuid) on conflict do nothing;
 insert into public.lesson_series_versions values(rev,(template->>'series')::uuid,(template->>'student')::uuid,template);
 delete from public.lesson_occurrences where series=(template->>'series')::uuid and n>=(template->>'n')::int and payload->>'status'='0';
 if not (template->>'stop')::boolean then
 delete from public.lesson_occurrences where series=(template->>'series')::uuid and n=(template->>'n')::int and payload->>'status'<>'1';
 end if;
 end if;
 for x in select jsonb_array_elements(records) loop
 insert into public.lesson_occurrences as prev values((x->>'series')::uuid,(x->>'n')::int,(x->>'student')::uuid,x)
 on conflict(series,n) do update set payload=excluded.payload, student=excluded.student
 where prev.payload->>'status'<>'1' or prev.payload-'status'=excluded.payload-'status';
 if not found then raise exception 'История защищена'; end if;
 end loop;
 return public.diary();
end $$;
revoke execute on function public.allowed(),public.diary(),public.save_diary(bigint,jsonb,jsonb,jsonb),public.claim_invite(),public.add_teacher() from public,anon,authenticated;
grant execute on function public.allowed(),public.diary(),public.save_diary(bigint,jsonb,jsonb,jsonb) to authenticated;
alter publication supabase_realtime add table public.diary_revision;
commit;
