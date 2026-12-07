import { beforeEach, describe, expect, it, vi } from 'vitest'

const { query, connect, clientQuery, release, layPhien } = vi.hoisted(() => ({
  query: vi.fn(), connect: vi.fn(), clientQuery: vi.fn(), release: vi.fn(), layPhien: vi.fn(),
}))
vi.mock('@/lib/db/pool', () => ({ db: { query, connect } }))
vi.mock('@/lib/xac-thuc/phien', () => ({ layPhien }))
import {
  docTuyChonCot, docDanhSachGiaoDien, luuTuyChonCot, taoGiaoDienNhatKy,
  doiTenGiaoDienNhatKy, datMacDinhGiaoDienNhatKy, xoaGiaoDienNhatKy,
} from './tuy-chon-actions'

const user = '11111111-1111-4111-8111-111111111111'
const id = '22222222-2222-4222-8222-222222222222'
const otherId = '33333333-3333-4333-8333-333333333333'
const prefs = { an: ['tep'], rong: { ngay: 140 }, thuTu: ['noiDung', 'ngay'], soDongTrang: 50 }
const row = { id, ten: 'Mặc định', tuy_chon: prefs, la_mac_dinh: true }
const calls = () => clientQuery.mock.calls.map(([sql, values]) => ({ sql: String(sql), values }))
const find = (text: string) => calls().find(c => c.sql.includes(text))!

beforeEach(() => {
  vi.resetAllMocks()
  layPhien.mockResolvedValue({ id: user, vai_tro: 'chi_doc', doi_mat_khau: false })
  connect.mockResolvedValue({ query: clientQuery, release })
  query.mockResolvedValue({ rows: [] })
  clientQuery.mockImplementation(async (sql: string) => {
    if (sql.startsWith('select id from nguoi_dung')) return { rows: [{ id: user }], rowCount: 1 }
    if (sql.startsWith('select id, ten')) return { rows: [row], rowCount: 1 }
    if (sql.includes('returning id, ten')) return { rows: [row], rowCount: 1 }
    return { rows: [], rowCount: 1 }
  })
})

