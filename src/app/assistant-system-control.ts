import { applyEnaAppearancePatch, type Appearance } from './AppearanceSettings'

const normalize = (value: string) => value.toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')

function changeNumber(current: number, prompt: string, increase: boolean, min: number, max: number, step: number) {
  const strong = /(toi da|het muc|cao nhat|manh hon nhieu|rat nhieu)/.test(normalize(prompt))
  const delta = strong ? max - min : step
  return Math.max(min, Math.min(max, current + (increase ? delta : -delta)))
}

/** Allow-listed in-app controller. It never opens salon tables or writes business records. */
export function executeEnaSystemControl(prompt: string): string | null {
  const q = normalize(prompt)
  const appearanceIntent = /(giao dien|mau sac|mau sang trang|bang mau|video nen|video phia sau|nen phia sau|do net|sac net|ro net|bi mo|do sang|tuong phan|bao hoa|trong suot|font|co chu|kich thuoc chu|chu ghi chu|mau chu|vien|duong vien|o chat|khung chat|chat|ten tinh nang|icon 3d|bieu tuong 3d|them icon)/.test(q)
  if (!appearanceIntent) return null

  const current = (() => {
    try { return JSON.parse(localStorage.getItem('salon-appearance-v1') || '{}') as Partial<Appearance> } catch { return {} }
  })()
  const patch: Partial<Appearance> = {}
  const setPreset = (preset: string, values: Partial<Appearance>) => Object.assign(patch, values, { preset })

  if (/(vang.*do.*tim|do.*tim.*vang|vang do tim)/.test(q)) {
    setPreset('jewel', { accent: '#d5b477', panel: '#261b2b', text: '#f3e8df', muted: '#c9b9c4', border: '#b99ac4' })
  } else if (/(xanh ngoc|ngoc luc bao)/.test(q)) {
    setPreset('emerald', { accent: '#75d2b0', panel: '#17332d', text: '#e7f7ef', muted: '#b3d1c5', border: '#65b99a' })
  } else if (/(tim thach anh|mau tim)/.test(q)) {
    setPreset('amethyst', { accent: '#d0a8ff', panel: '#291f3d', text: '#f3edff', muted: '#c5b9db', border: '#a78bd0' })
  } else if (/(do ruby|mau do)/.test(q)) {
    setPreset('ruby', { accent: '#ff9b9b', panel: '#351c29', text: '#fff0ef', muted: '#d8b7c0', border: '#c76a78' })
  } else if (/(xanh dai duong|mau xanh duong)/.test(q)) {
    setPreset('ocean', { accent: '#66c5df', panel: '#142b3b', text: '#e7f5fb', muted: '#a9c5d4', border: '#579dbb' })
  }

  const brightness = Number(current.brightness ?? 58)
  const contrast = Number(current.contrast ?? 108)
  const saturation = Number(current.saturation ?? 65)
  const sharpness = Number(current.sharpness ?? 5)
  const overlay = Number(current.overlay ?? 78)
  const fontSize = Number(current.fontSize ?? 14)

  if (/(do net|sac net|ro net|bi mo|hinh anh mo|video mo)/.test(q) && /(tang|ro hon|sac net|bot mo|giam mo|cai thien|chinh lai)/.test(q)) {
    patch.sharpness = /(mot chut|nhe nhe|ti thoi)/.test(q) ? changeNumber(sharpness, q, true, 0, 5, 0.5) : 5
  }
  if (/(do sang|sang hon|toi hon)/.test(q)) patch.brightness = changeNumber(brightness, q, !/(giam|ha xuong|toi hon)/.test(q), 20, 150, 10)
  if (/(tuong phan)/.test(q)) patch.contrast = changeNumber(contrast, q, !/(giam|ha xuong|thap hon)/.test(q), 50, 180, 10)
  if (/(bao hoa|dam mau|nhat mau)/.test(q)) patch.saturation = changeNumber(saturation, q, !/(giam|nhat mau)/.test(q), 0, 180, 10)
  if (/(trong suot|xuyen qua)/.test(q)) patch.overlay = changeNumber(overlay, q, /(tang|nhieu hon|ro video hon)/.test(q), 25, 95, 8)
  if (/(co chu|kich thuoc chu|chu ghi chu|chu lon hon|chu nho hon)/.test(q) && /(tang|lon hon|nho hon|giam)/.test(q)) {
    patch.fontSize = changeNumber(fontSize, q, !/(nho hon|giam)/.test(q), 11, 20, 2)
  }
  if (/(chu dam hon|dam chu|do dam)/.test(q)) patch.fontWeight = 600
  if (/(chu mong hon)/.test(q)) patch.fontWeight = 400
  if (/(vien|duong vien|khung|o chat)/.test(q) && /(chat|ena|cua chung ta)/.test(q)) {
    if (/(den ong|den bong|den nhu guong|den)/.test(q)) patch.chatBorder = '#171717'
    else if (/(vang kim|vang)/.test(q)) patch.chatBorder = '#d5b477'
    else if (/(trang bac|bac)/.test(q)) patch.chatBorder = '#cbd2d8'
    else if (/(do ruby|do)/.test(q)) patch.chatBorder = '#9b263d'
  }
  if (/(chu mau vang|mau chu vang)/.test(q)) patch.noteColor = '#f2cf78'
  if (/(chu mau trang|mau chu trang)/.test(q)) patch.noteColor = '#f5f1ec'
  if (/(chu mau hong|mau chu hong)/.test(q)) patch.noteColor = '#ffacd0'
  if (/(ena|tro ly quan ly tiem)/.test(q) && /(sang trang|trang sang|mau trang|trang tinh|trang ro)/.test(q)) {
    patch.text = '#ffffff'
    patch.muted = '#f5f5f5'
  }

  if (!Object.keys(patch).length) {
    if (/(doi ten|ten tinh nang|icon 3d|bieu tuong 3d|them icon)/.test(q)) return 'Dạ, em hiểu anh muốn chỉnh tên tính năng hoặc biểu tượng. Đây là thay đổi mã nguồn, không phải thông số giao diện hiện tại; em chưa tự sửa trong phiên này. Em sẽ không báo đã hoàn thành khi chưa có mã nguồn được kiểm thử và phát hành.'
    return 'Dạ, em hiểu anh đang muốn chỉnh giao diện ứng dụng. Anh cho em biết cụ thể muốn đổi màu nào, hoặc tăng/giảm thông số nào nhé. Em chưa thay đổi gì.'
  }

  try {
    const saved = applyEnaAppearancePatch(patch)
    const changes: string[] = []
    if (patch.preset) changes.push('bảng màu ' + (patch.preset === 'jewel' ? 'Vàng · Đỏ · Tím' : patch.preset))
    if (patch.sharpness !== undefined) changes.push('độ nét video nền ' + saved.sharpness.toFixed(1) + '/5')
    if (patch.brightness !== undefined) changes.push('độ sáng ' + saved.brightness + '%')
    if (patch.contrast !== undefined) changes.push('tương phản ' + saved.contrast + '%')
    if (patch.saturation !== undefined) changes.push('độ bão hòa ' + saved.saturation + '%')
    if (patch.overlay !== undefined) changes.push('lớp phủ ' + saved.overlay + '%')
    if (patch.fontSize !== undefined) changes.push('cỡ chữ ' + saved.fontSize + ' px')
    if (patch.fontWeight !== undefined) changes.push('độ đậm chữ ' + saved.fontWeight)
    if (patch.noteColor !== undefined) changes.push('màu chữ ghi chú')
    if (patch.text !== undefined) changes.push('chữ tiêu đề ENA màu trắng sáng')
    if (patch.chatBorder !== undefined) changes.push('viền khung chat ENA ' + (patch.chatBorder === '#171717' ? 'đen óng' : 'theo màu đã chọn'))
    return 'Dạ anh, em đã áp dụng và lưu ' + changes.join(', ') + ' trên thiết bị này. Anh có thể mở Cài đặt → Tùy chỉnh giao diện để kiểm tra. Thay đổi này chỉ tác động phần hiển thị, không đọc, sửa hoặc xóa dữ liệu salon.'
  } catch (error) {
    return 'Em chưa thể áp dụng cài đặt: ' + (error instanceof Error ? error.message : 'lỗi không xác định') + '. Dữ liệu salon không bị ảnh hưởng.'
  }
}
