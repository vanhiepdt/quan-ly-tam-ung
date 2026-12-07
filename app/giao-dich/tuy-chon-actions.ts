'use server'

import { z } from 'zod'
import type { PoolClient } from 'pg'
import { db } from '@/lib/db/pool'
import { layPhien } from '@/lib/xac-thuc/phien'
import { chuyenTuyChonCu, cotMacDinh, tuyChonSchema, type NhatKyGiaoDien, type TuyChonCot } from './cot-nhat-ky'

type KetQuaDoc = { tuyChon: TuyChonCot; loi?: string; giaoDien?: NhatKyGiaoDien[]; dangChonId?: string }
type KetQuaLuu = { ok: boolean; thongBao: string; giaoDien?: NhatKyGiaoDien }
type DongGiaoDien = { id: string; ten: string; tuy_chon: unknown; la_mac_dinh: boolean }
const tenSchema = z.string().trim().min(1).max(80)
const idSchema = z.string().uuid()
const cacCot = 'id, ten, tuy_chon, la_mac_dinh'

function docTuyChon(value: unknown): TuyChonCot {
  const parsed = tuyChonSchema.safeParse(chuyenTuyChonCu(value))
  return parsed.success ? parsed.data : cotMacDinh()
}

function docRow(row: DongGiaoDien): NhatKyGiaoDien {
  // Keep corrupt layouts visible and editable instead of silently losing their identity/default.
  return { id: row.id, ten: row.ten, tuyChon: docTuyChon(row.tuy_chon), laMacDinh: row.la_mac_dinh }
}

function payload(value: unknown): TuyChonCot {
  const result = tuyChonSchema.parse(value)
  if (Buffer.byteLength(JSON.stringify(result), 'utf8') > 8192) throw Error('Tùy chọn vượt quá 8192 byte.')
  return result
}

async function docCu(client: Pick<PoolClient, 'query'>, userId: string): Promise<TuyChonCot> {
  const { rows } = await client.query<{ tuy_chon: unknown }>(
    'select tuy_chon from tuy_chon_cot_nhat_ky where nguoi_dung_id = $1', [userId],
  )
  return rows[0] ? docTuyChon(rows[0].tuy_chon) : cotMacDinh()
}

async function danhSach(client: Pick<PoolClient, 'query'>, userId: string) {
  const { rows } = await client.query<DongGiaoDien>(
    `select ${cacCot} from nhat_ky_giao_dien where nguoi_dung_id = $1 order by la_mac_dinh desc, tao_luc, id`, [userId],
  )
  return rows.map(docRow)
}

async function khoiTao(client: PoolClient, userId: string) {
  const giaoDien = await danhSach(client, userId)
  if (giaoDien.length) return giaoDien
  const tuyChon = await docCu(client, userId)
  const { rows } = await client.query<DongGiaoDien>(
    `insert into nhat_ky_giao_dien (nguoi_dung_id, ten, tuy_chon, la_mac_dinh)
     values ($1, 'Mặc định', $2::jsonb, true) returning ${cacCot}`,
    [userId, JSON.stringify(tuyChon)],
  )
  return rows.map(docRow)
}

async function dongBoCu(client: PoolClient, userId: string) {
  // Mirror only the default, never whichever layout happens to be selected in a browser.
  await client.query(
    `insert into tuy_chon_cot_nhat_ky (nguoi_dung_id, tuy_chon)
     select nguoi_dung_id, tuy_chon from nhat_ky_giao_dien
     where nguoi_dung_id = $1 and la_mac_dinh
     on conflict (nguoi_dung_id) do update set tuy_chon = excluded.tuy_chon, sua_luc = now()`, [userId],
  )
}

async function thayDoi(fn: (client: PoolClient, userId: string) => Promise<KetQuaLuu>): Promise<KetQuaLuu> {
  try {
    const phien = await layPhien()
    if (!phien) return { ok: false, thongBao: 'Phiên không hợp lệ. Vui lòng đăng nhập lại.' }
    const client = await db.connect()
    try {
      await client.query('begin')
      // Lock a stable row even when the account has no layouts yet. Every mutation uses this lock.
      const own = await client.query('select id from nguoi_dung where id = $1 for update', [phien.id])
      if (!own.rowCount) throw Error('Không tìm thấy tài khoản.')
      const result = await fn(client, phien.id)
      if (result.ok) {
        await dongBoCu(client, phien.id)
        await client.query('commit')
      } else {
        await client.query('rollback')
      }
      return result
    } catch (error) {
      await client.query('rollback')
      throw error
    } finally {
      client.release()
    }
  } catch {
    return { ok: false, thongBao: 'Không lưu được giao diện. Kiểm tra tên trùng hoặc thử lại.' }
  }
}

export async function docTuyChonCot(): Promise<KetQuaDoc> {
  try {
    const phien = await layPhien()
    if (!phien) return { tuyChon: cotMacDinh(), loi: 'Phiên không hợp lệ.' }
    const giaoDien = await danhSach(db, phien.id)
    const macDinh = giaoDien.find(g => g.laMacDinh) ?? giaoDien[0]
    return macDinh
      ? { tuyChon: macDinh.tuyChon, giaoDien, dangChonId: macDinh.id }
      : { tuyChon: await docCu(db, phien.id), giaoDien }
  } catch {
    return { tuyChon: cotMacDinh(), loi: 'Không tải được giao diện cột. Kiểm tra migration 031.' }
  }
}