describe('account journal layouts', () => {
  it('authenticates every operation without database access for an invalid session', async () => {
    layPhien.mockResolvedValue(null)
    expect((await docTuyChonCot()).loi).toBeTruthy()
    expect((await docDanhSachGiaoDien()).loi).toBeTruthy()
    for (const result of [
      await luuTuyChonCot(prefs), await taoGiaoDienNhatKy('Test', prefs),
      await doiTenGiaoDienNhatKy(id, 'Test'), await datMacDinhGiaoDienNhatKy(id), await xoaGiaoDienNhatKy(id),
    ]) expect(result.ok).toBe(false)
    expect(query).not.toHaveBeenCalled()
    expect(connect).not.toHaveBeenCalled()
  })

  it('validates names, ids, sizes and columns before opening a transaction', async () => {
    for (const name of ['', '  ', 'x'.repeat(81)]) {
      expect((await taoGiaoDienNhatKy(name, prefs)).ok).toBe(false)
      expect((await doiTenGiaoDienNhatKy(id, name)).ok).toBe(false)
    }
    expect((await luuTuyChonCot({ an: [], rong: { ngay: 601 } })).ok).toBe(false)
    expect((await luuTuyChonCot({ ...prefs, junk: 'x'.repeat(8193) })).ok).toBe(false)
    expect((await luuTuyChonCot(prefs, '')).ok).toBe(false)
    expect((await datMacDinhGiaoDienNhatKy('bad-id')).ok).toBe(false)
    expect((await xoaGiaoDienNhatKy('bad-id')).ok).toBe(false)
    expect(connect).not.toHaveBeenCalled()
  })

  it('opens the default, preserves corrupt layout identity, and never writes during reads', async () => {
    query.mockResolvedValue({ rows: [
      { ...row, id: otherId, la_mac_dinh: false },
      { ...row, tuy_chon: { an: [], rong: { ngay: -1 } } },
    ] })
    const result = await docTuyChonCot()
    expect(result.dangChonId).toBe(id)
    expect(result.giaoDien).toHaveLength(2)
    expect(result.tuyChon).toEqual(expect.objectContaining({ an: [], rong: {} }))
    expect(query.mock.calls[0][1]).toEqual([user])
    expect(connect).not.toHaveBeenCalled()
    expect(query.mock.calls.every(([sql]) => String(sql).startsWith('select'))).toBe(true)
  })

  it('reads old preferences without dropping order/page size or lazily writing', async () => {
    query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [{ tuy_chon: prefs }] })
    expect(await docTuyChonCot()).toEqual({ tuyChon: prefs, giaoDien: [] })
    expect(query.mock.calls[1][0]).toContain('tuy_chon_cot_nhat_ky')
    expect(query.mock.calls[1][1]).toEqual([user])
    expect(connect).not.toHaveBeenCalled()
  })

  it('converts legacy column ids when reading', async () => {
    query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [{ tuy_chon: {
      an: ['trangThai'], rong: { trangThai: 150 }, thuTu: ['trangThai', 'ngay'], soDongTrang: 100,
    } }] })
    expect((await docTuyChonCot()).tuyChon).toEqual({
      an: ['trangThaiTtPhi'], rong: { trangThaiTtPhi: 150 }, thuTu: ['trangThaiTtPhi', 'ngay'], soDongTrang: 100,
    })
  })

  it('lets read-only accounts save their own default and mirrors only that default', async () => {
    expect((await luuTuyChonCot(prefs)).ok).toBe(true)
    expect(find('set tuy_chon').values).toEqual([JSON.stringify(prefs), user])
    expect(find('set tuy_chon').sql).toContain('where nguoi_dung_id = $2 and la_mac_dinh')
    expect(find('insert into tuy_chon_cot_nhat_ky').sql).toContain('where nguoi_dung_id = $1 and la_mac_dinh')
    expect(find('insert into tuy_chon_cot_nhat_ky').values).toEqual([user])
    expect(calls()[0].sql).toBe('begin')
    expect(calls()[1]).toEqual({ sql: 'select id from nguoi_dung where id = $1 for update', values: [user] })
    expect(calls().at(-1)?.sql).toBe('commit')
    expect(release).toHaveBeenCalledOnce()
  })

  it('initializes the first default from legacy preferences under the account lock', async () => {
    clientQuery.mockImplementation(async (sql: string) => {
      if (sql.startsWith('select id from nguoi_dung')) return { rows: [{ id: user }], rowCount: 1 }
      if (sql.startsWith('select id, ten')) return { rows: [] }
      if (sql.startsWith('select tuy_chon')) return { rows: [{ tuy_chon: prefs }] }
      if (sql.includes('returning')) return { rows: [row], rowCount: 1 }
      return { rows: [], rowCount: 1 }
    })
    expect((await luuTuyChonCot({ an: [], rong: {} })).ok).toBe(true)
    const insert = find('insert into nhat_ky_giao_dien')
    expect(insert.values).toEqual([user, JSON.stringify(prefs)])
    expect(calls().findIndex(c => c.sql === insert.sql)).toBeGreaterThan(1)
  })

  it('saves an explicit owned selection without changing default or initializing a fallback', async () => {
    expect((await luuTuyChonCot(prefs, otherId)).ok).toBe(true)
    expect(find('set tuy_chon').values).toEqual([JSON.stringify(prefs), user, otherId])
    expect(find('set tuy_chon').sql).toContain('where nguoi_dung_id = $2 and id = $3')
    expect(calls().some(c => c.sql.includes('set la_mac_dinh'))).toBe(false)
    expect(calls().some(c => c.sql.includes('insert into nhat_ky_giao_dien'))).toBe(false)
  })

  it('rejects another account/deleted selection without overwriting a default', async () => {
    clientQuery.mockImplementation(async (sql: string) => ({ rows: [], rowCount: sql.startsWith('select id from nguoi_dung') ? 1 : 0 }))
    expect((await luuTuyChonCot(prefs, otherId)).ok).toBe(false)
    expect(calls().at(-1)?.sql).toBe('rollback')
    expect(calls().some(c => c.sql.includes('insert into tuy_chon_cot'))).toBe(false)
  })

  it('creates a trimmed layout from current choices, with a locked max-20 guard', async () => {
    expect((await taoGiaoDienNhatKy('  Báo cáo  ', prefs)).ok).toBe(true)
    expect(find('insert into nhat_ky_giao_dien').values).toEqual([user, 'Báo cáo', JSON.stringify(prefs)])
    expect(find('insert into nhat_ky_giao_dien').sql.split('returning')[0]).not.toContain('la_mac_dinh')
    clientQuery.mockClear()
    clientQuery.mockImplementation(async (sql: string) => ({ rows: sql.startsWith('select id, ten') ? Array(20).fill(row) : [], rowCount: 1 }))
    expect((await taoGiaoDienNhatKy('One too many', prefs)).ok).toBe(false)
    expect(calls().some(c => c.sql.includes('insert into nhat_ky_giao_dien'))).toBe(false)
    expect(calls().at(-1)?.sql).toBe('rollback')
  })

  it('renames only an owned layout and handles duplicate name constraints safely', async () => {
    expect((await doiTenGiaoDienNhatKy(id, '  Tên mới  ')).ok).toBe(true)
    expect(find('set ten').values).toEqual(['Tên mới', id, user])
    expect(find('set ten').sql).toContain('where id = $2 and nguoi_dung_id = $3')
    clientQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('set ten')) throw Error('unique violation secret database')
      return { rows: [], rowCount: 1 }
    })
    expect(await doiTenGiaoDienNhatKy(id, 'DUPLICATE')).toEqual({ ok: false, thongBao: expect.not.stringContaining('secret') })
    expect(calls().at(-1)?.sql).toBe('rollback')
  })

  it('checks ownership before clearing default and again in the final update', async () => {
    expect((await datMacDinhGiaoDienNhatKy(otherId)).ok).toBe(true)
    const final = find('set la_mac_dinh = true')
    expect(final.sql).toContain('where id = $1 and nguoi_dung_id = $2')
    expect(final.values).toEqual([otherId, user])
    expect(find('set la_mac_dinh = false').values).toEqual([user])
    clientQuery.mockClear()
    clientQuery.mockImplementation(async (sql: string) => ({ rows: [], rowCount: sql.startsWith('select id from nguoi_dung') ? 1 : 0 }))
    expect((await datMacDinhGiaoDienNhatKy(otherId)).ok).toBe(false)
    expect(calls().some(c => c.sql.includes('set la_mac_dinh'))).toBe(false)
  })

  it('rolls back a failed final default update, preserving the original default', async () => {
    clientQuery.mockImplementation(async (sql: string) => ({ rows: [], rowCount: sql.includes('set la_mac_dinh = true') ? 0 : 1 }))
    expect((await datMacDinhGiaoDienNhatKy(id)).ok).toBe(false)
    expect(calls().at(-1)?.sql).toBe('rollback')
  })

  it('deletes only owned non-default, non-last layouts under the same lock', async () => {
    expect((await xoaGiaoDienNhatKy(otherId)).ok).toBe(true)
    const del = find('delete from nhat_ky_giao_dien')
    expect(del.values).toEqual([otherId, user])
    expect(del.sql).toContain('nguoi_dung_id = $2 and not la_mac_dinh')
    expect(del.sql).toContain('where nguoi_dung_id = $2) > 1')
    clientQuery.mockImplementation(async (sql: string) => ({ rows: [], rowCount: sql.startsWith('delete') ? 0 : 1 }))
    expect((await xoaGiaoDienNhatKy(id)).ok).toBe(false)
    expect(calls().at(-1)?.sql).toBe('rollback')
  })

  it('takes the same transaction-scoped per-user lock on concurrent create/default/delete', async () => {
    await Promise.all([
      taoGiaoDienNhatKy('Concurrent', prefs), datMacDinhGiaoDienNhatKy(otherId), xoaGiaoDienNhatKy(otherId),
    ])
    expect(connect).toHaveBeenCalledTimes(3)
    expect(calls().filter(c => c.sql === 'select id from nguoi_dung where id = $1 for update')).toEqual([
      { sql: 'select id from nguoi_dung where id = $1 for update', values: [user] },
      { sql: 'select id from nguoi_dung where id = $1 for update', values: [user] },
      { sql: 'select id from nguoi_dung where id = $1 for update', values: [user] },
    ])
    expect(calls().filter(c => c.sql === 'commit')).toHaveLength(3)
    expect(release).toHaveBeenCalledTimes(3)
  })

  it('does not expose session or database exception details', async () => {
    layPhien.mockRejectedValue(new Error('secret-token-and-database-password'))
    expect(JSON.stringify(await docTuyChonCot())).not.toContain('secret')
    expect(JSON.stringify(await luuTuyChonCot(prefs))).not.toContain('secret')
    expect(connect).not.toHaveBeenCalled()
  })
})
