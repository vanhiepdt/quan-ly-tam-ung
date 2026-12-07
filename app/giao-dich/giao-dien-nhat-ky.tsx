'use client'

import { useCallback, useRef, useState, type ComponentProps } from 'react'
import { BangNhatKy } from './bang-nhat-ky'
import { TuyChonCot as ChinhCot } from '../cai-dat/tuy-chon-cot'
import type { NhatKyGiaoDien, TuyChonCot } from './cot-nhat-ky'
import { datMacDinhGiaoDienNhatKy, docDanhSachGiaoDien, doiTenGiaoDienNhatKy, taoGiaoDienNhatKy, xoaGiaoDienNhatKy } from './tuy-chon-actions'

type BangProps = Omit<ComponentProps<typeof BangNhatKy>, 'banDau' | 'giaoDienId' | 'onTuyChon' | 'onDangLuu'>
type Props = {
  banDau: TuyChonCot
  giaoDien: NhatKyGiaoDien[]
  dangChonId?: string
  loiBanDau?: string
  bang?: BangProps
}

// Remount the editor/table when switching views; never switch while its save queue
// has work pending. An old view's delayed response cannot overwrite another view.
export function GiaoDienNhatKy({ banDau, giaoDien, dangChonId, loiBanDau, bang }: Props) {
  const [views, setViews] = useState(giaoDien)
  const [selected, setSelected] = useState(dangChonId ?? '')
  const [config, setConfig] = useState(banDau)
  const configRef = useRef(banDau)
  const [saving, setSaving] = useState(false)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [notice, setNotice] = useState(loiBanDau ?? '')
  const [name, setName] = useState('')
  const [mode, setMode] = useState<'create' | 'rename' | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const current = views.find(view => view.id === selected)
  const updateConfig = useCallback((value: TuyChonCot) => { configRef.current = value }, [])
  const locked = busy || saving

  async function refresh(preferred?: string) {
    const result = await docDanhSachGiaoDien()
    if (result.loi) { setNotice(result.loi); return }
    setViews(result.giaoDien)
    const next = result.giaoDien.find(view => view.id === preferred)
      ?? result.giaoDien.find(view => view.id === result.dangChonId)
    setSelected(next?.id ?? '')
    // Metadata-only refreshes must not replace the editor's unsaved draft.
    if (next && next.id !== selected) { setConfig(next.tuyChon); configRef.current = next.tuyChon }
  }
  function choose(id: string) {
    if (locked) return
    const next = views.find(view => view.id === id)
    if (!next) return
    setViews(previous => previous.map(view => view.id === selected ? { ...view, tuyChon: configRef.current } : view))
    setSelected(id); setConfig(next.tuyChon); configRef.current = next.tuyChon
    setMode(null); setConfirmDelete(false); setNotice('')
  }
  async function mutate(task: () => Promise<void>) {
    if (busyRef.current || saving) return
    busyRef.current = true; setBusy(true)
    try { await task() } catch { setNotice('Không kết nối được máy chủ. Vui lòng thử lại.') }
    finally { busyRef.current = false; setBusy(false) }
  }
  async function saveName() {
    await mutate(async () => {
      const result = mode === 'rename' && selected
        ? await doiTenGiaoDienNhatKy(selected, name)
        : await taoGiaoDienNhatKy(name, configRef.current)
      setNotice(result.thongBao)
      if (result.ok) {
        setMode(null); setName('')
        await refresh('giaoDien' in result ? result.giaoDien?.id : selected)
      }
    })
  }

  return <div>
    <div className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <label className="field min-w-48">Giao diện nhật ký
        <select className="input" aria-label="Giao diện nhật ký" value={selected} disabled={locked} onChange={event => choose(event.target.value)}>
          {!views.length && <option value="">Giao diện hiện tại</option>}
          {views.map(view => <option key={view.id} value={view.id}>{view.ten}{view.laMacDinh ? ' (mặc định)' : ''}</option>)}
        </select>
      </label>
      <button type="button" className="btn btn-secondary" disabled={locked || views.length >= 20} onClick={() => { setMode('create'); setName(''); setConfirmDelete(false) }}>Lưu thành giao diện mới</button>
      <button type="button" className="btn btn-secondary" disabled={locked || !selected} onClick={() => { setMode('rename'); setName(current?.ten ?? ''); setConfirmDelete(false) }}>Đổi tên giao diện</button>
      <button type="button" className="btn btn-secondary" disabled={locked || !selected || current?.laMacDinh} onClick={() => void mutate(async () => {
        const result = await datMacDinhGiaoDienNhatKy(selected); setNotice(result.thongBao)
        if (result.ok) setViews(previous => previous.map(view => ({ ...view, laMacDinh: view.id === selected })))
      })}>Đặt làm mặc định</button>
      <button type="button" className="btn btn-secondary" disabled={locked || !selected || current?.laMacDinh || views.length <= 1} onClick={() => { setConfirmDelete(true); setMode(null) }}>Xóa giao diện</button>
      <p className="basis-full text-xs text-slate-500">Mỗi giao diện lưu cột ẩn/hiện, thứ tự, độ rộng và số dòng. Khi mở lại trang sẽ dùng giao diện mặc định; Excel dùng giao diện đang chọn.</p>
      {mode && <form className="flex basis-full flex-wrap items-end gap-2" onSubmit={event => { event.preventDefault(); void saveName() }}>
        <label className="field grow">Tên giao diện<input className="input" aria-label="Tên giao diện" value={name} onChange={event => setName(event.target.value)} required maxLength={80} disabled={locked} /></label>
        <button className="btn btn-primary" disabled={locked || !name.trim()}>Lưu tên giao diện</button>
        <button type="button" className="btn btn-secondary" disabled={locked} onClick={() => setMode(null)}>Hủy</button>
      </form>}
      {confirmDelete && <div className="notice flex basis-full flex-wrap items-center gap-3" role="alert">
        <span>Xóa giao diện “{current?.ten}”? Không xóa giao dịch hoặc dữ liệu tài chính.</span>
        <button type="button" className="btn btn-secondary" disabled={locked} onClick={() => void mutate(async () => {
          const result = await xoaGiaoDienNhatKy(selected); setNotice(result.thongBao)
          if (result.ok) { setConfirmDelete(false); await refresh() }
        })}>Xác nhận xóa giao diện</button>
        <button type="button" className="btn btn-secondary" onClick={() => setConfirmDelete(false)}>Hủy</button>
      </div>}
      {notice && <p role="status" className="basis-full text-sm text-slate-700">{notice}</p>}
    </div>
    <div inert={busy} aria-busy={busy}>
    {bang ? <BangNhatKy key={selected || 'legacy'} {...bang} banDau={config} giaoDienId={selected || undefined} onTuyChon={updateConfig} onDangLuu={setSaving} />
      : <ChinhCot key={selected || 'legacy'} banDau={config} loiBanDau={null} giaoDienId={selected || undefined} onTuyChon={updateConfig} onDangLuu={setSaving} />}
    </div>
  </div>
}