export async function docDanhSachGiaoDien() {
  const result = await docTuyChonCot()
  return { giaoDien: result.giaoDien ?? [], dangChonId: result.dangChonId, loi: result.loi }
}

export async function luuTuyChonCot(value: unknown, giaoDienId?: string): Promise<KetQuaLuu> {
  let tuyChon: TuyChonCot
  try {
    tuyChon = payload(value)
    if (giaoDienId !== undefined) idSchema.parse(giaoDienId)
  } catch {
    return { ok: false, thongBao: 'Tùy chọn hoặc mã giao diện không hợp lệ.' }
  }
  return thayDoi(async (client, userId) => {
    // Explicit IDs must never fall back to (or create) a different layout.
    if (giaoDienId === undefined) await khoiTao(client, userId)
    const { rows } = await client.query<DongGiaoDien>(
      `update nhat_ky_giao_dien set tuy_chon = $1::jsonb, sua_luc = now()
       where nguoi_dung_id = $2 and ${giaoDienId === undefined ? 'la_mac_dinh' : 'id = $3'}
       returning ${cacCot}`, giaoDienId === undefined
        ? [JSON.stringify(tuyChon), userId]
        : [JSON.stringify(tuyChon), userId, giaoDienId],
    )
    return rows[0]
      ? { ok: true, thongBao: 'Đã lưu giao diện cột.', giaoDien: docRow(rows[0]) }
      : { ok: false, thongBao: 'Không tìm thấy giao diện đang chọn.' }
  })
}

export async function taoGiaoDienNhatKy(ten: string, value: unknown): Promise<KetQuaLuu> {
  let tenMoi: string
  let tuyChon: TuyChonCot
  try { tenMoi = tenSchema.parse(ten); tuyChon = payload(value) } catch {
    return { ok: false, thongBao: 'Tên giao diện (1–80 ký tự) hoặc tùy chọn không hợp lệ.' }
  }
  return thayDoi(async (client, userId) => {
    const giaoDien = await khoiTao(client, userId)
    if (giaoDien.length >= 20) return { ok: false, thongBao: 'Chỉ được lưu tối đa 20 giao diện.' }
    const { rows } = await client.query<DongGiaoDien>(
      `insert into nhat_ky_giao_dien (nguoi_dung_id, ten, tuy_chon)
       values ($1, $2, $3::jsonb) returning ${cacCot}`, [userId, tenMoi, JSON.stringify(tuyChon)],
    )
    return { ok: true, thongBao: 'Đã tạo giao diện.', giaoDien: docRow(rows[0]) }
  })
}

export async function doiTenGiaoDienNhatKy(id: string, ten: string): Promise<KetQuaLuu> {
  const name = tenSchema.safeParse(ten)
  if (!idSchema.safeParse(id).success || !name.success) return { ok: false, thongBao: 'Tên hoặc mã giao diện không hợp lệ.' }
  return thayDoi(async (client, userId) => {
    const { rows } = await client.query<DongGiaoDien>(
      `update nhat_ky_giao_dien set ten = $1, sua_luc = now()
       where id = $2 and nguoi_dung_id = $3 returning ${cacCot}`, [name.data, id, userId],
    )
    return rows[0]
      ? { ok: true, thongBao: 'Đã đổi tên giao diện.', giaoDien: docRow(rows[0]) }
      : { ok: false, thongBao: 'Không tìm thấy giao diện.' }
  })
}

export async function datMacDinhGiaoDienNhatKy(id: string): Promise<KetQuaLuu> {
  if (!idSchema.safeParse(id).success) return { ok: false, thongBao: 'Mã giao diện không hợp lệ.' }
  return thayDoi(async (client, userId) => {
    const own = await client.query('select id from nhat_ky_giao_dien where id = $1 and nguoi_dung_id = $2', [id, userId])
    if (!own.rowCount) return { ok: false, thongBao: 'Không tìm thấy giao diện.' }
    await client.query('update nhat_ky_giao_dien set la_mac_dinh = false where nguoi_dung_id = $1 and la_mac_dinh', [userId])
    const { rows } = await client.query<DongGiaoDien>(
      `update nhat_ky_giao_dien set la_mac_dinh = true, sua_luc = now()
       where id = $1 and nguoi_dung_id = $2 returning ${cacCot}`, [id, userId],
    )
    if (!rows[0]) throw Error('Giao diện đã bị xóa.')
    return { ok: true, thongBao: 'Đã đặt giao diện mặc định.', giaoDien: docRow(rows[0]) }
  })
}

export async function xoaGiaoDienNhatKy(id: string): Promise<KetQuaLuu> {
  if (!idSchema.safeParse(id).success) return { ok: false, thongBao: 'Mã giao diện không hợp lệ.' }
  return thayDoi(async (client, userId) => {
    const result = await client.query(
      `delete from nhat_ky_giao_dien where id = $1 and nguoi_dung_id = $2 and not la_mac_dinh
       and (select count(*) from nhat_ky_giao_dien where nguoi_dung_id = $2) > 1`, [id, userId],
    )
    return result.rowCount
      ? { ok: true, thongBao: 'Đã xóa giao diện.' }
      : { ok: false, thongBao: 'Không thể xóa giao diện mặc định, cuối cùng hoặc không tồn tại.' }
  })
}
