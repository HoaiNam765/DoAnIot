const {test}=require('node:test'),assert=require('node:assert/strict')
const {validateExamInput,beforeExamStart,examStatus}=require('../lib/lich_thi')
const ca={ten_mon:'Mã nguồn mở',ngay:'2026-10-23',gio_bat_dau:'22:55',gio_ket_thuc:'23:45',ma_phong:'A104'}
test('Không tạo ca có giờ kết thúc trước hoặc bằng giờ bắt đầu',()=>{
 for(const end of ['12:45','22:55'])assert.throws(()=>validateExamInput({...ca,gio_ket_thuc:end}),/phải lớn hơn/)
 assert.equal(validateExamInput(ca).gio_ket_thuc,'23:45')
})
test('Từ chối ngày/giờ sai, chuẩn hóa giờ có giây',()=>{
 for(const patch of [{ngay:'2026-02-30'},{gio_bat_dau:'25:00'},{gio_ket_thuc:'23:99'},{ten_mon:''}])assert.throws(()=>validateExamInput({...ca,...patch}))
 assert.equal(validateExamInput({...ca,gio_bat_dau:'22:55:00'}).gio_bat_dau,'22:55')
})
test('Ca chưa bắt đầu được đăng ký từ ngày trước; đóng đăng ký đúng giờ bắt đầu',()=>{
 const c={...ca,gio_bat_dau:'12:00',gio_ket_thuc:'13:00'}
 for(const now of ['2026-10-22T11:00:00','2026-10-23T11:59:59'])assert.equal(beforeExamStart(c,new Date(now).getTime()),true)
 for(const now of ['2026-10-23T12:00:00','2026-10-23T12:10:00','2026-10-24T11:00:00'])assert.equal(beforeExamStart(c,new Date(now).getTime()),false)
})
test('Function tạo ca gửi lỗi về UI, không chuyển SQL sai xuống database',()=>{
 const f=require('../flows.json').find(n=>n.type==='function'&&n.name==='SQL ca thi')
 const run=new Function('msg',f.func)
 const bad=run({payload:{...ca,gio_ket_thuc:'12:45'}})
 assert.equal(bad[0],null);assert.match(bad[1].payload,/phải lớn hơn/)
 const good=run({payload:ca});assert.equal(good[1],null);assert.match(good[0].topic,/INSERT INTO ca_thi/)
})
test('Trạng thái ca 12h: chuẩn bị mở, đang mở và đóng ngay khi quá 12h15',()=>{
 const c={...ca,gio_bat_dau:'12:00',gio_ket_thuc:'14:00'},at=t=>new Date('2026-10-23T'+t).getTime()
 assert.equal(examStatus(c,at('11:59:59')).trang_thai,'Chuẩn bị mở')
 assert.equal(examStatus(c,at('12:00:00')).trang_thai,'Đang mở')
 assert.equal(examStatus(c,at('12:15:00')).trang_thai,'Đang mở')
 assert.equal(examStatus(c,at('12:15:00.001')).trang_thai,'Đã đóng')
 assert.equal(examStatus(c,new Date('2026-10-24T00:00:00').getTime()).trang_thai,'Đã đóng')
 assert.equal(examStatus({...c,gio_ket_thuc:'12:05'},at('12:05:00')).trang_thai,'Đã đóng')
 assert.equal(examStatus({...c,gio_ket_thuc:'10:00'},at('11:50:00')).ma_trang_thai,'LOI_LICH')
})
test('RFID cũng từ chối sau 15 phút, đồng nhất nhãn ca và camera',()=>{
 const vm=require('vm'),code=require('../flows.json').find(n=>n.type==='function'&&n.name==='Áp luật R1 R2 R4 + phòng').func
 const check=time=>{
  const now=new Date('2026-10-23T'+time).getTime()
  class Clock extends Date {constructor(...args){super(...(args.length?args:[now]))}static now(){return now}}
  // Thẻ + khuôn mặt bắt buộc: thẻ hợp lệ thì chờ camera, kết quả luật (HOP_LE/MUON) nằm trong yêu cầu đang chờ
  const cho={}
  const context={Date:Clock,global:{get:()=>false},flow:{get:()=>cho,set:()=>{}},msg:{yc:{ma_cong:'gate01',uid:'01:02:03:04'},payload:[{ma_ca:1,mssv:'N21_01',ho_ten:'A',da_dang_ky_mat:1,gio_bat_dau:'12:00',gio_ket_thuc:'14:00',ma_cong:'gate01',ma_phong:'A104',da_vao:0}]}}
  const kq=vm.runInNewContext('(function(){'+code+'})()',context)[0].payload.ket_qua
  return kq==='CHO_CAMERA'?Object.values(cho)[0].qd.ket_qua:kq
 }
 assert.equal(check('12:15:00'),'MUON')
 assert.equal(check('12:15:01'),'QUA_MUON')
})
