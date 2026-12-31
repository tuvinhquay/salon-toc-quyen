import { useEffect, useMemo, useState } from 'react'
import { Check, RotateCcw, Palette, Video, Type } from 'lucide-react'

export type Appearance = {
  preset: string
  accent: string
  panel: string
  text: string
  muted: string
  border: string
  chatBorder: string
  brightness: number
  contrast: number
  saturation: number
  sharpness: number
  overlay: number
  font: string
  fontSize: number
  fontWeight: number
  noteColor: string
  pageTitle: string
  sectionTitle: string
  fieldLabel: string
  fieldValue: string
  placeholder: string
  sidebarBackground: string
  sidebarText: string
  cardBackground: string
  cardText: string
  tableHeader: string
  buttonText: string
  badgeBackground: string
  badgeText: string
  inputBackground: string
  inputBorder: string
  navActiveBackground: string
  navActiveText: string
}
const defaults: Appearance = {
  preset: 'jewel',
  accent: '#d5b477',
  panel: '#261b2b',
  text: '#f3e8df',
  muted: '#c9b9c4',
  border: '#d5b477',
  chatBorder: '#171717',
  brightness: 88,
  contrast: 108,
  saturation: 105,
  sharpness: 5,
  overlay: 42,
  font: 'Inter',
  fontSize: 14,
  fontWeight: 500,
  noteColor: '#eadde0',
  pageTitle: '#ffffff',
  sectionTitle: '#f3e8df',
  fieldLabel: '#201b17',
  fieldValue: '#171411',
  placeholder: '#716960',
  sidebarBackground: '#211827',
  sidebarText: '#ffffff',
  cardBackground: '#f8f2e9',
  cardText: '#201b17',
  tableHeader: '#3a2b3b',
  buttonText: '#17121b',
  badgeBackground: '#ead7b5',
  badgeText: '#352719',
  inputBackground: '#ffffff',
  inputBorder: '#c9b9c4',
  navActiveBackground: '#4a354b',
  navActiveText: '#ffe6b8',
}
const presets = [
  { id:'jewel', name:'Vàng · Đỏ · Tím', accent:'#d5b477', panel:'#261b2b', text:'#f3e8df', muted:'#c9b9c4', border:'#b99ac4' },
  { id:'ocean', name:'Xanh đại dương', accent:'#66c5df', panel:'#142b3b', text:'#e7f5fb', muted:'#a9c5d4', border:'#579dbb' },
  { id:'emerald', name:'Xanh ngọc', accent:'#75d2b0', panel:'#17332d', text:'#e7f7ef', muted:'#b3d1c5', border:'#65b99a' },
  { id:'ruby', name:'Đỏ ruby', accent:'#ff9b9b', panel:'#351c29', text:'#fff0ef', muted:'#d8b7c0', border:'#c76a78' },
  { id:'amethyst', name:'Tím thạch anh', accent:'#d0a8ff', panel:'#291f3d', text:'#f3edff', muted:'#c5b9db', border:'#a78bd0' },
  { id:'sunset', name:'Cam hoàng hôn', accent:'#ffc078', panel:'#38251e', text:'#fff2e4', muted:'#d7c0ad', border:'#d69a67' },
  { id:'rose', name:'Hồng phấn', accent:'#ffacd0', panel:'#382332', text:'#fff0f6', muted:'#d9bdcc', border:'#d58fb1' },
  { id:'silver', name:'Bạc · Than chì', accent:'#d4dbe5', panel:'#242832', text:'#f0f2f6', muted:'#c0c5d0', border:'#929eae' },
  { id:'forest', name:'Rừng đêm', accent:'#c2d58b', panel:'#202d25', text:'#eff5e8', muted:'#c1cbb8', border:'#91ad79' },
  { id:'oceanic', name:'Lam sapphire', accent:'#8eaaff', panel:'#1d2540', text:'#edf1ff', muted:'#b9c4e1', border:'#7d91d0' },
]
const fonts = [
  { value:'Inter', label:'Inter – hiện đại' },
  { value:'system-ui', label:'Hệ thống – dễ đọc' },
  { value:'Arial', label:'Arial – gọn gàng' },
  { value:'Georgia', label:'Georgia – cổ điển' },
  { value:'Trebuchet MS', label:'Trebuchet – mềm mại' },
  { value:'Verdana', label:'Verdana – rõ nét' },
]
function readSaved(): Appearance {
  try {
    const raw = localStorage.getItem('salon-appearance-v1')
    return raw ? { ...defaults, ...JSON.parse(raw), overlay: Math.min(45, Number(JSON.parse(raw).overlay ?? defaults.overlay)), brightness: Math.max(82, Number(JSON.parse(raw).brightness ?? defaults.brightness)), saturation: Math.max(95, Number(JSON.parse(raw).saturation ?? defaults.saturation)) } : defaults
  } catch { return defaults }
}
function applyAppearance(a: Appearance) {
  const old = document.getElementById('salon-live-appearance')
  old?.remove()
  const style = document.createElement('style')
  style.id = 'salon-live-appearance'
  style.textContent = `
    :root { --salon-gold:${a.accent}; --salon-gold-soft:${a.accent}; --salon-panel:rgba(${parseInt(a.panel.slice(1,3),16)},${parseInt(a.panel.slice(3,5),16)},${parseInt(a.panel.slice(5,7),16)},.94); --salon-text:${a.text}; --salon-muted:${a.muted}; --salon-border:color-mix(in srgb, ${a.border} 72%, transparent); --salon-chat-border:${a.chatBorder}; --salon-page-title:${a.pageTitle}; --salon-section-title:${a.sectionTitle}; --salon-field-label:${a.fieldLabel}; --salon-field-value:${a.fieldValue}; --salon-card-bg:${a.cardBackground}; --salon-card-text:${a.cardText}; --salon-sidebar-bg:${a.sidebarBackground}; --salon-sidebar-text:${a.sidebarText}; }
    .salon-video-background,.global-background-video { filter:brightness(${a.brightness/100}) contrast(${a.contrast/100}) saturate(${a.saturation/100}) blur(${5-a.sharpness}px)!important; }
    .salon-video-tint,.global-background-overlay { background:rgba(18,12,24,${a.overlay/100})!important; backdrop-filter:none!important; }
    .work-form,.record,.card,.salon-finance-panel,.salon-chart-card,.salon-bottom-summary article,.assistant-conversation-panel,.assistant-chat,.assistant-extra-panel { background:color-mix(in srgb, ${a.panel} 22%, transparent)!important; border-color:color-mix(in srgb, ${a.accent} 72%, transparent)!important; }
    .work-page .work-form,.work-page .record,.work-page .card,.work-page .guide-quick-start,.work-page .guide-topic,.work-page .guide-hero,.work-page .notice,.work-page .empty-state { background:${a.cardBackground}!important; color:${a.cardText}!important; }
    .sidebar { background:${a.sidebarBackground}!important; color:${a.sidebarText}!important; }
    .sidebar,.sidebar a,.sidebar summary,.sidebar .profile,.sidebar .profile small { color:${a.sidebarText}!important; }
    .main header h1,.work-intro h2,.salon-welcome h2 { color:${a.pageTitle}!important; }
    .salon-section-heading h3,.work-form h3,.work-form h4,.appearance-section h4,.salon-chart-title,.list-heading h3 { color:${a.sectionTitle}!important; }
    .work-form label,.work-form .field>span,.work-form legend { color:${a.fieldLabel}!important; }
    .work-form input,.work-form select,.work-form textarea,.field input,.field select,.field textarea { background:${a.inputBackground}!important; color:${a.fieldValue}!important; border-color:${a.inputBorder}!important; }
    .work-form input::placeholder,.work-form textarea::placeholder { color:${a.placeholder}!important; opacity:1!important; }
    .record,.card,.guide-quick-start,.guide-topic,.guide-hero,.notice { color:${a.cardText}!important; }
    .table thead,.data-table thead,.report-table thead { background:${a.tableHeader}!important; }
    .primary-button,.salon-period-tabs button.active,.assistant-send-button { background:linear-gradient(135deg,${a.accent},${a.border})!important; border-color:${a.accent}!important; color:${a.buttonText}!important; }
    .badge,.status-badge,.tag { background:${a.badgeBackground}!important; color:${a.badgeText}!important; }
    .sidebar .nav-group-links a.selected,.sidebar a[aria-current='page'] { background:${a.navActiveBackground}!important; color:${a.navActiveText}!important; }
    .assistant-conversation-panel,.assistant-chat { border-color:${a.chatBorder}!important; }
    .primary-button,.salon-period-tabs button.active,.assistant-send-button { background:linear-gradient(135deg,${a.accent},${a.border})!important; border-color:${a.accent}!important; color:#17121b!important; }
    .salon-shortcuts>a,.quick-action-links a,.subtle-button,.icon-button { border-color:color-mix(in srgb, ${a.border} 58%, transparent)!important; }
    .salon-welcome h2,.work-intro h2,.work-form h3,.salon-section-heading h3,.salon-chart-title b,.record b { color:${a.text}!important; }
    .assistant-page .work-intro>div>small { color:${a.text}!important; }
    .salon-welcome p,.work-intro p,.record-note,.record p,.record small,.assistant-message-body,.assistant-message-content { color:${a.noteColor}!important; }
    .work-form,.work-form input,.work-form textarea,.field,.record-note,.assistant-message-body,.assistant-message-content,.assistant-composer textarea { font-family:'${a.font}',sans-serif!important; font-size:${a.fontSize}px!important; font-weight:${a.fontWeight}!important; }
    .record-note,.assistant-message-body,.assistant-message-content,.work-form textarea { color:${a.noteColor}!important; text-shadow:0 0 .25px currentColor; }
  `
  /* ENA is the single visual source of truth. This final layer intentionally
     overrides legacy per-device light palettes saved before the global theme. */
  style.textContent += `
    :root {
      color-scheme:dark!important;
      --salon-ena-bg:#041b17;
      --salon-ena-panel:#052b23;
      --salon-ena-panel-deep:#031d19;
      --salon-ena-gold:#d5b477;
      --salon-ena-text:#fffaf0;
      --salon-ena-muted:#e5dcc9;
    }
    .content,.work-page,.work-page * { color:var(--salon-ena-text); }
    .work-page :is(.work-form,.record-list,.record,.empty-state,.notice,.card,
      .guide-topic,.guide-quick-start,.guide-bot-card,.guide-hero,.guide-topic-content,
      .guide-tips,.service-presets,.formula-panel,.service-checks,.success-message,
      .appearance-settings,.appearance-section,.appearance-preview,.appearance-palette,
      .appearance-color,.appearance-actions,.cards>.card) {
      background:linear-gradient(145deg,rgba(5,43,35,.98),rgba(3,29,25,.98))!important;
      color:var(--salon-ena-text)!important;
      border:1px solid rgba(213,180,119,.62)!important;
      box-shadow:0 10px 26px rgba(0,0,0,.24),inset 0 1px 0 rgba(255,255,255,.045)!important;
    }
    .work-page :is(.work-form,.record,.record-list,.card,.notice,.guide-topic,
      .guide-quick-start,.guide-bot-card,.guide-hero,.guide-topic-content,
      .guide-tips,.appearance-settings,.appearance-section,.appearance-preview,
      .appearance-palette,.appearance-color,.appearance-actions) :is(h1,h2,h3,h4,
      p,small,label,legend,span,b,strong,li,summary,code) {
      color:var(--salon-ena-text)!important;
      text-shadow:0 1px 2px rgba(0,0,0,.38)!important;
    }
    .work-page :is(.record-note,.work-form small,.record p,.record small,
      .notice p,.card p,.field,.field label,.field>span,.appearance-heading p) {
      color:var(--salon-ena-muted)!important;
    }
    .work-page :is(input:not([type=color]):not([type=range]),select,textarea),
    .work-page .field :is(input,select,textarea),
    .work-page .list-heading input,.work-page .guide-search input {
      background:rgba(2,23,20,.98)!important;
      color:var(--salon-ena-text)!important;
      -webkit-text-fill-color:var(--salon-ena-text)!important;
      caret-color:#f0d9a6!important;
      border:1px solid rgba(213,180,119,.78)!important;
    }
    .work-page :is(input,textarea,select)::placeholder {
      color:#c7bda9!important;-webkit-text-fill-color:#c7bda9!important;opacity:1!important;
    }
    .work-page select option {background:#062820!important;color:#fffaf0!important}
    .work-page .primary-button {
      background:linear-gradient(145deg,#f0d39a,#c69d59)!important;
      color:#2d2115!important;border:1px solid #f0d9a6!important;
    }
    .work-page .subtle-button,.work-page .icon-button,.work-page .appearance-palette {
      background:rgba(255,255,255,.055)!important;
      color:#fffaf0!important;border:1px solid rgba(213,180,119,.62)!important;
    }
    .work-page .appearance-palette.active {
      background:rgba(213,180,119,.20)!important;border-color:#f0d9a6!important;
    }
    .work-page .appearance-heading .eyebrow,
    .work-page .appearance-saved,
    .work-page .appearance-section h4,
    .work-page .appearance-range-grid label b {
      color:#f0d9a6!important;
    }
    .work-page input[type=range],.work-page input[type=checkbox] {accent-color:#d5b477}
    .work-page input[type=color] {background:rgba(2,23,20,.98)!important}
  `
  /* Final global accessibility layer: override old per-device palettes on every route. */
  style.textContent += `
    :root { color-scheme:dark!important; }
    .shell,.main,.main header,.content,.content *,
    .assistant-page,.assistant-page *, .module-page,.module-page * {
      color:#fffaf0!important;
    }
    .content :is(.record-note,.field,.field label,.field>span,
      .work-intro p,.record p,.record small,.work-form>small,
      .notice p,.card p,.assistant-privacy-note,.assistant-memory p,
      .assistant-memory small,.assistant-chat-meta,.assistant-adviser-note,
      .appearance-heading p,.appearance-section p) {
      color:#e5dcc9!important;
    }
    .content :is(.work-form,.record,.record-list,.empty-state,.notice,.card,
      .module-page,.assistant-status-row,.assistant-chat,.assistant-composer,
      .assistant-memory,.assistant-message-body,.appearance-settings,
      .appearance-section,.appearance-preview,.appearance-palette,
      .appearance-color,.appearance-actions,.work-intro) {
      background:linear-gradient(145deg,rgba(5,43,35,.97),rgba(3,29,25,.98))!important;
      border-color:rgba(213,180,119,.62)!important;
    }
    .content :is(input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]),
      select,textarea) {
      background:rgba(2,23,20,.98)!important;
      color:#fffaf0!important;
      -webkit-text-fill-color:#fffaf0!important;
      border-color:rgba(213,180,119,.78)!important;
    }
    .content :is(input,textarea,select)::placeholder {
      color:#c7bda9!important;-webkit-text-fill-color:#c7bda9!important;opacity:1!important;
    }
    .sidebar {background:rgba(3,29,25,.98)!important}
    .sidebar :is(.brand,.brand b,.muted-label,.nav-group summary,.nav-group-links a,
      .profile b,.profile small) {color:#fffaf0!important}
    .sidebar .nav-group-links a.selected,.sidebar a[aria-current=page] {
      background:rgba(213,180,119,.18)!important;color:#fffaf0!important;
      border:1px solid rgba(213,180,119,.7)!important;
    }
    .assistant-chat {background:rgba(2,23,20,.92)!important}
    .assistant-message-body,.assistant-message-content,
    .assistant-message-body :is(p,small,strong) {color:#fffaf0!important}
    .assistant-message.user .assistant-message-body {background:#164b3e!important}
  `
  document.head.appendChild(style)
}

