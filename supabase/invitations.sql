-- Запускать только в закрытом SQL Editor. Повторный запуск заменит неиспользованные коды.
with codes as materialized (
 select teacher,replace(gen_random_uuid()::text,'-','') as code from (values ('Анна'),('Дмитрий')) names(teacher)
), inserted as (
 insert into public.invitations as i(teacher,digest)
 select teacher,sha256(convert_to(code,'UTF8')) from codes
 on conflict(teacher) do update set digest=excluded.digest where i.claimed is null
 returning teacher
)
select teacher,code from codes join inserted using(teacher);
