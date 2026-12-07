import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Source guards deliberately do not connect to a developer/production database.
const sql = readFileSync(new URL('./031_giao_dien_nhat_ky.sql', import.meta.url), 'utf8')

describe('journal layout migration SQL guards', () => {
  it('bounds names/JSON and makes trimmed names unique case-insensitively per owner', () => {
    expect(sql).toContain('ten = btrim(ten) and length(ten) between 1 and 80')
    expect(sql).toContain('on nhat_ky_giao_dien (nguoi_dung_id, lower(btrim(ten)))')
    expect(sql).toContain("jsonb_typeof(tuy_chon) = 'object'")
    expect(sql).toContain('octet_length(tuy_chon::text) <= 8192')
    expect(sql).toContain('references nguoi_dung(id) on delete cascade')
  })

  it('copies legacy JSON wholesale, retains its table, and seeds accounts without old preferences', () => {
    expect(sql).toContain('from nguoi_dung u\nleft join tuy_chon_cot_nhat_ky p')
    expect(sql).toContain('then p.tuy_chon')
    expect(sql).toContain('where not exists (select 1 from nhat_ky_giao_dien g where g.nguoi_dung_id = u.id)')
    expect(sql).not.toMatch(/(?:drop table|delete from|update)\s+tuy_chon_cot_nhat_ky/i)
    expect(sql).not.toMatch(/p\.tuy_chon\s*->/)
  })

  it('serializes direct mutation writers and enforces 20 layouts without ownership transfers', () => {
    expect(sql).toContain('before insert or update or delete on nhat_ky_giao_dien')
    expect(sql).toContain('where id = NEW.nguoi_dung_id for update')
    expect(sql).toContain('where id = OLD.nguoi_dung_id for update')
    expect(sql).toContain('NEW.nguoi_dung_id <> OLD.nguoi_dung_id')
    expect(sql).toMatch(/count\(\*\) from nhat_ky_giao_dien where nguoi_dung_id = NEW.nguoi_dung_id\s*\) >= 20/)
  })

  it('requires exactly one default at commit while permitting atomic default switching', () => {
    expect(sql).toContain('on nhat_ky_giao_dien (nguoi_dung_id) where la_mac_dinh')
    expect(sql).toContain('create constraint trigger nhat_ky_giao_dien_mac_dinh')
    expect(sql).toContain('after insert or update or delete on nhat_ky_giao_dien')
    expect(sql).toContain('deferrable initially deferred for each row')
    expect(sql).toMatch(/where nguoi_dung_id = user_id and la_mac_dinh\s*\) <> 1/)
    // Account deletion/cascade is not mistaken for deletion of its last layout.
    expect(sql).toContain('exists (select 1 from nguoi_dung where id = user_id)')
  })
})
