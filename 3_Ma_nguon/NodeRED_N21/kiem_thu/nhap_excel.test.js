// Kiểm thử chức năng nhập danh sách sinh viên từ Excel vào ca thi (thêm ngày 04/12/2026).
// CSDL tạm trong thư mục tạm, MQTT giả; không đụng n21.db thật.
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {EventEmitter}=require('events')
const fs=require('fs'),os=require('os'),path=require('path')
const ExcelJS=require('exceljs')
const {DiemDanhCamera}=require('../lib/diem_danh_camera')
const {docTepExcel,taoTepMau,chuanHoaUid}=require('../lib/nhap_excel')

class Broker extends EventEmitter {
 constructor(){super();this.connected=true}
 publish(){}
 subscribe(){}
 end(_force,_opts,done){done()}
}

async function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'n21-excel-'))
 const now=new Date('2026-12-04T18:00:00').getTime()
 const service=new DiemDanhCamera({root:dir,dataset:path.join(dir,'dataset'),client:new Broker(),clock:()=>now,noTimer:true,onError:e=>{throw e}})
 await service.ready
 await service.exec(fs.readFileSync(path.resolve(__dirname,'../csdl/schema.sql'),'utf8'))
 await service.exec(`UPDATE sinh_vien SET da_dang_ky_mat=1 WHERE mssv='N21_01';
 INSERT INTO ca_thi VALUES(20,'Iot','2026-12-04','19:00','21:00','A104');
 INSERT INTO ca_thi VALUES(21,'Da bat dau','2026-12-04','17:30','19:30','A104');
 INSERT INTO dang_ky_thi VALUES(20,'N21_02');`)
 t.after(async()=>{await service.close();fs.rmSync(dir,{recursive:true,force:true})})
 return service
}

// Tạo tệp .xlsx trong bộ nhớ. dong[i] là các ô của dòng i+1; null = dòng trống.
async function tep(dong){
 const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet('DS')
 dong.forEach((d,i)=>{if(d)ws.getRow(i+1).values=d})
 return Buffer.from(await wb.xlsx.writeBuffer())
}
const b64=buf=>buf.toString('base64')

test('Chuẩn hoá mã thẻ: nhiều cách viết về một dạng, sai dạng trả null',()=>{
 assert.equal(chuanHoaUid('01:02:03:04'),'01:02:03:04')
 assert.equal(chuanHoaUid('c0-ff-ee-99'),'C0:FF:EE:99')
 assert.equal(chuanHoaUid(' 01 02 03 04 '),'01:02:03:04')
 assert.equal(chuanHoaUid('04112233445566'),'04:11:22:33:44:55:66')
 assert.equal(chuanHoaUid(''),'')
 assert.equal(chuanHoaUid('12345'),null)
 assert.equal(chuanHoaUid('XYZ12345'),null)
})

test('Đọc tệp: tìm dòng tiêu đề, bỏ dòng trống, báo dòng lỗi, MSSV trùng, thẻ sai hoặc trùng',async()=>{
 const buf=await tep([
  ['DANH SÁCH THI MÔN IOT'],                      // 1: tiêu đề phụ
  null,                                           // 2: trống
  ['STT','Mã số sinh viên','Họ và tên','RFID'],   // 3: dòng tiêu đề (tên cột khác tệp mẫu)
  [1,2001230535,'Lê Văn Một','c0-ff-ee-99'],      // 4: MSSV dạng số, thẻ viết thường có gạch
  [2,'2001230536','Phạm Thị Hai',''],             // 5
  null,                                           // 6: trống
  [3,'','Không MSSV','01:02:03:05'],              // 7: thiếu MSSV
  [4,'2001 230','Sai MSSV',''],                   // 8: MSSV có khoảng trắng
  [5,'2001230537','',''],                         // 9: thiếu họ tên -> vẫn đọc; importStudents mới quyết định (cần tên nếu MSSV mới)
  [6,'2001230535','Trùng MSSV',''],               // 10: trùng MSSV dòng 4
  [7,'2001230538','Thẻ sai','12345'],             // 11: thẻ sai dạng -> vẫn nhận, chưa gán thẻ
  [8,'2001230539','Thẻ trùng','C0:FF:EE:99']      // 12: thẻ trùng dòng 4 -> vẫn nhận, chưa gán thẻ
 ])
 const d=await docTepExcel(buf)
 assert.equal(d.dong_tieu_de,3)
 assert.deepEqual(d.dong.map(x=>[x.dong,x.mssv,x.uid]),[[4,'2001230535','C0:FF:EE:99'],[5,'2001230536',''],[9,'2001230537',''],[11,'2001230538',''],[12,'2001230539','']])
 assert.equal(d.dong.find(x=>x.dong===9).ho_ten,'')
 assert.deepEqual(d.bo_qua.map(x=>x.dong),[7,8,10])
 assert.match(d.bo_qua.find(x=>x.dong===10).ly_do,/trùng với dòng 4/)
 assert.deepEqual(d.canh_bao.map(x=>x.dong),[11,12])
})

