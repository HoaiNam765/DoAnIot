const {test}=require('node:test')
const assert=require('node:assert/strict')
const {EventEmitter}=require('events')
const fs=require('fs'),os=require('os'),path=require('path')
const {DiemDanhCamera,windowFor}=require('../lib/diem_danh_camera')
class Broker extends EventEmitter {
 constructor(){super();this.connected=true;this.sent=[]}
 publish(topic,data){this.sent.push({topic,payload:JSON.parse(data)})}
 subscribe(){}
 end(_force,_opts,done){done()}
}
async function fixture(t,opts={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'n21-test-')),client=new Broker()
 let now=new Date('2026-10-23T09:05:00').getTime()
 const service=new DiemDanhCamera({root:dir,dataset:path.join(dir,'dataset'),client,clock:()=>now,noTimer:true,onError:e=>{throw e},...opts})
 await service.ready
 await service.exec(fs.readFileSync(path.resolve(__dirname,'../csdl/schema.sql'),'utf8'))
 await service.exec(`UPDATE sinh_vien SET da_dang_ky_mat=1;
 INSERT INTO ca_thi VALUES(10,'IoT','2026-10-23','09:00','11:00','A104');
 INSERT INTO ca_thi VALUES(11,'Mạng','2026-10-22','09:00','11:00','A104');
 INSERT INTO ca_thi VALUES(12,'Ngày mai','2026-10-24','09:00','11:00','A104');
 INSERT INTO ca_thi VALUES(13,'Ca song song','2026-10-23','09:00','11:00','A104');
 INSERT INTO dang_ky_thi VALUES(10,'N21_01'),(10,'N21_02'),(13,'N21_01');`)
 function health(){service.camera={version:2,frame_ok:true,models:['N21_01','N21_02'],seen:now};service.gate={version:5,seen:now}}
 health()
 const event=(mssv='N21_01')=>({session:service.session.id,ma_ca:service.session.ma_ca,ts:now,mssv,khop:true,diem:0.85,anh:'test.jpg'})
 t.after(async()=>{await service.close();fs.rmSync(dir,{recursive:true,force:true})})
 return{service,client,event,health,advance(ms){now+=ms;health()},opens:()=>client.sent.filter(m=>m.payload.act==='face_open')}
}
test('Danh sách chọn chỉ có ca chưa kết thúc; lịch sử vẫn có ca cũ; kiểm tra ngày ở server',async t=>{
 const {service}=await fixture(t)
 assert.deepEqual((await service.exams()).map(c=>c.ma_ca),[10,13,12])
 assert.equal((await service.exams(true)).length,4)
 await assert.rejects(service.register({ma_ca:11,mssv:'N21_01'}),/kết thúc/)
 await service.register({ma_ca:12,mssv:'N21_02'})
 assert.equal((await service.roster(12)).length,1)
 await assert.rejects(service.register({ma_ca:10,mssv:'N21_02'}),/chưa đến giờ/)
 await service.exec("INSERT INTO ca_thi VALUES(14,'Sắp thi','2026-10-23','09:15','11:00','A104')")
 // Từ 04/12/2026: N21_02 đã có ca 10 (09:00–11:00) nên không đăng ký thêm ca 14 trùng giờ được; dùng N21_03
 await assert.rejects(service.register({ma_ca:14,mssv:'N21_02'}),/trùng giờ/)
 await service.register({ma_ca:14,mssv:'N21_03'})
 assert.equal((await service.roster(14)).length,1)
 assert.deepEqual((await service.registrationExams()).map(c=>c.ma_ca),[14,12])
 await assert.rejects(service.start(12,'browser-owner'),/Chưa đến giờ/)
})
test('Nhận diện -> ACK -> ghi giờ vào; quét lại, MQTT lặp không mở lại và không nhân đôi log',async t=>{
 const f=await fixture(t),s=f.service
 await s.start(10,'browser-owner');await s.recognized(f.event())
 assert.equal(f.opens().length,1)
 assert.equal((await s.roster(10))[0].gio_vao,null)
 const cmd=f.opens()[0].payload
 await s.ack({act:'face_open',ma_lenh:cmd.ma_lenh,result:'opened'})
 await s.ack({act:'face_open',ma_lenh:cmd.ma_lenh,result:'opened'})
 assert.equal((await s.all("SELECT * FROM diem_danh WHERE ket_qua IN ('HOP_LE','MUON')")).length,1)
 assert.ok((await s.roster(10)).find(r=>r.mssv==='N21_01').gio_vao)
 await s.recognized(f.event());assert.equal(s.latest.code,'DA_DIEM_DANH');assert.equal(f.opens().length,1)
 await assert.rejects(s.register({ma_ca:10,mssv:'N21_01'},true),/Không thể hủy/)
 await s.stop();await s.start(13,'browser-owner');await s.recognized(f.event());assert.equal(f.opens().length,2)
})
test('Mặt lạ, không đăng ký, chưa có mẫu, sự kiện cũ và sai phiên đều không mở',async t=>{
 const f=await fixture(t),s=f.service
 await s.start(10,'browser-owner')
 await s.recognized({...f.event(),mssv:null,khop:false});assert.equal(s.latest.code,'KHONG_NHAN_DIEN')
 await s.recognized(f.event('N21_03'));assert.equal(s.latest.code,'KHONG_DANG_KY')
 await s.run("UPDATE sinh_vien SET da_dang_ky_mat=0 WHERE mssv='N21_02'")
 await s.recognized(f.event('N21_02'));assert.equal(s.latest.code,'CHUA_DANG_KY_MAT')
 await s.recognized({...f.event(),session:'old'})
 await s.recognized({...f.event(),ts:1})
 assert.equal(f.opens().length,0)
})
test('Cổng bận không ghi đã vào; mất ACK được giữ để đối soát; lease hết thì dừng',async t=>{
 const f=await fixture(t),s=f.service
 await s.start(10,'browser-owner');await s.recognized(f.event())
 await s.ack({act:'face_open',ma_lenh:f.opens()[0].payload.ma_lenh,result:'busy'})
 assert.equal((await s.all('SELECT * FROM camera_vao')).length,0)
 await s.recognized(f.event())
 for(let i=0;i<3;i++){f.advance(2100);await s.tick()}
 assert.equal((await s.roster(10)).find(r=>r.mssv==='N21_01').xu_ly,'CAN_KIEM_TRA')
 assert.equal((await s.roster(10)).find(r=>r.mssv==='N21_01').gio_vao,null)
 await s.recognized(f.event());assert.equal(s.latest.code,'CAN_KIEM_TRA')
 await s.reconcile({ma_ca:10,mssv:'N21_01',entered:false})
 assert.equal((await s.all('SELECT * FROM camera_vao')).length,0)
 f.advance(26000);await s.tick();assert.equal(s.session,null)
})
test('Tôn trọng điểm danh RFID cũ và ranh giới thời gian',async t=>{
 const f=await fixture(t),s=f.service
 await s.run("INSERT INTO diem_danh(thoi_gian,mssv,ma_ca,ket_qua) VALUES('2026-10-23 09:01:00','N21_01',10,'HOP_LE')")
 await s.start(10,'browser-owner');await s.recognized(f.event());assert.equal(s.latest.code,'DA_DIEM_DANH');assert.equal(f.opens().length,0)
 const c=await s.exam(10)
 const at=t=>new Date('2026-10-23T'+t).getTime()
 assert.equal(windowFor(c,at('08:29:59')),'CHUA_MO')
 assert.equal(windowFor(c,at('08:30:00')),'HOP_LE')
 assert.equal(windowFor(c,at('09:15:00')),'MUON')
 assert.equal(windowFor(c,at('09:15:01')),'QUA_MUON')
 assert.equal(windowFor(c,at('09:16:00')),'QUA_MUON')
 assert.equal(windowFor(c,at('11:00:00')),'DA_KET_THUC')
})
test('Không mở khi dịch vụ camera/cổng cũ hoặc ca chưa có mẫu, không chiếm phiên giám thị khác',async t=>{
 const f=await fixture(t),s=f.service
 s.camera.models=[];await assert.rejects(s.start(10,'browser-owner'),/Chưa có mẫu/)
 f.health();s.gate.version=4;await assert.rejects(s.start(10,'browser-owner'),/firmware v5/)
 f.health();await s.start(10,'browser-owner');await assert.rejects(s.start(10,'other-browser'),/cửa sổ khác/)
 await assert.rejects(s.handle('POST','stop',{}, {owner:'other-browser'}),/cửa sổ khác/)
})
test('Đăng ký mở preview không cần cổng, khóa nhận diện thi, giới hạn chủ phiên và tự hết hạn',async t=>{
 const f=await fixture(t),s=f.service
 s.camera.version=3;s.gate={}
 await s.startEnrollment('enroll-owner')
 assert.ok(s.enrollment)
 assert.equal(f.opens().length,0)
 await assert.rejects(s.start(10,'browser-owner'),/tắt camera đăng ký/)
 await assert.rejects(s.startEnrollment('other-owner'),/cửa sổ khác/)
 await assert.rejects(s.handle('POST','enroll-stop',{}, {owner:'other-owner'}),/cửa sổ khác/)
 await assert.rejects(s.captureEnrollment({owner:'enroll-owner',mssv:'../../x'}),/MSSV/)
 await assert.rejects(s.captureEnrollment({owner:'enroll-owner',mssv:'NO_STUDENT'}),/lưu thông tin/)
 await s.captureEnrollment({owner:'enroll-owner',mssv:'N21_01'})
 assert.equal(f.client.sent.filter(p=>p.payload.act==='enroll_capture').length,1)
 await assert.rejects(s.captureEnrollment({owner:'enroll-owner',mssv:'N21_01'}),/Đang chụp/)
 f.advance(26000);await s.tick()
 assert.equal(s.enrollment,null);assert.equal(s.enrollJob.state,'cancelled');assert.equal(f.opens().length,0)
})
test('Chỉ kết quả đúng phiên/đúng yêu cầu mới cập nhật khuôn mặt; ảnh hồ sơ kiểm tra MSSV',async t=>{
 const f=await fixture(t),s=f.service
 s.camera.version=3
 await s.run("UPDATE sinh_vien SET da_dang_ky_mat=0 WHERE mssv='N21_01'")
 await s.startEnrollment('enroll-owner');await s.captureEnrollment({owner:'enroll-owner',mssv:'N21_01'})
 const result={session:s.enrollment.id,job:{request:s.enrollJob.request,mssv:'N21_01',state:'success',count:20,text:'Đã lưu'}}
 await s.enrollStatus({...result,session:'old-session'})
 assert.equal((await s.students()).find(x=>x.mssv==='N21_01').da_dang_ky_mat,0)
 fs.mkdirSync(path.join(s.dataset,'N21_01'),{recursive:true});fs.writeFileSync(path.join(s.dataset,'N21_01','01.jpg'),Buffer.from([255,216,255,217]))
 await s.enrollStatus(result);await s.enrollStatus(result)
 const sv=(await s.students()).find(x=>x.mssv==='N21_01')
 assert.equal(sv.da_dang_ky_mat,1);assert.match(sv.photo,/student-photo/)
 assert.ok(Buffer.isBuffer(await s.handle('GET','student-photo',{mssv:'N21_01'})))
 await assert.rejects(s.handle('GET','student-photo',{mssv:'../../bi_mat'}),/MSSV/)
 await s.stopEnrollment();await assert.rejects(s.handle('GET','enroll-preview'),/chưa bật/)
 assert.equal((await s.all('SELECT * FROM diem_danh')).length,0);assert.equal(f.opens().length,0)
})
test('Bắt buộc thẻ + khuôn mặt: không mở phiên nhận diện 1:N, bản tin nhận diện không mở cổng',async t=>{
 const {service,opens}=await fixture(t,{moCongBangMat:false})
 await assert.rejects(service.start(10,'chu-phien-thu-1'),/Đã tắt mở cổng chỉ bằng khuôn mặt/)
 assert.equal(service.session,null)
 await service.recognized({session:'x',ma_ca:10,ts:Date.now(),mssv:'N21_01',khop:true,diem:0.9,anh:'a.jpg'})
 assert.equal(opens().length,0)
 assert.equal((await service.overview(10)).mo_cong_bang_mat,false)
})
