begin;
create or replace function public.valid_slot(x jsonb) returns boolean language sql immutable set search_path='' as $$
 select coalesce(jsonb_typeof(x)='object' and (x->>'date')::date>=date '2027-01-01'
 and x->>'time' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
 and (x->>'duration')::integer between 1 and 1440 and (x->>'n')::integer>=0
 and length(trim(x->>'teacher')) between 2 and 60 and length(trim(x->>'name'))>0
 and jsonb_typeof(x->'weekly')='boolean' and jsonb_typeof(x->'stop')='boolean',false)
$$;

alter table public.invitations drop constraint invitations_teacher_check;
alter table public.invitations add column email text, add column expires timestamptz;
create unique index invite_email on public.invitations(email) where claimed is null;
alter table public.profiles add column administrator boolean not null default false;
create unique index one_admin on public.profiles(administrator) where administrator;
update public.profiles set administrator=true where id in (select id from auth.users where lower(email)='smrdmitriy@gmail.com');
alter table public.user_settings add column prefs jsonb not null default '{}'
 check(jsonb_typeof(prefs)='object' and octet_length(prefs::text)<500000);
grant update(prefs) on public.user_settings to authenticated;
create table public.connections(a uuid references public.profiles,b uuid references public.profiles,primary key(a,b),check(a<b));
alter table public.connections enable row level security;
revoke all on public.connections from public,anon,authenticated;
create function public.is_admin() returns boolean language sql stable security definer set search_path='' as $$
 select public.allowed() and exists(select from public.profiles where id=auth.uid() and administrator)
$$;
create function public.can_view(who uuid) returns boolean language sql stable security definer set search_path='' as $$
 select public.allowed() and (who=auth.uid() or exists(select from public.connections where a=least(who,auth.uid()) and b=greatest(who,auth.uid())))
$$;
drop policy teachers on public.profiles;
create policy team on public.profiles for select to authenticated using(public.is_admin() or public.can_view(id));
grant select on public.connections to authenticated;
create policy manage on public.connections for select to authenticated using(public.is_admin());

create or replace function public.claim_invite() returns trigger language plpgsql security definer set search_path='' as $$
declare address text:=lower(new.email); label text:=trim(new.raw_user_meta_data->>'teacher');
begin
 if address is null or label is null or length(label) not between 2 and 60 then raise exception 'Проверьте имя и почту'; end if;
 if address='smrdmitriy@gmail.com' and not exists(select from public.profiles where administrator) then
 insert into public.invitations(teacher,digest,claimed,email) values(label,sha256(convert_to(gen_random_uuid()::text,'UTF8')),new.id,address);
 else
 update public.invitations set claimed=new.id,teacher=label where email=address and expires>now() and claimed is null
 and digest=sha256(convert_to(new.raw_user_meta_data->>'invite','UTF8'));
 if not found then raise exception 'Недействительное приглашение'; end if;
 end if;
 new.raw_user_meta_data=new.raw_user_meta_data-'invite';
 return new;
end $$;
create or replace function public.add_teacher() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.profiles(id,teacher,administrator) select new.id,teacher,lower(new.email)='smrdmitriy@gmail.com' and not exists(select from public.profiles where administrator) from public.invitations where claimed=new.id;
 insert into public.user_settings(id) values(new.id);
 update public.diary_revision set revision=revision+1;
 return new;
end $$;
create function public.issue_code(address text) returns text language plpgsql security definer set search_path='' as $$
declare token text:=replace(gen_random_uuid()::text,'-','');
begin
 address:=lower(trim(address));
 if not public.is_admin() or address is null or address !~ '^[^ @]+@[^ @]+[.][^ @]+$' or exists(select from auth.users where lower(email)=address) then raise exception 'Проверьте адрес и права'; end if;
 delete from public.invitations where email=address and claimed is null;
 insert into public.invitations(teacher,digest,email,expires) values(gen_random_uuid()::text,sha256(convert_to(token,'UTF8')),address,now()+interval '7 days');
 return token;