/** Apply a validated ENA appearance change without touching salon business data. */
export function applyEnaAppearancePatch(patch: Partial<Appearance>): Appearance {
  const current = readSaved()
  const next: Appearance = { ...current, ...patch }
  const hex = /^#[0-9a-f]{6}$/i
  for (const key of ['accent', 'panel', 'text', 'muted', 'border', 'chatBorder', 'noteColor', 'pageTitle', 'sectionTitle', 'fieldLabel', 'fieldValue', 'placeholder', 'sidebarBackground', 'sidebarText', 'cardBackground', 'cardText', 'tableHeader', 'buttonText', 'badgeBackground', 'badgeText', 'inputBackground', 'inputBorder', 'navActiveBackground', 'navActiveText'] as const) {
    if (patch[key] !== undefined && !hex.test(String(patch[key]))) throw new Error('Màu giao diện không hợp lệ.')
  }
  const ranges: Record<string, [number, number]> = {
    brightness: [20, 150], contrast: [50, 180], saturation: [0, 180],
    sharpness: [0, 5], overlay: [25, 95], fontSize: [11, 20], fontWeight: [400, 700],
  }
  for (const [key, [min, max]] of Object.entries(ranges)) {
    const candidate = (next as unknown as Record<string, unknown>)[key]
    if (typeof candidate !== 'number' || !Number.isFinite(candidate) || candidate < min || candidate > max) {
      throw new Error('Thông số giao diện nằm ngoài giới hạn an toàn: ' + key)
    }
  }
  if (![400, 500, 600, 700].includes(next.fontWeight)) throw new Error('Độ đậm chữ chưa được hỗ trợ.')
  if (!['Inter', 'system-ui', 'Arial', 'Georgia', 'Trebuchet MS', 'Verdana'].includes(next.font)) throw new Error('Kiểu chữ chưa được hỗ trợ.')
  try { localStorage.setItem('salon-appearance-v1', JSON.stringify(next)) }
  catch { throw new Error('Không thể lưu cài đặt giao diện trên thiết bị này.') }
  applyAppearance(next)
  window.dispatchEvent(new CustomEvent('ena-appearance-updated', { detail: next }))
  return next
}

