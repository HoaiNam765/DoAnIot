// Kiểm thử chức năng xóa ca thi (thêm ngày 04/12/2026): xóa ca và đăng ký dự thi, giữ lịch sử quẹt thẻ,
// hỏi xác nhận khi ca đã có lượt quẹt hoặc đang diễn ra, không xóa khi còn lượt chờ đối soát.
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {EventEmitter}=require('events')
const fs=require('fs'),os=require('os'),path=require('path')
const {DiemDanhCamera}=require('../lib/diem_danh_camera')

class Broker extends EventEmitter {
 constructor(){super();this.connected=true}
 publish(){}
 subscribe(){}
 end(_force,_opts,done){done()}
}

// Giờ máy giả: 07/12/2026 08:00
async function fixture(t,now=new Date('2026-12-07T08:00:00').getTime()){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'n21-xoa-ca-'))
 const s=new DiemDanhCamera({root:dir,dataset:path.join(dir,'dataset'),client:new Broker(),clock:()=>now,noTimer:true,onError:e=>{throw e}})
 t.after(async()=>{await s.close();fs.rmSync(dir,{recursive:true,force:true})})
 await s.ready
 await s.exec(fs.readFileSync(path.resolve(__dirname,'../csdl/schema.sql'),'utf8'))
 await s.exec(`INSERT INTO ca_thi VALUES(40,'Chua co gi','2026-12-08','09:00','10:00','A104');
 INSERT INTO ca_thi VALUES(41,'Co dang ky','2026-12-08','13:00','14:00','A104');
 INSERT INTO ca_thi VALUES(42,'Da thi','2026-12-06','09:00','10:00','A104');
 INSERT INTO ca_thi VALUES(43,'Sap mo cong','2026-12-07','08:20','09:20','A104');
 INSERT INTO ca_thi VALUES(44,'Cho doi soat','2026-12-06','13:00','14:00','A104');
 INSERT INTO dang_ky_thi VALUES(41,'N21_01'),(41,'N21_02'),(42,'N21_01'),(42,'N21_02'),(44,'N21_03');
 INSERT INTO diem_danh(thoi_gian,ma_cong,uid,mssv,ma_ca,ket_qua,diem_giong) VALUES
  ('2026-12-06 08:55:00','gate01','01:02:03:04','N21_01',42,'HOP_LE',0.71),
  ('2026-12-06 08:57:00','gate01','11:22:33:44','N21_02',42,'SAI_NGUOI',0.12);
 INSERT INTO camera_vao(ma_ca,mssv,ma_lenh,trang_thai,thoi_gian,du_lieu) VALUES
  (42,'N21_01','lenh-42','DA_VAO','2026-12-06 08:55:00','{}'),
  (44,'N21_03','lenh-44','CAN_KIEM_TRA',NULL,'{}');`)
 return s
}
const dem=async(s,sql)=>(await s.all(sql))[0].n

test('Xóa ca chưa có lượt quẹt: không cần xác nhận, xóa luôn đăng ký; mã ca không bị dùng lại',async t=>{
 const s=await fixture(t)
 assert.match((await s.deleteExam({ma_ca:40})).text,/^Đã xóa ca 40 \(Chua co gi, 08\/12\/2026 09:00–10:00\)\.$/)
 const r=await s.deleteExam({ma_ca:41})
 assert.equal(r.so_dang_ky,2)
 assert.match(r.text,/Đã xóa ca 41 .*, bỏ 2 đăng ký dự thi\.$/)
 assert.equal(await dem(s,'SELECT COUNT(*) AS n FROM ca_thi WHERE ma_ca IN (40,41)'),0)
 assert.equal(await dem(s,'SELECT COUNT(*) AS n FROM dang_ky_thi WHERE ma_ca=41'),0)
 // Ca tạo sau không lấy lại mã 40, 41 (AUTOINCREMENT), nên lịch sử cũ không bị gắn nhầm vào ca mới
 const moi=await s.run("INSERT INTO ca_thi(ten_mon,ngay,gio_bat_dau,gio_ket_thuc,ma_phong) VALUES('Moi','2026-12-09','09:00','10:00','A104')")
 assert.equal(moi.id,45)
 await assert.rejects(s.deleteExam({ma_ca:40}),/Không tìm thấy ca thi/)
 await assert.rejects(s.deleteExam({ma_ca:'abc'}),/Mã ca không hợp lệ/)
})

test('Ca đã có lượt quẹt phải xác nhận; xóa xong vẫn giữ lịch sử quẹt thẻ',async t=>{
 const s=await fixture(t)
 await assert.rejects(s.deleteExam({ma_ca:42}),/^Error: Ca 42 đã có 2 lượt quẹt thẻ\. Cần xác nhận lần nữa mới xóa\.$/)
 assert.equal(await dem(s,'SELECT COUNT(*) AS n FROM ca_thi WHERE ma_ca=42'),1)
 const r=await s.deleteExam({ma_ca:42,xac_nhan:true})
 assert.match(r.text,/, bỏ 2 đăng ký dự thi; 2 lượt quẹt thẻ vẫn giữ trong lịch sử\.$/)
 assert.equal(await dem(s,'SELECT COUNT(*) AS n FROM ca_thi WHERE ma_ca=42'),0)
 assert.equal(await dem(s,'SELECT COUNT(*) AS n FROM dang_ky_thi WHERE ma_ca=42'),0)
 assert.equal(await dem(s,'SELECT COUNT(*) AS n FROM diem_danh WHERE ma_ca=42'),2)
 assert.equal(await dem(s,'SELECT COUNT(*) AS n FROM camera_vao WHERE ma_ca=42'),1)
})

test('Ca đang trong giờ mở cổng phải xác nhận; còn lượt chờ đối soát thì không xóa',async t=>{
 const s=await fixture(t)
 // 08:00 đã qua mốc 30 phút trước giờ bắt đầu 08:20
 await assert.rejects(s.deleteExam({ma_ca:43}),/Ca 43 đang trong giờ mở cổng hoặc đang thi\. Cần xác nhận/)
 await s.deleteExam({ma_ca:43,xac_nhan:true})
 assert.equal(await dem(s,'SELECT COUNT(*) AS n FROM ca_thi WHERE ma_ca=43'),0)
 await assert.rejects(s.deleteExam({ma_ca:44,xac_nhan:true}),/Ca 44 còn 1 lượt vào cổng đang chờ xác nhận hoặc đối soát/)
 assert.equal(await dem(s,'SELECT COUNT(*) AS n FROM ca_thi WHERE ma_ca=44'),1)
 assert.equal(await dem(s,'SELECT COUNT(*) AS n FROM dang_ky_thi WHERE ma_ca=44'),1)
})

test('Danh sách ca có số đăng ký, số lượt quẹt, cờ đang diễn ra; gọi được qua API delete-exam',async t=>{
 const s=await fixture(t)
 const ds=Object.fromEntries((await s.exams(true)).map(c=>[c.ma_ca,c]))
 assert.deepEqual([ds[41].so_dang_ky,ds[41].so_luot,ds[41].dang_dien_ra],[2,0,false])
 assert.deepEqual([ds[42].so_dang_ky,ds[42].so_luot,ds[42].dang_dien_ra],[2,2,false])
 assert.equal(ds[43].dang_dien_ra,true)
 assert.match((await s.handle('POST','delete-exam',{},{ma_ca:41})).text,/Đã xóa ca 41/)
 await assert.rejects(s.handle('POST','delete-exam',{},{ma_ca:42,xac_nhan:false}),/Cần xác nhận/)
 assert.equal((await s.exams(true)).some(c=>c.ma_ca===41),false)
})
