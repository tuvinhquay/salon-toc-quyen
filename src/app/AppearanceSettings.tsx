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
    :root { --salon-gold:${a.accent}; --salon-gold-soft:${a.accent}; --salon-panel:rgba(${parseInt(a.panel.slice(1,3),16)},${parseInt(a.panel.slice(3,5),16)},${parseInt(a.panel.slice(5,7),16)},.94); --salon-text:${a.text}; --salon-muted:${a.muted}; --salon-border:color-mix(in srgb, ${a.border} 72%, transparent); --salon-chat-border:${a.chatBorder}; }
    .salon-video-background,.global-background-video { filter:brightness(${a.brightness/100}) contrast(${a.contrast/100}) saturate(${a.saturation/100}) blur(${5-a.sharpness}px)!important; }
    .salon-video-tint,.global-background-overlay { background:rgba(18,12,24,${a.overlay/100})!important; backdrop-filter:none!important; }
    .work-form,.record,.card,.salon-finance-panel,.salon-chart-card,.salon-bottom-summary article,.assistant-conversation-panel,.assistant-chat,.assistant-extra-panel { background:color-mix(in srgb, ${a.panel} 22%, transparent)!important; border-color:color-mix(in srgb, ${a.accent} 72%, transparent)!important; } .assistant-conversation-panel,.assistant-chat { border-color:${a.chatBorder}!important; }
    .primary-button,.salon-period-tabs button.active,.assistant-send-button { background:linear-gradient(135deg,${a.accent},${a.border})!important; border-color:${a.accent}!important; color:#17121b!important; }
    .salon-shortcuts>a,.quick-action-links a,.subtle-button,.icon-button { border-color:color-mix(in srgb, ${a.border} 58%, transparent)!important; }
    .salon-welcome h2,.work-intro h2,.work-form h3,.salon-section-heading h3,.salon-chart-title b,.record b { color:${a.text}!important; }
    .assistant-page .work-intro>div>small { color:${a.text}!important; }
    .salon-welcome p,.work-intro p,.record-note,.record p,.record small,.assistant-message-body,.assistant-message-content { color:${a.noteColor}!important; }
    .work-form,.work-form input,.work-form textarea,.field,.record-note,.assistant-message-body,.assistant-message-content,.assistant-composer textarea { font-family:'${a.font}',sans-serif!important; font-size:${a.fontSize}px!important; font-weight:${a.fontWeight}!important; }
    .record-note,.assistant-message-body,.assistant-message-content,.work-form textarea { color:${a.noteColor}!important; text-shadow:0 0 .25px currentColor; }
  `
  document.head.appendChild(style)
}

/** Apply a validated ENA appearance change without touching salon business data. */
export function applyEnaAppearancePatch(patch: Partial<Appearance>): Appearance {
  const current = readSaved()
  const next: Appearance = { ...current, ...patch }
  const hex = /^#[0-9a-f]{6}$/i
  for (const key of ['accent', 'panel', 'text', 'muted', 'border', 'chatBorder', 'noteColor'] as const) {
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
