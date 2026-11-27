// Nâng cấp trên flows.json hiện có; không sinh lại/ghi đè các flow người dùng đã sửa.
const fs=require('fs'),path=require('path')
const {validateExamInput}=require('../lib/lich_thi')
const root=path.resolve(__dirname,'..'),file=path.join(root,'flows.json')
let nodes=JSON.parse(fs.readFileSync(file,'utf8'))
const id=n=>'f52100000000'+String(n).padStart(4,'0')
nodes=nodes.filter(n=>!n.id.startsWith('f52100000000'))
const find=(type,name)=>nodes.find(n=>n.type===type&&(n.name===name||n.label===name))
const gs=find('ui-page','Giám sát cổng'),ql=find('ui-page','Quản lý thi'),base=nodes.find(n=>n.type==='ui-base')
const reg=find('ui-group','Đăng ký dự thi'),tab=find('tab','W5 - Xu ly cong thi')
if(!gs||!ql||!base||!reg||!tab)throw Error('Không tìm thấy cấu trúc Dashboard hiện tại.')
const removed=new Set(nodes.filter(n=>(n.type==='ui-form'&&['Đăng ký dự thi','Hủy đăng ký','Đăng ký khuôn mặt'].includes(n.name))||(n.type==='ui-table'&&['Bảng đăng ký','Bảng ca thi'].includes(n.name))).map(n=>n.id))
nodes=nodes.filter(n=>!removed.has(n.id))
for(const n of nodes){if(n.wires)n.wires=n.wires.map(w=>w.filter(x=>!removed.has(x)));if(n.type==='ui-group'&&n.page===gs.id)n.order={ 'Trạng thái':2,'Lần quẹt gần nhất':3,'Điều khiển (giám thị)':4,'Lịch sử điểm danh (30 lần gần nhất)':5}[n.name]||n.order}
const report={...gs,id:id(1),name:'Điểm danh theo ca',path:'/diem-danh',icon:'clipboard-check-outline',order:3}
const devices={...gs,id:id(13),name:'Thiết bị & RFID',path:'/thiet-bi',icon:'devices',order:4}
for(const n of nodes)if(n.type==='ui-group'&&(n.page===gs.id||n.page===devices.id)){n.page=devices.id;n.order={'Trạng thái':1,'Lần quẹt gần nhất':2,'Điều khiển (giám thị)':3,'Lịch sử điểm danh (30 lần gần nhất)':4}[n.name]||n.order}
const group=(i,name,page)=>({id:id(i),type:'ui-group',name,page,width:'12',height:'1',order:1,showTitle:false,className:'',visible:'true',disabled:'false',groupType:'default'})
nodes.push(report,devices,group(2,'Nhận diện theo ca',gs.id),group(3,'Tra cứu điểm danh',report.id))
const template=(i,name,group,file)=>({id:id(i),type:'ui-template',z:tab.id,group,page:'',ui:'',name,order:1,width:0,height:0,head:'',format:fs.readFileSync(path.join(__dirname,file),'utf8'),storeOutMessages:false,passthru:false,resendOnRefresh:false,templateScope:'local',className:'',x:600,y:1100+i*40,wires:[[]]})
nodes.push(template(4,'Camera theo ca',id(2),'giam_sat_camera.vue'),template(5,'Đăng ký bằng danh sách ca',reg.id,'dang_ky_ca.vue'),template(6,'Danh sách đã vào / chưa vào',id(3),'diem_danh_ca.vue'))
nodes.push({...template(14,'Danh sách ca và lọc ngày',find('ui-group','Ca thi').id,'danh_sach_ca.vue'),order:9})
const studentPage={...gs,id:id(15),name:'Thông tin sinh viên',path:'/sinh-vien',icon:'account-school-outline',order:5}
nodes.push(studentPage,group(16,'Hồ sơ sinh viên',studentPage.id),group(18,'Đăng ký khuôn mặt trực tiếp',ql.id))
nodes.find(n=>n.id===id(18)).order=2
nodes.push(template(17,'Thông tin sinh viên và ảnh',id(16),'sinh_vien.vue'),template(19,'Camera đăng ký khuôn mặt',id(18),'dang_ky_khuon_mat.vue'))
nodes.push({...template(7,'Giao diện camera','','camera.css'),ui:base.id,templateScope:'site:style'})
nodes.push({id:id(8),type:'tab',label:'W7 - Camera theo ca',disabled:false,info:'Nhận diện 1:N; chờ ACK ESP32 v5; API dùng cùng đăng nhập Dashboard.'})
for(const [i,method,y] of [[9,'get',120],[10,'post',200]])nodes.push({id:id(i),type:'http in',z:id(8),name:'API '+method.toUpperCase(),url:'/n21/api/:action',method,upload:false,swaggerDoc:'',x:180,y,wires:[[id(11)]]})
nodes.push({id:id(11),type:'n21-face-service',z:id(8),name:'Ca thi · Camera · Điểm danh',x:470,y:160,wires:[[id(12)]]},{id:id(12),type:'http response',z:id(8),name:'JSON / ảnh camera',statusCode:'',headers:{},x:760,y:160,wires:[]})
// Chặn luồng RFID song song trong khi giám thị đang nhận diện trực tiếp.
const createExam=find('function','SQL ca thi'),manageNotice=find('ui-notification','Thông báo quản lý')
const createExamForm=find('ui-form','Tạo ca thi')
if(createExamForm)createExamForm.resetOnSubmit=false
if(createExam&&manageNotice){
 createExam.outputs=2
 createExam.wires=[createExam.wires[0],[manageNotice.id]]
 createExam.func=`${validateExamInput.toString()}\ntry {\n const p=validateExamInput(msg.payload);\n msg.topic='INSERT INTO ca_thi (ten_mon,ngay,gio_bat_dau,gio_ket_thuc,ma_phong) VALUES ($a,$b,$c,$d,$e)';\n msg.payload=[p.ten_mon,p.ngay,p.gio_bat_dau,p.gio_ket_thuc,p.ma_phong];\n msg.thong_bao='Đã tạo ca thi '+p.ten_mon+' ngày '+p.ngay;\n return [msg,null];\n} catch(e) {\n msg.payload=e.message; delete msg.topic; return [null,msg];\n}\n`
}
const rules=find('function','Áp luật R1 R2 R4 + phòng')
if(rules){
 rules.func=rules.func.replace('if (tre > TRE_TOI_DA)',"if (Date.now() > new Date(ngayNay() + 'T' + ca.gio_bat_dau + ':00').getTime() + TRE_TOI_DA * 60000)")
 rules.func=rules.func.replace('bay >= doiPhut(r.gio_bat_dau) - MO_TRUOC && bay <= doiPhut(r.gio_ket_thuc)',"Date.now() >= new Date(ngayNay() + 'T' + r.gio_bat_dau + ':00').getTime() - MO_TRUOC * 60000 && Date.now() < new Date(ngayNay() + 'T' + r.gio_ket_thuc + ':00').getTime()")
}
if(rules&&!rules.func.includes('n21_face_active'))rules.func=rules.func.replace('const tra = () => [{ payload: qd }, null];',`const tra = () => [{ payload: qd }, null];\nif (global.get('n21_face_active') && !yc.tu_quyet) { qd.ket_qua='DANG_NHAN_DIEN'; qd.ghi_chu='Dang nhan dien bang camera, khong quet the'; return tra(); }`)
// Đặt lại ca demo có chủ đích cũng phải đặt lại trạng thái xác nhận của chính hai ca demo.
for(const n of nodes.filter(n=>n.type==='function'&&n.name==='SQL ca demo')){
 if(!n.func.includes('DELETE FROM camera_vao'))n.func=n.func.replace('"DELETE FROM diem_danh WHERE ma_ca IN (1, 2)",','"DELETE FROM camera_vao WHERE ma_ca IN (1, 2)",\n  "DELETE FROM diem_danh WHERE ma_ca IN (1, 2)",')
 if(!n.func.includes('n21_face_active'))n.func="if (global.get('n21_face_active')) { node.warn('Dung camera truoc khi dat lai ca demo'); return null; }\n"+n.func
}
fs.writeFileSync(file,JSON.stringify(nodes,null,2)+'\n')
console.log(`Đã cập nhật ${nodes.length} nodes, giữ nguyên các flow còn lại.`)