test('Đọc tệp: báo lỗi rõ khi không phải .xlsx, tệp trống hoặc thiếu cột',async()=>{
 await assert.rejects(docTepExcel(Buffer.from('MSSV,Ho ten\n1,A')),/Không phải tệp Excel/)
 await assert.rejects(docTepExcel(Buffer.alloc(0)),/Tệp trống/)
 await assert.rejects(docTepExcel(await tep([['Mã','Tên'],['1','A']])),/không có dòng tiêu đề/)
})

test('Nhập vào ca: tạo sinh viên mới, giữ sinh viên cũ, chặn thẻ trùng, báo ai chưa có khuôn mặt',async t=>{
 const s=await fixture(t)
 const buf=await tep([
  ['MSSV','Họ tên','Mã thẻ RFID'],
  ['2001230601','Nguyễn Văn Mới','C0:FF:EE:99'],  // mới, thẻ còn trống
  ['n21_01','Dang Hoai Nam',''],                   // đã có (khác hoa thường, khác dấu), đã có mặt
  ['N21_02','Bùi Phụ Nhiên','AA:AA:AA:AA'],        // đã có, đã đăng ký ca 20 từ trước, thẻ khác hệ thống
  ['2001230602','Trần Thẻ Trùng','11:22:33:44'],   // mới, thẻ đang thuộc N21_02
  ['N21_03','Nguyễn Nhật Trường','']               // đã có, chưa có mặt
 ])
 const kq=await s.handle('POST','import-students',{},{ma_ca:20,ten_tep:'ds.xlsx',du_lieu:b64(buf)})
 assert.deepEqual([kq.tao_moi,kq.da_co,kq.dang_ky_moi,kq.da_dang_ky],[2,3,4,1])
 const sv=await s.all("SELECT mssv,ho_ten,uid,da_dang_ky_mat FROM sinh_vien WHERE mssv IN ('2001230601','2001230602','N21_01','N21_02') ORDER BY mssv")
 assert.deepEqual(sv.map(x=>[x.mssv,x.uid]),[['2001230601','C0:FF:EE:99'],['2001230602',null],['N21_01','01:02:03:04'],['N21_02','11:22:33:44']])
 assert.equal(sv.find(x=>x.mssv==='N21_01').ho_ten,'Đặng Hoài Nam')
 assert.deepEqual((await s.roster(20)).map(x=>x.mssv).sort(),['2001230601','2001230602','N21_01','N21_02','N21_03'])
 assert.deepEqual(kq.chua_co_mat.map(x=>x.mssv),['2001230601','N21_02','2001230602','N21_03'])
 assert.deepEqual(kq.chua_co_mat.filter(x=>x.moi).map(x=>x.mssv),['2001230601','2001230602'])
 assert.ok(kq.canh_bao.some(x=>x.mssv==='N21_01'&&/Họ tên/.test(x.noi_dung)))
 assert.ok(kq.canh_bao.some(x=>x.mssv==='N21_02'&&/khác hệ thống/.test(x.noi_dung)))
 assert.ok(kq.canh_bao.some(x=>x.mssv==='2001230602'&&/đang thuộc sinh viên N21_02/.test(x.noi_dung)))
 assert.match(kq.text,/tạo mới 2/)
 // Nhập lại cùng tệp: không tạo thêm ai, mọi người đều đã đăng ký
 const lai=await s.importStudents({ma_ca:20,du_lieu:b64(buf)})
 assert.deepEqual([lai.tao_moi,lai.dang_ky_moi,lai.da_dang_ky],[0,0,5])
 // Sinh viên cũ chưa có thẻ thì được điền thẻ từ tệp
 await s.exec("INSERT INTO sinh_vien(mssv,ho_ten) VALUES('2001230603','Chưa Có Thẻ')")
 const dien=await s.importStudents({ma_ca:20,du_lieu:b64(await tep([['MSSV','Họ tên','Mã thẻ RFID'],['2001230603','Chưa Có Thẻ','04:11:22:33']]))})
 assert.equal(dien.dien_the,1)
 assert.equal((await s.all("SELECT uid FROM sinh_vien WHERE mssv='2001230603'"))[0].uid,'04:11:22:33')
})

