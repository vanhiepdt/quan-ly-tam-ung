import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { Client } from 'pg'
import { describe, it } from 'vitest'
import { chuyenDongGiaoDich } from '../../lib/tai-chinh/du-lieu'
import { tinhToan } from '../../lib/tai-chinh/tinh-toan'
import { chuanHoaTongTien } from '../../lib/tai-chinh/tong-tien'
import type { ThamSoTinh } from '../../lib/tai-chinh/kieu'

// Explicit opt-in; ordinary unit tests must not connect to a database.
// PowerShell: $env:VERIFY_MIGRATION_030='1'; node --env-file=.env.local node_modules/vitest/vitest.mjs run db/migrations/030_chuan_hoa_tong_tien_noi_bo.test.ts
const enabled = process.env.VERIFY_MIGRATION_030 === '1'
const sql = readFileSync(new URL('./030_chuan_hoa_tong_tien_noi_bo.sql', import.meta.url), 'utf8')
const auditMigration = readFileSync(new URL('./004_ten_dang_nhap.sql', import.meta.url), 'utf8')
const types = ['Tạm ứng thêm', 'Giao tiền chị Thúy', 'Đưa tiền CQ trả thẳng cho Chị Thúy', 'Nộp hoàn CQ']
const sources = ['tam_ung_tu_cq', 'giao_tien_chi_thuy', 'dua_tien_cq_tra_thang_cho_chi_thuy', 'hoan_ung_tien_mat']
type Row = Record<string, unknown>
type Snapshot = { row: Row; hoi_nghi_ten: string | null; hoi_nghi_ngay: string | null; hoi_nghi_nguon_phi: string | null }

function check(condition: unknown, message: string): asserts condition {
  // Do not let assertion diffs expose copied financial rows.
  assert.ok(Boolean(condition), message)
}
function equal(actual: unknown, expected: unknown, message: string) {
  check(isDeepStrictEqual(actual, expected), message)
}
function expectedTotal(row: Row) {
  const index = types.indexOf(String(row.hinh_thuc))
  if (index < 0 || row.da_xoa || Number(row.tong_tien) !== 0) return Number(row.tong_tien)
  const values = sources.map(key => Number(row[key]))
  return values.filter(value => value !== 0).length === 1 && values[index] > 0 ? values[index] : Number(row.tong_tien)
}
function calculate(rows: Snapshot[], params: ThamSoTinh, rawTotal: boolean) {
  return tinhToan(rows.filter(({ row }) => !row.da_xoa).map(({ row, ...conference }) => {
    const converted = chuyenDongGiaoDich({ ...row, ...conference })
    return rawTotal ? { ...converted, tongTien: Number(row.tong_tien) } : converted
  }), params)
}

