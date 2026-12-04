// Kiểm thử ảnh nhận diện trong danh sách điểm danh theo ca (thêm ngày 04/12/2026).
// roster() trả thêm ảnh lượt vào đầu tiên, điểm giống, và lượt bị từ chối gần nhất trong ca.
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

test('Điểm danh theo ca: kèm ảnh lượt vào và lượt bị từ chối gần nhất, bỏ tên ảnh lạ',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'n21-anh-'))
 const s=new DiemDanhCamera({root:dir,dataset:path.join(dir,'dataset'),client:new Broker(),clock:()=>new Date('2026-12-04T19:00:00').getTime(),noTimer:true,onError:e=>{throw e}})
 t.after(async()=>{await s.close();fs.rmSync(dir,{recursive:true,force:true})})
 await s.ready
 await s.exec(fs.readFileSync(path.resolve(__dirname,'../csdl/schema.sql'),'utf8'))
 await s.exec(`INSERT INTO ca_thi VALUES(20,'Iot','2026-12-04','18:30','20:00','A104');
 INSERT INTO ca_thi VALUES(21,'Ca khac','2026-12-04','18:30','20:00','A104');
 INSERT INTO dang_ky_thi VALUES(20,'N21_01'),(20,'N21_02'),(20,'N21_03');
 INSERT INTO diem_danh(thoi_gian,ma_cong,uid,mssv,ma_ca,ket_qua,ghi_chu,diem_giong,anh) VALUES
  ('2026-12-04 18:40:00','gate01','01:02:03:04','N21_01',20,'SAI_NGUOI','Mat khong khop',0.21,'a1.jpg'),
  ('2026-12-04 18:41:00','gate01','01:02:03:04','N21_01',20,'HOP_LE','Khop khuon mat 0.72',0.72,'a2.jpg'),
  ('2026-12-04 18:42:00','gate01','01:02:03:04','N21_01',20,'DA_DIEM_DANH','',NULL,NULL),
  ('2026-12-04 18:43:00','gate01','11:22:33:44','N21_02',20,'KHONG_THAY_MAT','Camera khong thay khuon mat',NULL,'b1.jpg'),
  ('2026-12-04 18:44:00','gate01','11:22:33:44','N21_02',20,'SAI_NGUOI','Mat khong khop',0.3,'b2.jpg'),
  ('2026-12-04 18:45:00','gate01','55:66:77:88','N21_03',21,'SAI_NGUOI','',0.2,'ca_khac.jpg'),
  ('2026-12-04 18:46:00','gate01','55:66:77:88','N21_03',20,'CAMERA_LOI','',NULL,'../../bi_mat.json');`)
 const r=Object.fromEntries((await s.roster(20)).map(x=>[x.mssv,x]))
 // Đã vào: ảnh và điểm của lượt vào đầu tiên
 assert.equal(r.N21_01.gio_vao,'2026-12-04 18:41:00')
 assert.deepEqual([r.N21_01.anh_vao,r.N21_01.diem_vao],['a2.jpg',0.72])
 // Chưa vào: lượt bị từ chối gần nhất của đúng ca này, đếm số lần
 assert.equal(r.N21_02.gio_vao,null)
 assert.equal(r.N21_02.anh_vao,null)
 assert.deepEqual([r.N21_02.tu_choi.ket_qua,r.N21_02.tu_choi.anh,r.N21_02.tu_choi.diem,r.N21_02.tu_choi.so_lan],['SAI_NGUOI','b2.jpg',0.3,2])
 // Lượt ở ca khác không tính; tên ảnh không phải tệp .jpg đơn giản thì bỏ
 assert.deepEqual([r.N21_03.tu_choi.ket_qua,r.N21_03.tu_choi.so_lan,r.N21_03.tu_choi.anh],['CAMERA_LOI',1,null])
})