test('Nhập vào ca: tệp chỉ điền MSSV thì sinh viên đã có vẫn được đăng ký, MSSV mới thiếu tên bị bỏ qua',async t=>{
 const s=await fixture(t)
 // Trường hợp user gặp 04/12: dùng tệp mẫu nhưng chỉ điền cột MSSV
 const mau=await tep([['MSSV','Họ tên','Mã thẻ RFID'],['N21_01','',''],['N21_03','',''],['2001239999','','']])
 const kq=await s.importStudents({ma_ca:20,du_lieu:b64(mau)})
 assert.deepEqual([kq.tao_moi,kq.da_co,kq.dang_ky_moi,kq.da_dang_ky],[0,2,2,0])
 assert.deepEqual(kq.bo_qua.map(x=>[x.dong,x.mssv]),[[4,'2001239999']])
 assert.match(kq.bo_qua[0].ly_do,/cần họ tên/)
 assert.equal(kq.canh_bao.length,0)
 assert.deepEqual(kq.chua_co_mat.map(x=>x.mssv),['N21_03'])
 assert.equal((await s.all("SELECT ho_ten FROM sinh_vien WHERE mssv='N21_03'"))[0].ho_ten,'Nguyễn Nhật Trường')
 // Tệp chỉ có đúng một cột MSSV, viết thường
 const k2=await s.importStudents({ma_ca:20,du_lieu:b64(await tep([['MSSV'],['n21_02']]))})
 assert.deepEqual([k2.da_co,k2.da_dang_ky],[1,1])
 assert.deepEqual((await s.roster(20)).map(x=>x.mssv).sort(),['N21_01','N21_02','N21_03'])
})

test('Nhập vào ca: từ chối ca đã bắt đầu; lỗi giữa chừng thì không ghi gì',async t=>{
 const s=await fixture(t)
 const buf=await tep([['MSSV','Họ tên'],['2001230701','Sinh Viên Thử'],['LOI','Dòng gây lỗi']])
 await assert.rejects(s.importStudents({ma_ca:21,du_lieu:b64(buf)}),/chưa đến giờ bắt đầu/)
 await assert.rejects(s.importStudents({ma_ca:20}),/Chưa chọn tệp/)
 await assert.rejects(s.importStudents({ma_ca:99,du_lieu:b64(buf)}),/Không tìm thấy ca thi/)
 // Giả lỗi CSDL ở dòng thứ hai: dòng đầu cũng phải được hoàn tác
 await s.exec("CREATE TRIGGER chan_loi BEFORE INSERT ON sinh_vien WHEN NEW.mssv='LOI' BEGIN SELECT RAISE(ABORT,'loi thu'); END;")
 await assert.rejects(s.importStudents({ma_ca:20,du_lieu:b64(buf)}),/loi thu/)
 assert.equal((await s.all("SELECT COUNT(*) AS n FROM sinh_vien WHERE mssv='2001230701'"))[0].n,0)
 assert.equal((await s.all("SELECT COUNT(*) AS n FROM dang_ky_thi WHERE ma_ca=20"))[0].n,1)
})

test('Tệp mẫu: tải về được qua API, đọc lại chỉ có dòng tiêu đề',async t=>{
 const buf=await taoTepMau()
 assert.equal(buf.subarray(0,2).toString(),'PK')
 const d=await docTepExcel(buf)
 assert.deepEqual([d.dong_tieu_de,d.dong.length,d.bo_qua.length],[1,0,0])
 const s=await fixture(t)
 const r=await s.handle('GET','import-template')
 assert.ok(Buffer.isBuffer(r._tep.du_lieu))
 assert.match(r._tep.ten,/\.xlsx$/)
})