async function verify(copied: boolean, actor: string | null) {
  const url = new URL(process.env.DATABASE_URL ?? '')
  check(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && url.port === '5436', 'Only the explicitly requested local PostgreSQL port is allowed')
  const client = new Client({ connectionString: url.toString(), ssl: false, connectionTimeoutMillis: 5000 })
  const schema = `verify_030_${randomUUID().replaceAll('-', '')}`
  let connected = false
  let rolledBack = false
  try {
    await client.connect()
    connected = true
    await client.query('begin isolation level repeatable read')
    await client.query("set local statement_timeout = '15s'")
    await client.query("set local lock_timeout = '3s'")
    await client.query("select set_config('app.user_id', $1, true)", [actor ?? ''])
    const version = await client.query('show server_version_num')
    check(Number(version.rows[0].server_version_num) >= 160000 && Number(version.rows[0].server_version_num) < 170000, 'Expected PostgreSQL 16')
    const fingerprint = async () => (await client.query(`select
      (select md5(coalesce(jsonb_agg(to_jsonb(g) order by id)::text, '[]')) from public.giao_dich g) as transactions,
      (select md5(coalesce(jsonb_agg(to_jsonb(l) order by id)::text, '[]')) from public.lich_su l) as audit,
      (select last_value::text from public.lich_su_id_seq) as audit_sequence`)).rows[0]
    const original = await fingerprint()
    const triggers = await client.query(`select t.tgname, t.tgtype, t.tgenabled, p.prosrc, p.proconfig
      from pg_trigger t join pg_proc p on p.oid=t.tgfoid
      where t.tgrelid='public.giao_dich'::regclass and not t.tgisinternal`)
    check(triggers.rows.length === 1, 'Unexpected transaction triggers; review before extending verification')
    const trigger = triggers.rows[0]
    check(trigger.tgname === 'ls_giao_dich' && trigger.tgtype === 29 && trigger.tgenabled === 'O', 'Expected enabled AFTER ROW INSERT/UPDATE/DELETE audit trigger')
    const body = auditMigration.match(/as \$\$([\s\S]*?)\$\$;/)?.[1]
    equal(trigger.prosrc.trim(), body?.trim(), 'Live audit body differs from migration 004; review required')
    equal(trigger.proconfig, ['search_path=public'], 'Unexpected audit search path')
    const defaults = await client.query(`select pg_get_expr(d.adbin,d.adrelid) as expression from pg_attrdef d where d.adrelid='public.giao_dich'::regclass`)
    check(defaults.rows.every(row => !/nextval|public\./i.test(row.expression)), 'Do not clone defaults that could write shared objects')
    await client.query(`create schema ${schema}`)
    // Never include public in the migration/trigger search path. LIKE copies no FK or triggers.
    await client.query(`set local search_path = ${schema}, pg_catalog`)
    await client.query(`create table ${schema}.giao_dich (like public.giao_dich including all)`)
    // Do not copy the real audit sequence default: nextval is NOT rolled back.
    await client.query(`create table ${schema}.lich_su (like public.lich_su including constraints)`)
    await client.query(`alter table ${schema}.lich_su alter column id add generated always as identity`)
    await client.query(`alter table ${schema}.lich_su alter column tao_luc set default now()`)
    const expected = new Map<string, number>()
    if (copied) {
      await client.query(`insert into ${schema}.giao_dich select * from public.giao_dich`)
    } else {
      let order = 0
      async function fixture(type: string, amounts: number[], total: number, deleted = false, shouldChange = false) {
        const id = randomUUID()
        expected.set(id, shouldChange ? amounts[types.indexOf(type)] : total)
        await client.query(`insert into ${schema}.giao_dich
          (id,ngay,so_thu_tu,noi_dung,trang_thai_hd,hinh_thuc,tong_tien,${sources.join(',')},da_xoa,tao_luc,sua_luc)
          values ($1,'2026-01-01',$2,'Synthetic migration 030 fixture','Hợp lệ',$3,$4,$5,$6,$7,$8,$9,'2020-01-01','2020-01-02')`,
        [id, ++order, type, total, ...amounts, deleted])
      }
      for (let index = 0; index < types.length; index++) {
        const amount = (value: number) => sources.map((_, i) => i === index ? value : 0)
        await fixture(types[index], amount(1234567), 0, false, true)
        await fixture(types[index], amount(1000000000000), 0, false, true)
        await fixture(types[index], amount(0), 0)
        await fixture(types[index], amount(1234567), 1234567)
        await fixture(types[index], amount(1234567), 99)
        await fixture(types[index], amount(1234567).map((value, i) => i === (index + 1) % 4 ? 222 : value), 0)
        for (let wrong = 0; wrong < sources.length; wrong++) {
          if (wrong !== index) await fixture(types[index], sources.map((_, i) => i === wrong ? 333 : 0), 0)
        }
        await fixture(types[index], amount(1234567), 0, true)
      }
      for (const type of ['Hoàn tạm ứng', 'Cơ quan trả thẳng']) {
        await fixture(type, [444, 0, 0, 0], 0)
        await fixture(type, [444, 0, 0, 0], 888)
      }
      await fixture('Tạm ứng từ cơ quan', [555, 0, 0, 0], 0)
    }
    // Same trigger body/security mode as live; only its namespace is redirected.
    // Calling public.ghi_lich_su would write real public.lich_su even on a clone.
    await client.query(`create function ${schema}.ghi_lich_su() returns trigger language plpgsql security definer set search_path = ${schema}, pg_catalog as $$${body}$$`)
    await client.query(`create trigger ls_giao_dich after insert or update or delete on ${schema}.giao_dich for each row execute function ${schema}.ghi_lich_su()`)
    const resolved = await client.query("select 'giao_dich'::regclass::oid = $1::regclass::oid as isolated", [`${schema}.giao_dich`])
    check(resolved.rows[0].isolated, 'Migration must resolve only the isolated table')
    const snapshot = async (): Promise<Snapshot[]> => (await client.query(`select to_jsonb(g) as row,
      h.ten as hoi_nghi_ten,to_char(h.ngay,'YYYY-MM-DD') as hoi_nghi_ngay,h.nguon_phi as hoi_nghi_nguon_phi
      from ${schema}.giao_dich g left join public.hoi_nghi h on h.id=g.hoi_nghi_id and not h.da_xoa order by g.id`)).rows
    const before = await snapshot()
    const rateRows = await client.query('select id,ty_le_phi from public.nguoi_lay_hd where dang_hoat_dong and ty_le_phi is not null')
    const rate = await client.query("select gia_tri from public.cau_hinh where khoa='ty_le_phi_chung'")
    const params: ThamSoTinh = { tyLePhiChung: Number(rate.rows[0]?.gia_tri ?? 0.15), tyLeTheoNguoi: Object.fromEntries(rateRows.rows.map(row => [row.id, Number(row.ty_le_phi)])) }
    const transactionTime = (await client.query('select to_jsonb(now()) as time')).rows[0].time
    const result = await client.query(sql)
    const after = await snapshot()
    equal(after.length, before.length, 'Row count must remain unchanged')
    let changed = 0
    for (let i = 0; i < before.length; i++) {
      const oldRow = before[i].row, newRow = after[i].row
      const total = copied ? expectedTotal(oldRow) : expected.get(String(oldRow.id))
      equal(Number(newRow.tong_tien), total, 'Unexpected migrated total')
      const { tong_tien: oldTotal, sua_luc: oldTime, ...oldFields } = oldRow
      const { tong_tien: newTotal, sua_luc: newTime, ...newFields } = newRow
      equal(newFields, oldFields, 'A field other than tong_tien/sua_luc changed')
      if (oldTotal !== newTotal) {
        changed++
        equal(newTime, transactionTime, 'Updated sua_luc must equal transaction now()')
      } else equal(newRow, oldRow, 'Excluded row was modified')
      const converted = chuyenDongGiaoDich(oldRow)
      equal(chuanHoaTongTien(converted), converted, 'Normalization must be idempotent')
    }
    equal(result.rowCount, changed, 'Reported updates differ from changed rows')
    if (!copied) { equal(before.length, 45, 'Expected all fixture cases'); equal(changed, 8, 'Expected two positive single-source cases per internal type') }
    // Full results include every running balance, fee, payment and impact, not just final totals.
    equal(calculate(after, params, false), calculate(before, params, false), 'Read-normalized calculation changed')
    equal(calculate(after, params, true), calculate(before, params, true), 'Direct calculation helper changed')
    const audit = (await client.query(`select * from ${schema}.lich_su order by id`)).rows
    equal(audit.length, changed, 'Expected exactly one audit event per updated row')
    for (const event of audit) {
      equal(event.bang, 'giao_dich', 'Unexpected audit table')
      equal(event.hanh_dong, 'UPDATE', 'Unexpected audit action')
      equal(event.nguoi_thuc_hien, actor, 'Unexpected audit actor')
      equal(event.gia_tri_cu, before.find(value => value.row.id === event.ban_ghi_id)?.row, 'Audit old value is not the exact snapshot')
      equal(event.gia_tri_moi, after.find(value => value.row.id === event.ban_ghi_id)?.row, 'Audit new value is not the exact snapshot')
    }
    equal(new Set(audit.map(event => event.ban_ghi_id)).size, changed, 'Duplicate audit events')
    const again = await client.query(sql)
    equal(again.rowCount, 0, 'Second migration run must update no rows')
    equal(await snapshot(), after, 'Second migration run changed data')
    equal((await client.query(`select * from ${schema}.lich_su order by id`)).rows, audit, 'Second migration run added audit events')
    equal(await fingerprint(), original, 'Real tables or audit sequence changed within the snapshot')
    await client.query('rollback')
    rolledBack = true
    check((await client.query('select to_regnamespace($1) is null as clean', [schema])).rows[0].clean, 'Rollback did not remove isolated schema')
    console.info(`migration030 ${copied ? 'copied-data' : 'fixtures'} actor=${actor ? 'synthetic' : 'null'}: rows=${before.length}, active=${before.filter(value => !value.row.da_xoa).length}, updated=${changed}, audit=${audit.length}, rerun=0; calculations/fields/rollback PASS`)
  } catch (error) {
    // PostgreSQL constraint errors may contain full sensitive rows. Never forward detail/message.
    if (error instanceof assert.AssertionError) throw error
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : 'unknown'
    throw new Error(`Migration 030 verification failed (sanitized code=${code}); no database error details logged`)
  } finally {
    if (connected && !rolledBack) await client.query('rollback')
    await client.end()
  }
}

describe.skipIf(!enabled)('migration 030 PostgreSQL 16 rollback-only verification', () => {
  it('covers all 45 fixture cases and audit with no session actor', () => verify(false, null), 60000)
  it('covers all 45 fixture cases and audit with a synthetic session actor', () => verify(false, '00000000-0000-4000-8000-000000000030'), 60000)
  it('preserves all current-helper balances and fields on an isolated copy of local data', () => verify(true, null), 60000)
})
