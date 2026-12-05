'use strict'
// Hàm độc lập để dùng chung trong API, function Node-RED và kiểm thử.
function validateExamInput(input) {
    const p=input||{}
    const ten_mon=String(p.ten_mon||'').trim(), ngay=String(p.ngay||'').trim()
    const start=String(p.gio_bat_dau||'').trim(), end=String(p.gio_ket_thuc||'').trim()
    if(!ten_mon) throw new Error('Vui lòng nhập tên môn thi.')
    if(!/^\d{4}-\d{2}-\d{2}$/.test(ngay)) throw new Error('Ngày thi không hợp lệ. Hãy chọn lại ngày thi.')
    const d=new Date(ngay+'T00:00:00'),parts=ngay.split('-').map(Number)
    if(!Number.isFinite(d.getTime())||d.getFullYear()!==parts[0]||d.getMonth()+1!==parts[1]||d.getDate()!==parts[2]) throw new Error('Ngày thi không tồn tại.')
    const time=/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/
    if(!time.test(start)||!time.test(end)) throw new Error('Giờ thi không hợp lệ. Vui lòng nhập giờ từ 00:00 đến 23:59.')
    const gio_bat_dau=start.slice(0,5),gio_ket_thuc=end.slice(0,5)
    if(gio_ket_thuc<=gio_bat_dau) throw new Error(`Giờ kết thúc (${gio_ket_thuc}) phải lớn hơn giờ bắt đầu (${gio_bat_dau}) trong cùng ngày. Ca thi chưa được tạo.`)
    return {ten_mon,ngay,gio_bat_dau,gio_ket_thuc,ma_phong:String(p.ma_phong||'A104').trim().toUpperCase()}
}
function beforeExamStart(c,now) {
    return new Date(`${c.ngay}T${String(c.gio_bat_dau).slice(0,5)}:00`).getTime()>now
}
function examStatus(c,now) {
    try { validateExamInput(c) } catch { return {trang_thai:'Lịch không hợp lệ',ma_trang_thai:'LOI_LICH'} }
    const start=new Date(`${c.ngay}T${c.gio_bat_dau.slice(0,5)}:00`).getTime()
    const end=new Date(`${c.ngay}T${c.gio_ket_thuc.slice(0,5)}:00`).getTime()
    if(now>start+15*60000 || now>=end) return {trang_thai:'Đã đóng',ma_trang_thai:'DA_DONG'}
    if(now<start) return {trang_thai:'Chuẩn bị mở',ma_trang_thai:'CHUAN_BI_MO'}
    return {trang_thai:'Đang mở',ma_trang_thai:'DANG_MO'}
}
module.exports={validateExamInput,beforeExamStart,examStatus}
