import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GiaoDichTinh } from '@/lib/tai-chinh/kieu'
const mocks = vi.hoisted(() => ({
  session: vi.fn(), data: vi.fn(), calculate: vi.fn(), group: vi.fn(), workbook: vi.fn(), query: vi.fn(), zip: vi.fn(), layout: vi.fn(),
}))
vi.mock('./tuy-chon-actions', () => ({ docTuyChonCot: mocks.layout }))
vi.mock('@/lib/xac-thuc/phien', () => ({ layPhien: mocks.session }))
vi.mock('@/lib/db/pool', () => ({ db: { query: mocks.query } }))
vi.mock('@/lib/tai-chinh/du-lieu', () => ({ layDuLieuTaiChinh: mocks.data }))
vi.mock('@/lib/tai-chinh/tinh-toan', () => ({ tinhToan: mocks.calculate }))
vi.mock('@/lib/tai-chinh/gom-hoi-nghi', () => ({ gomHoiNghi: mocks.group }))
vi.mock('./xuat-nhat-ky-excel-server', () => ({ taoWorkbookNhatKyServer: mocks.workbook }))
vi.mock('./xuat-nhat-ky-zip', () => ({ taoZipNhatKy: mocks.zip }))
import { POST } from '@/app/api/giao-dich/xuat-excel/route'
const id = (n: number) => '00000000-0000-0000-0000-' + String(n).padStart(12, '0')
const request = (ids: string[]) => new Request('http://localhost/api/giao-dich/xuat-excel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) })

describe('Excel route full-history handoff (all database access mocked)', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.session.mockResolvedValue({ id: 'test' })
    mocks.layout.mockResolvedValue({ tuyChon: { an: [], rong: {} }, giaoDien: [] })
    mocks.query.mockResolvedValue({ rows: [] })
    mocks.workbook.mockResolvedValue(Buffer.from('xlsx'))
    mocks.zip.mockResolvedValue(Buffer.from('zip'))
  })
  it('passes selected order, conference children, unfiltered financial rows and exact fee parameters to workbook builder', async () => {
    const params = { tyLePhiChung: 0.11, tyLeTheoNguoi: { test: 0.08 } }
    const rows = [{ id: id(1) }, { id: id(2), hoiNghiId: id(9) }, { id: id(3) }, { id: id(4), hoiNghiId: id(9) }] as GiaoDichTinh[]
    const conference = { ...rows[3], id: 'hoi-nghi:' + id(9), gopHoiNghi: { hoiNghiId: id(9), soCon: 2, soHoaDon: 0 } }
    mocks.data.mockResolvedValue({ giaoDich: rows, thamSo: params })
    mocks.calculate.mockReturnValue(rows)
    mocks.group.mockReturnValue([rows[0], rows[2], conference])
    const response = await POST(request([conference.id, rows[0].id]))
    expect(response.status).toBe(200)
    expect(mocks.workbook).toHaveBeenCalledWith([conference, rows[0]], new Map(), new Map([[id(9), [rows[1], rows[3]]]]), rows, params, { an: [], rong: {} })
    expect(response.headers.get('Cache-Control')).toContain('no-store')
    for (const [sql] of mocks.query.mock.calls) expect(String(sql)).toMatch(/^select /i)
  })
  it('exports an empty selection while still handing off history, without querying attachments', async () => {
    const rows = [{ id: id(1) }]
    const params = { tyLePhiChung: 0.15, tyLeTheoNguoi: {} }
    mocks.data.mockResolvedValue({ giaoDich: rows, thamSo: params })
    mocks.calculate.mockReturnValue(rows)
    mocks.group.mockReturnValue(rows)
    expect((await POST(request([]))).status).toBe(200)
    expect(mocks.workbook).toHaveBeenCalledWith([], new Map(), new Map(), rows, params, { an: [], rong: {} })
    expect(mocks.query).not.toHaveBeenCalled()
  })
  it('uses the selected owned view and validated current column snapshot', async () => {
    const selectedId = '22222222-2222-4222-8222-222222222222'
    const saved = { an: ['tep'], rong: {} }
    const current = { an: ['ngay'], rong: { noiDung: 320 }, thuTu: ['noiDung', 'ngay'] }
    mocks.layout.mockResolvedValue({ tuyChon: { an: [], rong: {} }, giaoDien: [{ id: selectedId, ten: 'Gọn', tuyChon: saved, laMacDinh: false }] })
    mocks.data.mockResolvedValue({ giaoDich: [], thamSo: { tyLePhiChung: 0.15, tyLeTheoNguoi: {} } })
    mocks.calculate.mockReturnValue([]); mocks.group.mockReturnValue([])
    const response = await POST(new Request('http://localhost/api/giao-dich/xuat-excel', { method: 'POST', body: JSON.stringify({ ids: [], giaoDienId: selectedId, tuyChon: current }) }))
    expect(response.status).toBe(200)
    expect(mocks.workbook.mock.calls[0][5]).toEqual(current)
  })
  it('rejects a layout not owned by the authenticated account', async () => {
    mocks.data.mockResolvedValue({ giaoDich: [], thamSo: {} }); mocks.calculate.mockReturnValue([])
    const response = await POST(new Request('http://localhost/api/giao-dich/xuat-excel', { method: 'POST', body: JSON.stringify({ ids: [], giaoDienId: '22222222-2222-4222-8222-222222222222' }) }))
    expect(response.status).toBe(404); expect(mocks.workbook).not.toHaveBeenCalled()
  })
  it('rejects unknown columns and invalid layout identifiers before financial reads', async () => {
    for (const payload of [{ ids: [], tuyChon: { an: ['invalid'], rong: {} } }, { ids: [], giaoDienId: 'forged' }]) {
      const response = await POST(new Request('http://localhost/api/giao-dich/xuat-excel', { method: 'POST', body: JSON.stringify(payload) }))
      expect(response.status).toBe(400)
    }
    expect(mocks.data).not.toHaveBeenCalled()
  })
  it('does not silently export a different layout when preferences are unavailable', async () => {
    mocks.data.mockResolvedValue({ giaoDich: [], thamSo: {} }); mocks.calculate.mockReturnValue([])
    mocks.layout.mockResolvedValue({ tuyChon: { an: [], rong: {} }, loi: 'Database unavailable' })
    expect((await POST(request([]))).status).toBe(503)
    expect(mocks.workbook).not.toHaveBeenCalled()
  })
  it('does not read financial history for unauthenticated requests', async () => {
    mocks.session.mockResolvedValue(null)
    expect((await POST(request([]))).status).toBe(401)
    expect(mocks.data).not.toHaveBeenCalled()
  })
})
