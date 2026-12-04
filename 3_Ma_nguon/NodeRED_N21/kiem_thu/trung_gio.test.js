// Kiểm thử luật "một sinh viên không đăng ký hai ca trùng giờ" (thêm ngày 04/12/2026):
// đăng ký trên Dashboard, nhập Excel, và câu SQL của nút "Đặt lại ca demo" trong flow.
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {EventEmitter}=require('events')
const fs=require('fs'),os=require('os'),path=require('path')
const ExcelJS=require('exceljs')
const {DiemDanhCamera}=require('../lib/diem_danh_camera')

class Broker extends EventEmitter {
 constructor(){super();this.connected=true}
 publish(){}
 subscribe(){}
 end(_force,_opts,done){done()}
}

async function fixture(t,now=new Date('2026-12-07T08:00:00').getTime()){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'n21-trung-'))
 const s=new DiemDanhCamera({root:dir,dataset:path.join(dir,'dataset'),client:new Broker(),clock:()=>now,noTimer:true,onError:e=>{throw e}})
 t.after(async()=>{await s.close();fs.rmSync(dir,{recursive:true,force:true})})
 await s.ready
 await s.exec(fs.readFileSync(path.resolve(__dirname,'../csdl/schema.sql'),'utf8'))
 await s.exec(`INSERT INTO ca_thi VALUES(30,'Ca 9 gio','2026-12-07','09:00','10:00','A104');
 INSERT INTO ca_thi VALUES(31,'Ca 9 gio 30','2026-12-07','09:30','10:30','A104');
 INSERT INTO ca_thi VALUES(32,'Noi tiep','2026-12-07','10:00','11:00','A104');
 INSERT INTO ca_thi VALUES(33,'Song song phong khac','2026-12-07','09:00','10:00','A105');
 INSERT INTO ca_thi VALUES(34,'Ngay khac','2026-12-08','09:00','10:00','A104');`)
 return s
}

test('Đăng ký: chặn ca trùng giờ (kể cả khác phòng), cho phép ca nối tiếp, ngày khác, người khác',async t=>{
 const s=await fixture(t)
 await s.register({ma_ca:30,mssv:'N21_01'})
 // Ví dụ của user: đang thi 9:00–10:00, thêm ca 9:30–10:30 -> từ chối, nêu rõ ca bị trùng
 await assert.rejects(s.register({ma_ca:31,mssv:'N21_01'}),/N21_01 đã có ca 30 \(Ca 9 gio, 09:00–10:00, phòng A104\) trùng giờ với ca 31/)
 // Hai ca song song ở phòng khác cũng trùng giờ
 await assert.rejects(s.register({ma_ca:33,mssv:'N21_01'}),/trùng giờ/)
 // Ca nối tiếp (10:00–11:00), ca ngày khác, sinh viên khác: được
 await s.register({ma_ca:32,mssv:'N21_01'})
 await s.register({ma_ca:34,mssv:'N21_01'})
 await s.register({ma_ca:31,mssv:'N21_02'})
 // Đăng ký lại đúng ca đã có thì không báo trùng với chính nó
 await s.register({ma_ca:30,mssv:'N21_01'})
 assert.deepEqual((await s.all("SELECT ma_ca FROM dang_ky_thi WHERE mssv='N21_01' ORDER BY ma_ca")).map(r=>r.ma_ca),[30,32,34])
 // Hủy đăng ký không bị luật này chặn
 await s.register({ma_ca:32,mssv:'N21_01'},true)
})

test('Nhập Excel: sinh viên đã có ca trùng giờ bị bỏ qua, người khác vẫn được đăng ký',async t=>{
 const s=await fixture(t)
 await s.register({ma_ca:30,mssv:'N21_01'})
 const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet('DS')
 ws.addRow(['MSSV']);ws.addRow(['N21_01']);ws.addRow(['N21_02'])
 const kq=await s.importStudents({ma_ca:31,du_lieu:Buffer.from(await wb.xlsx.writeBuffer()).toString('base64')})
 assert.deepEqual([kq.da_co,kq.dang_ky_moi],[1,1])
 assert.deepEqual(kq.bo_qua.map(x=>[x.dong,x.mssv]),[[2,'N21_01']])
 assert.match(kq.bo_qua[0].ly_do,/Trùng giờ với ca 30/)
 assert.deepEqual((await s.roster(31)).map(x=>x.mssv),['N21_02'])
})

test('Nút "Đặt lại ca demo": không thêm sinh viên đã có ca khác trùng giờ',async t=>{
 const s=await fixture(t,Date.now())
 const pad=x=>String(x).padStart(2,'0'),d=new Date(),ngay=`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`
 // N21_01 có một ca kéo dài cả ngày hôm nay -> trùng với mọi giờ của ca demo
 await s.exec(`INSERT INTO ca_thi VALUES(40,'Ca ca ngay','${ngay}','00:00','23:59','A104'); INSERT INTO dang_ky_thi VALUES(40,'N21_01');`)
 const flows=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../flows.json'),'utf8'))
 const ham=flows.find(n=>n.type==='function'&&n.name==='SQL ca demo'&&n.func.includes('msg.thong_bao'))
 const ra=new Function('msg','node','flow','global',ham.func)({tre_phut:-30},{warn(){}},{},{get:()=>false})
 await s.exec(ra.topic)
 assert.match(ra.thong_bao,/trung gio/)
 const dk=(await s.all('SELECT ma_ca,mssv FROM dang_ky_thi WHERE ma_ca IN (1,2) ORDER BY ma_ca,mssv')).map(r=>r.ma_ca+':'+r.mssv)
 assert.deepEqual(dk,['1:N21_02','2:N21_03'])
})