export function AppearanceSettings() {
  const [value,setValue] = useState<Appearance>(readSaved)
  const [saved,setSaved] = useState(true)
  const selected = useMemo(()=>presets.find(p=>p.id===value.preset),[value.preset])
  useEffect(()=>{
    applyAppearance(value)
    try { localStorage.setItem('salon-appearance-v1',JSON.stringify(value)); setSaved(true) } catch { setSaved(false) }
  },[value])
  useEffect(() => {
    const syncFromEna = () => { setValue(readSaved()); setSaved(true) }
    window.addEventListener('ena-appearance-updated', syncFromEna)
    return () => window.removeEventListener('ena-appearance-updated', syncFromEna)
  }, [])
  function patch(p: Partial<Appearance>) { setValue(v=>({...v,...p})); setSaved(false) }
  function choosePreset(p: typeof presets[number]) { patch({preset:p.id,accent:p.accent,panel:p.panel,text:p.text,muted:p.muted,border:p.border}) }
  function reset() { setValue(defaults); setSaved(true) }
  return <section className="work-form appearance-settings">
    <div className="appearance-heading"><div><span className="eyebrow">CÁ NHÂN HÓA KHÔNG GIAN</span><h3><Palette size={18}/> Tùy chỉnh giao diện theo sở thích</h3><p className="record-note">Thay đổi được áp dụng ngay và tự lưu riêng trên thiết bị này. Không ảnh hưởng dữ liệu salon.</p></div><span className="appearance-saved"><Check size={14}/> {saved?'Đã lưu tự động':'Đang cập nhật'}</span></div>
    <div className="appearance-section"><h4><Palette size={16}/> 1. Bảng màu giao diện</h4><p className="record-note">Chọn một phong cách có sẵn, sau đó tinh chỉnh từng màu theo ý thích.</p>
      <div className="appearance-palettes">{presets.map(p=><button type="button" key={p.id} className={'appearance-palette'+(value.preset===p.id?' active':'')} onClick={()=>choosePreset(p)}><span className="palette-dots"><i style={{background:p.accent}}/><i style={{background:p.panel}}/><i style={{background:p.border}}/></span><b>{p.name}</b>{value.preset===p.id&&<Check size={14}/>}</button>)}</div>
      <div className="appearance-colors">
       <label className="appearance-color"><span>Màu nhấn</span><input type="color" value={value.accent} onChange={e=>patch({accent:e.target.value,preset:'custom'})}/><code>{value.accent}</code></label>
       <label className="appearance-color"><span>Màu nền thẻ</span><input type="color" value={value.panel} onChange={e=>patch({panel:e.target.value,preset:'custom'})}/><code>{value.panel}</code></label>
       <label className="appearance-color"><span>Màu chữ chính</span><input type="color" value={value.text} onChange={e=>patch({text:e.target.value,preset:'custom'})}/><code>{value.text}</code></label>
       <label className="appearance-color"><span>Màu chữ ghi chú</span><input type="color" value={value.noteColor} onChange={e=>patch({noteColor:e.target.value,preset:'custom'})}/><code>{value.noteColor}</code></label>
       <label className="appearance-color"><span>Màu viền</span><input type="color" value={value.border} onChange={e=>patch({border:e.target.value,preset:'custom'})}/><code>{value.border}</code></label>
       <label className="appearance-color"><span>Viền khung chat ENA</span><input type="color" value={value.chatBorder} onChange={e=>patch({chatBorder:e.target.value})}/><code>{value.chatBorder}</code></label>
       <label className="appearance-color"><span>Nền khu vực nội dung</span><input type="color" value={value.cardBackground} onChange={e=>patch({cardBackground:e.target.value})}/><code>{value.cardBackground}</code></label>
       <label className="appearance-color"><span>Chữ bên trong thẻ</span><input type="color" value={value.cardText} onChange={e=>patch({cardText:e.target.value})}/><code>{value.cardText}</code></label>
       <label className="appearance-color"><span>Nền thanh menu</span><input type="color" value={value.sidebarBackground} onChange={e=>patch({sidebarBackground:e.target.value})}/><code>{value.sidebarBackground}</code></label>
       <label className="appearance-color"><span>Chữ thanh menu</span><input type="color" value={value.sidebarText} onChange={e=>patch({sidebarText:e.target.value})}/><code>{value.sidebarText}</code></label>
       <label className="appearance-color"><span>Tiêu đề trang</span><input type="color" value={value.pageTitle} onChange={e=>patch({pageTitle:e.target.value})}/><code>{value.pageTitle}</code></label>
       <label className="appearance-color"><span>Tiêu đề từng khu vực</span><input type="color" value={value.sectionTitle} onChange={e=>patch({sectionTitle:e.target.value})}/><code>{value.sectionTitle}</code></label>
       <label className="appearance-color"><span>Nhãn trường nhập liệu</span><input type="color" value={value.fieldLabel} onChange={e=>patch({fieldLabel:e.target.value})}/><code>{value.fieldLabel}</code></label>
       <label className="appearance-color"><span>Nội dung trường nhập</span><input type="color" value={value.fieldValue} onChange={e=>patch({fieldValue:e.target.value})}/><code>{value.fieldValue}</code></label>
       <label className="appearance-color"><span>Chữ gợi ý trong ô nhập</span><input type="color" value={value.placeholder} onChange={e=>patch({placeholder:e.target.value})}/><code>{value.placeholder}</code></label>
       <label className="appearance-color"><span>Nền ô nhập liệu</span><input type="color" value={value.inputBackground} onChange={e=>patch({inputBackground:e.target.value})}/><code>{value.inputBackground}</code></label>
       <label className="appearance-color"><span>Viền ô nhập liệu</span><input type="color" value={value.inputBorder} onChange={e=>patch({inputBorder:e.target.value})}/><code>{value.inputBorder}</code></label>
       <label className="appearance-color"><span>Nền tiêu đề bảng</span><input type="color" value={value.tableHeader} onChange={e=>patch({tableHeader:e.target.value})}/><code>{value.tableHeader}</code></label>
       <label className="appearance-color"><span>Màu chữ nút chính</span><input type="color" value={value.buttonText} onChange={e=>patch({buttonText:e.target.value})}/><code>{value.buttonText}</code></label>
       <label className="appearance-color"><span>Nền nhãn trạng thái</span><input type="color" value={value.badgeBackground} onChange={e=>patch({badgeBackground:e.target.value})}/><code>{value.badgeBackground}</code></label>
       <label className="appearance-color"><span>Chữ nhãn trạng thái</span><input type="color" value={value.badgeText} onChange={e=>patch({badgeText:e.target.value})}/><code>{value.badgeText}</code></label>
       <label className="appearance-color"><span>Nền mục đang chọn trong menu</span><input type="color" value={value.navActiveBackground} onChange={e=>patch({navActiveBackground:e.target.value})}/><code>{value.navActiveBackground}</code></label>
       <label className="appearance-color"><span>Chữ mục đang chọn trong menu</span><input type="color" value={value.navActiveText} onChange={e=>patch({navActiveText:e.target.value})}/><code>{value.navActiveText}</code></label>
      </div>
    </div>
    <div className="appearance-section"><h4><Video size={16}/> 2. Video nền xuyên thấu</h4>
      <div className="appearance-range-grid">
       <label>Độ sáng <b>{value.brightness}%</b><input type="range" min="20" max="150" value={value.brightness} onChange={e=>patch({brightness:Number(e.target.value)})}/></label>
       <label>Tương phản <b>{value.contrast}%</b><input type="range" min="50" max="180" value={value.contrast} onChange={e=>patch({contrast:Number(e.target.value)})}/></label>
       <label>Độ bão hòa màu <b>{value.saturation}%</b><input type="range" min="0" max="180" value={value.saturation} onChange={e=>patch({saturation:Number(e.target.value)})}/></label>
       <label>Độ nét <b>{value.sharpness.toFixed(1)+'/5 · càng cao càng nét'}</b><input type="range" min="0" max="5" step=".5" value={value.sharpness} onChange={e=>patch({sharpness:Number(e.target.value)})}/></label>
       <label className="appearance-range-wide">Độ trong suốt lớp phủ <b>{100-value.overlay}% video nhìn xuyên qua</b><input type="range" min="25" max="95" value={value.overlay} onChange={e=>patch({overlay:Number(e.target.value)})}/></label>
      </div>
      <p className="record-note">Độ nét càng gần 0 px thì video càng rõ. Lớp phủ càng thấp thì video càng nhìn xuyên qua, nhưng cần giữ đủ tối để chữ dễ đọc.</p>
    </div>
    <div className="appearance-section"><h4><Type size={16}/> 3. Kiểu chữ và ghi chú</h4>
      <div className="form-grid">
       <label className="field"><span>Kiểu font chữ</span><select value={value.font} onChange={e=>patch({font:e.target.value})}>{fonts.map(f=><option key={f.value} value={f.value}>{f.label}</option>)}</select></label>
       <label className="field"><span>Cỡ chữ ghi chú: {value.fontSize}px</span><input type="range" min="11" max="20" value={value.fontSize} onChange={e=>patch({fontSize:Number(e.target.value)})}/></label>
       <label className="field"><span>Độ đậm chữ</span><select value={value.fontWeight} onChange={e=>patch({fontWeight:Number(e.target.value)})}><option value="400">Mảnh</option><option value="500">Vừa</option><option value="600">Đậm</option><option value="700">Rất đậm</option></select></label>
      </div>
      <div className="appearance-preview"><small>XEM TRƯỚC GHI CHÚ</small><p style={{fontFamily:value.font,fontSize:value.fontSize,fontWeight:value.fontWeight,color:value.noteColor}}>Đây là ví dụ ghi chú trong ứng dụng. Bạn có thể tăng cỡ chữ, độ đậm và đổi màu để nội dung dễ đọc hơn trên nền video.</p></div>
    </div>
    <div className="appearance-actions"><button type="button" className="subtle-button" onClick={reset}><RotateCcw size={15}/> Khôi phục mặc định</button><span>Đang dùng: {selected?.name??'Bảng màu tùy chỉnh'}</span></div>
  </section>
}
