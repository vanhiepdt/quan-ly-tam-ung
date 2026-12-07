-- Run by the migration runner in one transaction. Legacy preferences remain intact.
create table if not exists nhat_ky_giao_dien (
  id uuid primary key default gen_random_uuid(),
  nguoi_dung_id uuid not null references nguoi_dung(id) on delete cascade,
  ten text not null,
  tuy_chon jsonb not null,
  la_mac_dinh boolean not null default false,
  tao_luc timestamptz not null default now(),
  sua_luc timestamptz not null default now(),
  constraint nhat_ky_giao_dien_ten_check check (ten = btrim(ten) and length(ten) between 1 and 80),
  constraint nhat_ky_giao_dien_tuy_chon_object check (
    jsonb_typeof(tuy_chon) = 'object' and octet_length(tuy_chon::text) <= 8192
  )
);
create unique index if not exists nhat_ky_giao_dien_ten_uq
  on nhat_ky_giao_dien (nguoi_dung_id, lower(btrim(ten)));
create unique index if not exists nhat_ky_giao_dien_mac_dinh_uq
  on nhat_ky_giao_dien (nguoi_dung_id) where la_mac_dinh;

-- Seed every existing account, copying old columns without reconstructing/dropping keys.
insert into nhat_ky_giao_dien (nguoi_dung_id, ten, tuy_chon, la_mac_dinh)
select u.id, 'Mặc định',
  case when jsonb_typeof(p.tuy_chon) = 'object' and octet_length(p.tuy_chon::text) <= 8192
    then p.tuy_chon else '{"an":[],"rong":{}}'::jsonb end,
  true
from nguoi_dung u
left join tuy_chon_cot_nhat_ky p on p.nguoi_dung_id = u.id
where not exists (select 1 from nhat_ky_giao_dien g where g.nguoi_dung_id = u.id);

-- Also repair a prior partial installation with layouts but no default.
update nhat_ky_giao_dien g set la_mac_dinh = true
where g.id = (
  select first_g.id from nhat_ky_giao_dien first_g
  where first_g.nguoi_dung_id = g.nguoi_dung_id order by first_g.tao_luc, first_g.id limit 1
) and not exists (
  select 1 from nhat_ky_giao_dien d where d.nguoi_dung_id = g.nguoi_dung_id and d.la_mac_dinh
);

-- Actions lock the parent row before any reads/writes. The database also serializes
-- direct writers against that same row and enforces the count limit.
create or replace function khoa_giao_dien_nhat_ky() returns trigger language plpgsql as $$
begin
  if TG_OP = 'UPDATE' and NEW.nguoi_dung_id <> OLD.nguoi_dung_id then
    raise exception 'Cannot transfer a journal layout';
  end if;
  if TG_OP = 'DELETE' then
    perform 1 from nguoi_dung where id = OLD.nguoi_dung_id for update;
    return OLD;
  end if;
  perform 1 from nguoi_dung where id = NEW.nguoi_dung_id for update;
  if TG_OP = 'INSERT' and (
    select count(*) from nhat_ky_giao_dien where nguoi_dung_id = NEW.nguoi_dung_id
  ) >= 20 then
    raise exception 'Maximum 20 journal layouts per account';
  end if;
  return NEW;
end;
$$;
drop trigger if exists nhat_ky_giao_dien_khoa on nhat_ky_giao_dien;
create trigger nhat_ky_giao_dien_khoa before insert or update or delete on nhat_ky_giao_dien
for each row execute function khoa_giao_dien_nhat_ky();

-- The partial unique index guarantees at most one default immediately. This deferred
-- check guarantees at least one at commit, allowing a two-step switch inside a transaction.
create or replace function kiem_tra_mac_dinh_giao_dien_nhat_ky() returns trigger language plpgsql as $$
declare
  user_id uuid;
begin
  if TG_OP = 'DELETE' then user_id := OLD.nguoi_dung_id;
  else user_id := NEW.nguoi_dung_id;
  end if;
  if exists (select 1 from nguoi_dung where id = user_id) and (
    select count(*) from nhat_ky_giao_dien where nguoi_dung_id = user_id and la_mac_dinh
  ) <> 1 then
    raise exception 'An account must keep exactly one default journal layout';
  end if;
  return null;
end;
$$;
drop trigger if exists nhat_ky_giao_dien_mac_dinh on nhat_ky_giao_dien;
create constraint trigger nhat_ky_giao_dien_mac_dinh
  after insert or update or delete on nhat_ky_giao_dien
  deferrable initially deferred for each row
  execute function kiem_tra_mac_dinh_giao_dien_nhat_ky();
