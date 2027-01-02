export function formatVnd(amount: number): string { if (!Number.isFinite(amount)) throw new TypeError('Số tiền phải là số hữu hạn'); return new Intl.NumberFormat('vi-VN',{style:'currency',currency:'VND',maximumFractionDigits:0}).format(Math.round(amount)); }
export function formatVndInput(value:string):string { const digits=value.replace(/\D/g,''); if(!digits)return ''; return new Intl.NumberFormat('vi-VN',{maximumFractionDigits:0}).format(Number(digits)); }
export function parseVndInput(value:string):string { return value.replace(/\D/g,''); }
