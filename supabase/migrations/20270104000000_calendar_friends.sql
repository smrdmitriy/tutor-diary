begin;
create or replace function public.valid_slot(x jsonb) returns boolean language sql immutable set search_path='' as $$
 select coalesce(jsonb_typeof(x)='object' and (x->>'date')::date::text=x->>'date'
 and x->>'time' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
 and (x->>'duration')::integer between 1 and 1440 and (x->>'n')::integer>=0
 and length(trim(x->>'teacher')) between 2 and 60 and length(trim(x->>'name'))>0
 and jsonb_typeof(x->'weekly')='boolean' and jsonb_typeof(x->'stop')='boolean',false)
$$;
create or replace function public.add_teacher() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.profiles(id,teacher,administrator) select new.id,teacher,lower(new.email)='smrdmitriy@gmail.com' and not exists(select from public.profiles where administrator) from public.invitations where claimed=new.id;
 insert into public.user_settings(id) values(new.id);
 update public.diary_revision set revision=revision+1 where id=true;
 return new;
end $$;
create or replace function public.invite_friend(address text) returns void language plpgsql security definer set search_path='' as $$
declare target uuid; existing public.friendships%rowtype;
begin
 if not public.allowed() then raise exception 'Нет доступа'; end if;
 select p.id into target from public.profiles p join auth.users u on u.id=p.id
 where p.active and u.email_confirmed_at is not null and lower(u.email)=lower(trim(address));
 if target is null then raise exception 'friend_unavailable'; end if;
 if target=auth.uid() then raise exception 'friend_self'; end if;
 insert into public.friendships(sender,recipient) values(auth.uid(),target) on conflict do nothing;
 if not found then
   select * into existing from public.friendships
   where (sender=auth.uid() and recipient=target) or (sender=target and recipient=auth.uid());
   if existing.accepted then raise exception 'friend_exists';
   elsif existing.sender=target then raise exception 'friend_received';
   else raise exception 'friend_sent'; end if;
 end if;
 update public.diary_revision set revision=revision+1 where id=true;
end $$;

create or replace function public.friend_action(other_id uuid,operation text) returns void language plpgsql security definer set search_path='' as $$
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
 update public.diary_revision set revision=revision+1 where id=true;
end $$;
create or replace function public.delete_member(target uuid) returns void language plpgsql security definer set search_path='' as $$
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
 update public.diary_revision set revision=revision+1 where id=true;
end $$;
commit;
