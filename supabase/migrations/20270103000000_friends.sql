begin;
-- Старые связи, назначенные администратором, больше не дают доступ.
drop function public.connect_teachers(uuid,uuid,boolean);
drop policy manage on public.connections;
revoke all on public.connections from authenticated;
create table public.friendships(
 sender uuid not null references public.profiles on delete cascade,
 recipient uuid not null references public.profiles on delete cascade,
 accepted boolean not null default false,
 check(sender<>recipient),primary key(sender,recipient)
);
create unique index friendship_pair on public.friendships(least(sender,recipient),greatest(sender,recipient));
alter table public.friendships enable row level security;
revoke all on public.friendships from public,anon,authenticated;
create or replace function public.can_view(who uuid) returns boolean language sql stable security definer set search_path='' as $$
 select public.allowed() and (who=auth.uid() or exists(
 select from public.friendships where accepted and
 ((sender=auth.uid() and recipient=who) or (recipient=auth.uid() and sender=who))))
$$;

alter table public.invitations add column issuer uuid references public.profiles on delete set null;
drop index public.invite_email;
create unique index invite_by_sender on public.invitations(issuer,email) where claimed is null;
create or replace function public.issue_code(address text) returns text language plpgsql security definer set search_path='' as $$
declare token text:=replace(gen_random_uuid()::text,'-','');
begin
 address:=lower(trim(address));
 if not public.allowed() or address is null or address !~ '^[^ @]+@[^ @]+[.][^ @]+$' or exists(select from auth.users where lower(email)=address)
 then raise exception 'Проверьте адрес и права'; end if;
 insert into public.invitations(teacher,digest,email,expires,issuer)
 values(gen_random_uuid()::text,sha256(convert_to(token,'UTF8')),address,now()+interval '7 days',auth.uid())
 on conflict(issuer,email) where claimed is null do update set digest=excluded.digest,expires=excluded.expires;
 return token;
end $$;

create function public.invite_friend(address text) returns void language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
 if not public.allowed() then raise exception 'Нет доступа'; end if;
 select p.id into target from public.profiles p join auth.users u on u.id=p.id
 where p.active and u.email_confirmed_at is not null and lower(u.email)=lower(trim(address));
 if target is null or target=auth.uid() then raise exception 'Проверьте адрес'; end if;
 insert into public.friendships(sender,recipient) values(auth.uid(),target);
 update public.diary_revision set revision=revision+1;
end $$;

create function public.friend_action(other_id uuid,operation text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.allowed() then raise exception 'Нет доступа'; end if;
 if operation='accept' then
 update public.friendships set accepted=true where sender=other_id and recipient=auth.uid() and not accepted;
 elsif operation='decline' then
 delete from public.friendships where sender=other_id and recipient=auth.uid() and not accepted;
 elsif operation='cancel' then
 delete from public.friendships where sender=auth.uid() and recipient=other_id and not accepted;
 elsif operation='remove' then
 delete from public.friendships where accepted and ((sender=auth.uid() and recipient=other_id) or (recipient=auth.uid() and sender=other_id));
 else raise exception 'Неизвестная операция'; end if;
 if not found then raise exception 'Запрос устарел'; end if;
 update public.diary_revision set revision=revision+1;
end $$;

-- Личный кабинет не раскрывает адреса других пользователей по их идентификаторам.
create function public.contacts() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
 'friends',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'teacher',p.teacher,'state',
 case when f.accepted then 'friend' when f.sender=auth.uid() then 'sent' else 'received' end) order by p.teacher)
 from public.friendships f join public.profiles p on p.id=case when f.sender=auth.uid() then f.recipient else f.sender end
 where auth.uid() in(f.sender,f.recipient) and p.active),'[]'),
 'invites',coalesce((select jsonb_agg(jsonb_build_object('email',i.email,'joined',i.claimed is not null,'expired',i.expires<=now()) order by expires desc)
 from public.invitations i where i.issuer=auth.uid()),'[]'),
 'users',case when public.is_admin() then (select jsonb_agg(jsonb_build_object('id',p.id,'teacher',p.teacher,'email',u.email,'self',p.id=auth.uid()) order by p.teacher)
 from public.profiles p join auth.users u on u.id=p.id) else '[]'::jsonb end)
 where public.allowed()
$$;

-- Только цвет доступен друзьям, остальные параметры профиля остаются личными.
alter function public.diary() rename to diary_data;
revoke all on function public.diary_data() from public,anon,authenticated;
create function public.diary() returns jsonb language sql stable security definer set search_path='' as $$
 select public.diary_data() || jsonb_build_object('colors',(
 select jsonb_object_agg(p.teacher,coalesce(s.prefs->>'color','sky')) from public.profiles p join public.user_settings s on s.id=p.id
 where public.can_view(p.id))) where public.allowed()
$$;
alter table public.user_settings add constraint pastel_only check(not (prefs ? 'color') or prefs->>'color' in ('sky','rose','mint','lemon','peach','lilac','aqua','sand'));

create function public.delete_member(target uuid) returns void language plpgsql security definer set search_path='' as $$
declare label text; address text;
begin
 if not public.is_admin() or target=auth.uid() then raise exception 'Нет доступа'; end if;
 perform 1 from public.diary_revision for update;
 select p.teacher,lower(u.email) into label,address from public.profiles p join auth.users u on u.id=p.id
 where p.id=target and not p.administrator for update;
 if not found then raise exception 'Пользователь не найден';end if;
 delete from public.connections where target in(a,b);
 delete from public.lesson_occurrences where series in(select id from public.lesson_series where owner=target);
 delete from public.lesson_series_versions where series in(select id from public.lesson_series where owner=target);
 delete from public.lesson_series where owner=target;
 delete from public.students where owner=target;
 delete from public.user_settings where id=target;
 delete from public.invitations where claimed is null and (issuer=target or email=address);
 delete from public.profiles where id=target;
 delete from public.invitations where teacher=label and claimed=target;
 delete from auth.users where id=target;
 update public.diary_revision set revision=revision+1;
end $$;
revoke all on function public.diary(),public.contacts(),public.invite_friend(text),public.friend_action(uuid,text),public.delete_member(uuid) from public,anon,authenticated;
grant execute on function public.diary(),public.contacts(),public.invite_friend(text),public.friend_action(uuid,text),public.delete_member(uuid) to authenticated;
update public.diary_revision set revision=revision+1;
commit;