end $$;
create function public.connect_teachers(x uuid,y uuid,enabled boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_admin() or x=y then raise exception 'Нет доступа'; end if;
 if enabled then insert into public.connections values(least(x,y),greatest(x,y)) on conflict do nothing;
 else delete from public.connections where a=least(x,y) and b=greatest(x,y); end if;
 update public.diary_revision set revision=revision+1;
end $$;

alter table public.students add column owner uuid references public.profiles default auth.uid();
alter table public.lesson_series add column owner uuid references public.profiles default auth.uid();
update public.lesson_series s set owner=(select p.id from public.lesson_series_versions v join public.profiles p on p.teacher=v.payload->>'teacher' where v.series=s.id order by revision desc limit 1);
update public.students s set owner=coalesce((select l.owner from public.lesson_series_versions v join public.lesson_series l on l.id=v.series where v.student=s.id order by revision desc limit 1),(select id from public.profiles order by administrator desc,id limit 1));
alter table public.students alter column owner set not null;
alter table public.lesson_series alter column owner set not null;
revoke select on public.students,public.lesson_series,public.lesson_series_versions,public.lesson_occurrences from authenticated;
create or replace function public.diary() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('revision',revision,
 'prefs',(select prefs from public.user_settings where id=auth.uid()),'admin',public.is_admin(),
 'students',coalesce((select jsonb_agg(to_jsonb(s)-'owner') from public.students s where owner=auth.uid()),'[]'),
 'teachers',(select jsonb_agg(teacher order by teacher) from public.profiles where public.can_view(id) and active),
 'versions',coalesce((select jsonb_agg(case when l.owner=auth.uid() then v.payload else v.payload-'note' end order by v.revision) from public.lesson_series_versions v join public.lesson_series l on l.id=v.series where public.can_view(l.owner)),'[]'),
 'marks',coalesce((select jsonb_agg(case when l.owner=auth.uid() then m.payload else m.payload-'note' end) from public.lesson_occurrences m join public.lesson_series l on l.id=m.series where public.can_view(l.owner)),'[]'))
 from public.diary_revision where public.allowed()
$$;
alter function public.save_diary(bigint,jsonb,jsonb,jsonb) rename to apply_changes;
revoke all on function public.apply_changes(bigint,jsonb,jsonb,jsonb) from public,anon,authenticated;
create function public.save_diary(expected bigint,people jsonb,template jsonb,records jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare item jsonb; me text;
begin
 if not public.allowed() then raise exception 'Нет доступа'; end if;
 select teacher into me from public.profiles where id=auth.uid();
 perform 1 from public.diary_revision for update;
 for item in select jsonb_array_elements(people) loop
 if exists(select from public.students where id=(item->>'id')::uuid and owner<>auth.uid()) then raise exception 'Чужой ученик';end if;
 end loop;
 for item in select jsonb_array_elements(records) union all select template where template is not null loop
 if item->>'teacher' is distinct from me
 or exists(select from public.students where id=(item->>'student')::uuid and owner<>auth.uid())
 or exists(select from public.lesson_series where id=(item->>'series')::uuid and owner<>auth.uid()) then raise exception 'Нет доступа'; end if;
 end loop;
 return public.apply_changes(expected,people,template,records);
end $$;
revoke all on function public.save_diary(bigint,jsonb,jsonb,jsonb),public.is_admin(),public.can_view(uuid),public.issue_code(text),public.connect_teachers(uuid,uuid,boolean) from public,anon;
grant execute on function public.save_diary(bigint,jsonb,jsonb,jsonb),public.is_admin(),public.can_view(uuid),public.issue_code(text),public.connect_teachers(uuid,uuid,boolean) to authenticated;
create function public.preferences(expected bigint,settings jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not public.allowed() then raise exception 'Нет доступа'; end if;
 update public.diary_revision set revision=revision+1 where revision=expected;
 if not found then raise exception 'conflict';end if;
 update public.user_settings set prefs=settings where id=auth.uid();
 return public.diary();
end $$;
revoke all on function public.preferences(bigint,jsonb) from public,anon;
grant execute on function public.preferences(bigint,jsonb) to authenticated;
commit;
