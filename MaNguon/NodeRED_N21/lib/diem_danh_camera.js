'use strict'
// Điều phối nhận diện 1:N theo ca thi. Giữ nguyên lịch sử RFID cũ.
const sqlite3 = require('sqlite3')
const mqtt = require('mqtt')
const { randomUUID } = require('crypto')
const fs = require('fs/promises')
const path = require('path')
const {validateExamInput,beforeExamStart,examStatus} = require('./lich_thi')
const nhapExcel = require('./nhap_excel')
const pad = n => String(n).padStart(2, '0')
const localTime = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
const stamp = (c, field) => new Date(`${c.ngay}T${c[field]}:00`).getTime()
function windowFor(c, now) {
    const start = stamp(c, 'gio_bat_dau'), end = stamp(c, 'gio_ket_thuc')
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 'LOI_LICH'
    if (now >= end) return 'DA_KET_THUC'
    if (now < start - 30*60000) return 'CHUA_MO'
    if (now > start+15*60000) return 'QUA_MUON'
    return now > start ? 'MUON' : 'HOP_LE'
}
// Kết quả ghi trong diem_danh mà không phải là một lần bị từ chối ở cổng
const KHONG_PHAI_TU_CHOI = ['HOP_LE','MUON','DA_DIEM_DANH','MO_TU_XA','DOI_SOAT','DU_PHONG','CHO_CAMERA','DANG_NHAN_DIEN']
// Tên ảnh camera lưu trong anh_chup/ (phục vụ ở /anh/): chỉ nhận tên tệp .jpg đơn giản
const anhHopLe = a => typeof a === 'string' && /^[\w.-]+\.jpg$/.test(a) ? a : null
const messages = {
    CHUA_MO: 'Chưa đến giờ nhận sinh viên (mở trước giờ thi 30 phút).',
    DA_KET_THUC: 'Ca thi đã kết thúc.', QUA_MUON: 'Đã quá thời gian vào thi (trễ hơn 15 phút).',
    LOI_LICH: 'Giờ bắt đầu/kết thúc ca thi không hợp lệ.'
}

class DiemDanhCamera {
    constructor(options = {}) {
        this.root = options.root || path.resolve(__dirname, '..')
        this.clock = options.clock || (() => Date.now())
        this.onMode = options.onMode || (() => {})
        this.onError = options.onError || console.error
        // false = chỉ mở cổng khi quẹt thẻ + khuôn mặt khớp (luồng RFID); nhận diện 1:N không tự mở cổng
        this.moCongBangMat = options.moCongBangMat !== false
        this.db = new sqlite3.Database(options.dbPath || path.join(this.root, 'n21.db'))
        this.db.configure('busyTimeout', 5000)
        this.session = null; this.latest = null; this.pending = null
        this.enrollment = null; this.enrollJob = null
        this.dataset = options.dataset || path.resolve(this.root,'../CameraAI_N21/dataset')
        this.camera = {}; this.gate = {}; this.sequence = Promise.resolve(); this.closed = false
        // Từ firmware v7 (04/12/2026): trạng thái cổng lấy từ n21/gate01/status (LWT) và n21/gate01/state
        this.gateLink = {}; this.gateState = {}
        this.ready = this.exec(`CREATE TABLE IF NOT EXISTS camera_vao (
            ma_ca INTEGER NOT NULL, mssv TEXT NOT NULL, ma_lenh TEXT NOT NULL UNIQUE,
            trang_thai TEXT NOT NULL, thoi_gian TEXT, du_lieu TEXT NOT NULL,
            PRIMARY KEY(ma_ca,mssv));
            UPDATE camera_vao SET trang_thai='CAN_KIEM_TRA' WHERE trang_thai='DANG_MO';`)
        this.client = options.client || mqtt.connect('mqtt://broker.hivemq.com:1883', {
            clientId: `n21-face-service-${randomUUID().slice(0,8)}`, reconnectPeriod: 2000,
            clean: true, queueQoSZero: false
        })
        this.client.on('connect', () => {
            this.client.subscribe(['n21/cam01/recognized', 'n21/cam01/auto_status', 'n21/cam01/enroll_status', 'n21/gate01/ack',
                'n21/gate01/status', 'n21/gate01/state'], { qos: 1 })
            this.ping()
        })
        this.client.on('message', (topic, raw) => {
            this.enqueue(async () => {
                // status là chữ online/offline (LWT, giữ lại), không phải JSON
                if (topic === 'n21/gate01/status') { this.gateLink = { online: raw.toString().trim() === 'online', seen: this.clock() }; return }
                let p; try { p = JSON.parse(raw.toString()) } catch { return }
                if (topic === 'n21/gate01/state') this.gateState = { ...p, seen: this.clock() }
                else if (topic === 'n21/cam01/auto_status') this.camera = { ...p, seen: this.clock() }
                else if (topic === 'n21/cam01/enroll_status') await this.enrollStatus(p)
                else if (topic === 'n21/gate01/ack') await this.ack(p)
                else if (topic === 'n21/cam01/recognized') await this.recognized(p)
            }).catch(this.onError)
        })
        this.client.on('error', err => this.onError(err.message))
        this.timer = options.noTimer ? null : setInterval(() => this.enqueue(() => this.tick()).catch(this.onError), 1000)
        this.lastPing = 0
    }
    enqueue(fn) { const next = this.sequence.then(() => this.ready).then(fn); this.sequence = next.catch(() => {}); return next }
    all(sql, args=[]) { return new Promise((resolve,reject) => this.db.all(sql,args,(e,r) => e ? reject(e) : resolve(r))) }
    run(sql,args=[]) { return new Promise((resolve,reject) => this.db.run(sql,args,function(e) { e ? reject(e) : resolve({changes:this.changes,id:this.lastID}) })) }
    exec(sql) { return new Promise((resolve,reject) => this.db.exec(sql,e => e ? reject(e) : resolve())) }
    publish(topic,payload) { if (this.client.connected) this.client.publish(topic, JSON.stringify(payload), {qos:1,retain:false}) }
    // face_ping chỉ dùng cho chế độ nhận diện 1:N cũ; chế độ thẻ + mặt không gửi nữa (firmware v7 đã bỏ lệnh face_*)
    ping() { if (this.moCongBangMat) this.publish('n21/gate01/cmd',{act:'face_ping'}); this.publish('n21/cam01/auto',{act:'ping'}) }
    cameraReady() { return this.camera.version >= 2 && this.camera.frame_ok && this.clock()-this.camera.seen < 15000 }
    gateReady() {
        if (!this.moCongBangMat) return this.gateLink.online === true   // thẻ + mặt: theo LWT của cổng
        return this.gate.version >= 5 && this.clock()-this.gate.seen < 15000
    }
    event(code,text,extra={}) { this.latest = {id:randomUUID(),code,text,at:localTime(new Date(this.clock())),...extra}; return this.latest }
    async exams(includePast=false) {
        // so_dang_ky, so_luot, dang_dien_ra (04/12/2026): trang Danh sách ca thi dùng để hỏi xác nhận trước khi xóa ca
        const rows = await this.all(`SELECT c.*,p.ma_cong,
            (SELECT COUNT(*) FROM dang_ky_thi k WHERE k.ma_ca=c.ma_ca) AS so_dang_ky,
            (SELECT COUNT(*) FROM diem_danh d WHERE d.ma_ca=c.ma_ca) AS so_luot
            FROM ca_thi c JOIN phong_thi p ON p.ma_phong=c.ma_phong ORDER BY c.ngay,c.gio_bat_dau,c.ma_ca`)
        return rows.filter(c => includePast || stamp(c,'gio_ket_thuc')>this.clock()).map(c => ({...c,
            ...examStatus(c,this.clock()),
            cho_vao: ['HOP_LE','MUON'].includes(windowFor(c,this.clock())), ly_do: messages[windowFor(c,this.clock())] || '',
            dang_dien_ra: this.dangDienRa(c)
        }))
    }
    // Từ lúc cổng bắt đầu nhận sinh viên (30 phút trước giờ bắt đầu) đến khi hết ca
    dangDienRa(c) { const now=this.clock(); return stamp(c,'gio_bat_dau')-30*60000<=now && now<stamp(c,'gio_ket_thuc') }
    async exam(id) { const rows=await this.all('SELECT c.*,p.ma_cong FROM ca_thi c JOIN phong_thi p ON p.ma_phong=c.ma_phong WHERE c.ma_ca=?',[Number(id)]); if(!rows.length) throw new Error('Không tìm thấy ca thi.'); return rows[0] }
    async registrationExams() {
        return (await this.exams(true)).filter(c=>beforeExamStart(c,this.clock())).map(c=>{
            try { validateExamInput(c);return {...c,lich_hop_le:true} }
            catch(e) { return {...c,lich_hop_le:false,loi_lich:e.message} }
        })
    }
    async roster(id) {
        const rows=await this.all(`SELECT s.mssv,s.ho_ten,s.da_dang_ky_mat,
            (SELECT MIN(d.thoi_gian) FROM diem_danh d WHERE d.ma_ca=k.ma_ca AND d.mssv=k.mssv AND d.ket_qua IN ('HOP_LE','MUON')) AS gio_vao,
            COALESCE(v.trang_thai,'CHUA_VAO') AS xu_ly
            FROM dang_ky_thi k JOIN sinh_vien s ON s.mssv=k.mssv
            LEFT JOIN camera_vao v ON v.ma_ca=k.ma_ca AND v.mssv=k.mssv
            WHERE k.ma_ca=? ORDER BY s.ho_ten,s.mssv`,[Number(id)])
        // Ảnh camera chụp lúc xác minh khuôn mặt (04/12/2026): lượt vào đầu tiên và lượt bị từ chối gần nhất trong ca này
        const luot=await this.all('SELECT mssv,thoi_gian,ket_qua,ghi_chu,diem_giong,anh FROM diem_danh WHERE ma_ca=? AND mssv IS NOT NULL ORDER BY id',[Number(id)])
        const vao=new Map(),tuChoi=new Map(),soTuChoi=new Map()
        for(const l of luot) {
            if(['HOP_LE','MUON'].includes(l.ket_qua)) { if(!vao.has(l.mssv)) vao.set(l.mssv,l) }
            else if(!KHONG_PHAI_TU_CHOI.includes(l.ket_qua)) { tuChoi.set(l.mssv,l); soTuChoi.set(l.mssv,(soTuChoi.get(l.mssv)||0)+1) }
        }
        return rows.map(s=>{
            const v=vao.get(s.mssv),t=tuChoi.get(s.mssv)
            return {...s,anh_vao:anhHopLe(v?.anh),diem_vao:v?.diem_giong??null,
                tu_choi:t?{thoi_gian:t.thoi_gian,ket_qua:t.ket_qua,ghi_chu:t.ghi_chu||'',anh:anhHopLe(t.anh),diem:t.diem_giong??null,so_lan:soTuChoi.get(s.mssv)}:null}
        })
    }
    async overview(id) {
        return {exams:await this.exams(true), roster:id?await this.roster(id):[], latest:this.latest, mo_cong_bang_mat:this.moCongBangMat,
            session:this.session?{id:this.session.id,ma_ca:this.session.ma_ca,owner:this.session.owner}:null,
            camera_ready:this.cameraReady(), gate_ready:this.gateReady(),
            gate_state:this.gateState.trang_thai?{trang_thai:this.gateState.trang_thai,cong_mo:!!this.gateState.cong_mo}:null,
            models:this.camera.models || [], mqtt_ready:!!this.client.connected,
            camera_note:this.camera.busy?'Camera đang đăng ký/xác minh khuôn mặt.':''}
    }
    renew() {
        if(!this.session) return
        this.publish('n21/gate01/cmd',{act:'face_session',session:this.session.id,ttl_ms:20000})
        this.publish('n21/cam01/auto',{act:'start',session:this.session.id,ma_ca:this.session.ma_ca,ttl_ms:20000})
    }
    async start(id,owner) {
        if(!this.moCongBangMat) throw new Error('Đã tắt mở cổng chỉ bằng khuôn mặt: sinh viên quẹt thẻ ở cổng, camera xác minh khuôn mặt (trang Thiết bị & RFID).')
        if(this.enrollment) throw new Error('Hãy tắt camera đăng ký khuôn mặt trước khi nhận sinh viên vào thi.')
        if(typeof owner!=='string'||owner.length<8||owner.length>100) throw new Error('Phiên trình duyệt không hợp lệ. Hãy tải lại trang.')
        if(this.session && this.session.owner!==owner) throw new Error('Camera đang được điều khiển ở một cửa sổ khác.')
        if(this.pending) throw new Error('Đang chờ cổng xác nhận; chưa thể đổi ca.')
        const c=await this.exam(id), code=windowFor(c,this.clock())
        if(!['HOP_LE','MUON'].includes(code)) throw new Error(messages[code])
        if(c.ma_cong!=='gate01') throw new Error('Ca này không thuộc cổng gate01.')
        if(!this.client.connected) throw new Error('Chưa kết nối MQTT.')
        if(!this.cameraReady()) throw new Error('Hãy chạy lại Camera AI bản mới và kiểm tra webcam.')
        if(this.camera.busy) throw new Error('Chờ camera đăng ký/xác minh khuôn mặt xong.')
        if(!this.gateReady()) throw new Error('Hãy Build firmware v5 và chạy Wokwi; chưa nhận được xác nhận từ cổng.')
        const rows=await this.roster(id)
        if(!rows.length) throw new Error('Ca này chưa có sinh viên đăng ký.')
        if(!rows.some(s=>s.da_dang_ky_mat && (this.camera.models||[]).includes(s.mssv))) throw new Error('Chưa có mẫu khuôn mặt của sinh viên trong ca. Hãy đăng ký khuôn mặt trước.')
        await this.stop()
        this.session={id:randomUUID(),ma_ca:Number(id),owner,expires:this.clock()+25000}
        this.onMode(true); this.renew(); this.event('SAN_SANG','Camera đang nhận diện. Mỗi lượt chỉ một sinh viên đứng trước camera.')
        return this.overview(id)
    }
    async stop() {
        if(this.session) {
            this.publish('n21/cam01/auto',{act:'stop',session:this.session.id})
            this.publish('n21/gate01/cmd',{act:'face_stop',session:this.session.id})
        }
        this.session=null; this.onMode(false)
    }
    async reject(code,text,p={},c={}) {
        this.event(code,text,{mssv:p.mssv,ho_ten:p.ho_ten})
        if(this.session) this.publish('n21/gate01/cmd',{act:'face_deny',session:this.session.id,
            d1:code==='DA_DIEM_DANH'?'DA DIEM DANH':'KHONG CHO VAO',d2:'Xem Dashboard',bip:2})
        if(c.ma_ca) await this.run(`INSERT INTO diem_danh(thoi_gian,ma_cong,mssv,ma_ca,ket_qua,ghi_chu,diem_giong,anh) VALUES(?,?,?,?,?,?,?,?)`,
            [localTime(new Date(this.clock())),'gate01',p.mssv||null,c.ma_ca,code,text,p.diem??null,p.anh||null])
    }
    async recognized(p) {
        if(!this.moCongBangMat) return
        if(!this.session || p.session!==this.session.id || Number(p.ma_ca)!==this.session.ma_ca || this.clock()>this.session.expires) return
        if(!this.cameraReady() || this.camera.busy || !this.gateReady()) { this.event('MAT_KET_NOI','Camera hoặc cổng không còn phản hồi.'); await this.stop(); return }
        // Bỏ bản tin cũ/retained; clock camera và server cùng laptop.
        if(!Number.isFinite(p.ts)||Math.abs(this.clock()-p.ts)>5000) return
        const c=await this.exam(this.session.ma_ca), code=windowFor(c,this.clock())
        if(!['HOP_LE','MUON'].includes(code)) { await this.reject(code,messages[code],p,c); await this.stop(); return }
        if(!p.mssv || p.khop!==true || !Number.isFinite(p.diem)||p.diem<0.363) return this.reject('KHONG_NHAN_DIEN','Không nhận diện được sinh viên. Hãy nhìn thẳng camera, đủ ánh sáng.',{},c)
        const rows=await this.roster(c.ma_ca), sv=rows.find(s=>s.mssv===p.mssv)
        if(!sv) return this.reject('KHONG_DANG_KY','Sinh viên này không đăng ký ca thi đang chọn.',p,c)
        p={...p,ho_ten:sv.ho_ten,anh:typeof p.anh==='string'&&/^[\w.-]+\.jpg$/.test(p.anh)?p.anh:null}
        if(!sv.da_dang_ky_mat) return this.reject('CHUA_DANG_KY_MAT','Sinh viên chưa đăng ký khuôn mặt.',p,c)
        if(sv.gio_vao || sv.xu_ly==='DA_VAO') return this.reject('DA_DIEM_DANH',`${sv.ho_ten} đã vào lúc ${sv.gio_vao || 'trước đó'}. Không mở cổng lần nữa.`,p,c)
        if(sv.xu_ly==='CAN_KIEM_TRA') return this.reject('CAN_KIEM_TRA','Lượt trước chưa xác nhận được cổng. Giám thị kiểm tra và đối soát ở trang Điểm danh theo ca.',p,c)
        if(this.pending || sv.xu_ly==='DANG_MO') { this.event('DANG_MO','Đang chờ cổng xác nhận lượt trước.'); return }
        const request=randomUUID(), record={...p,ma_ca:c.ma_ca,ket_qua:code}
        await this.run('INSERT INTO camera_vao(ma_ca,mssv,ma_lenh,trang_thai,du_lieu) VALUES(?,?,?,?,?)',[c.ma_ca,p.mssv,request,'DANG_MO',JSON.stringify(record)])
        this.pending={id:request,record,session:this.session.id,sent:this.clock(),attempts:1}
        this.sendOpen(); this.event('DANG_MO',`Đã nhận diện ${sv.ho_ten}. Đang chờ cổng mở.`,{mssv:p.mssv})
    }
    sendOpen() {
        const p=this.pending
        this.publish('n21/gate01/cmd',{act:'face_open',session:p.session,ma_lenh:p.id,d1:'MOI VAO',
            d2:p.record.ho_ten.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toUpperCase().slice(0,16)})
    }
    async ack(p, manual=false) {
        if(p.act==='face_ready') { this.gate={version:p.version,seen:this.clock()}; return }
        if(p.act!=='face_open'||!['opened','busy','expired'].includes(p.result)) return
        const stored=await this.all('SELECT * FROM camera_vao WHERE ma_lenh=?',[p.ma_lenh])
        if(!stored.length||stored[0].trang_thai==='DA_VAO') return
        const row=stored[0], r=JSON.parse(row.du_lieu)
        if(p.result==='opened') {
            const time=localTime(new Date(this.clock()))
            await this.exec('BEGIN IMMEDIATE')
            try {
                await this.run("UPDATE camera_vao SET trang_thai='DA_VAO',thoi_gian=? WHERE ma_lenh=?",[time,p.ma_lenh])
                await this.run(`INSERT INTO diem_danh(thoi_gian,ma_cong,mssv,ma_ca,ket_qua,ghi_chu,diem_giong,anh)
                    SELECT ?,?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM diem_danh WHERE ma_ca=? AND mssv=? AND ket_qua IN ('HOP_LE','MUON'))`,
                    [time,'gate01',r.mssv,r.ma_ca,r.ket_qua,manual?'Giám thị đối soát và xác nhận đã vào; giờ ghi nhận là giờ đối soát':'Nhận diện trực tiếp; ESP32 xác nhận mở cổng',r.diem,r.anh,r.ma_ca,r.mssv])
                await this.exec('COMMIT')
            } catch(e) { await this.exec('ROLLBACK'); throw e }
            this.event('DA_VAO',`${r.ho_ten} đã vào lúc ${time}.`,{mssv:r.mssv,ho_ten:r.ho_ten,anh:r.anh})
        } else {
            await this.run('DELETE FROM camera_vao WHERE ma_lenh=?',[p.ma_lenh])
            this.event('CONG_BAN',p.result==='busy'?'Cổng đang bận. Chờ cổng đóng, rời khung hình rồi thử lại.':'Phiên mở cổng đã hết hạn. Hãy mở camera lại.')
        }
        if(this.pending?.id===p.ma_lenh) this.pending=null
    }
    async tick() {
        const now=this.clock()
        if(this.enrollment && (now>this.enrollment.expires || !this.cameraReady())) await this.stopEnrollment()
        if(this.enrollJob && ['pending','capturing'].includes(this.enrollJob.state) && now>this.enrollJob.deadline) {
            this.enrollJob={...this.enrollJob,state:'error',text:'Camera không trả kết quả đúng hạn. Hãy tắt camera rồi mở lại.'}
            await this.stopEnrollment()
        }
        if(now-this.lastPing>5000) { this.ping();this.lastPing=now }
        if(this.session) {
            const c=await this.exam(this.session.ma_ca)
            if(now>this.session.expires || !this.cameraReady() || !this.gateReady() || !['HOP_LE','MUON'].includes(windowFor(c,now))) {
                this.event('DA_DUNG','Đã dừng camera: hết thời gian nhận sinh viên, đóng trang hoặc mất kết nối.'); await this.stop()
            }
        }
        if(this.pending && now-this.pending.sent>2000) {
            if(this.pending.attempts<3 && this.session) { this.pending.attempts++;this.pending.sent=now;this.sendOpen() }
            else {
                await this.run("UPDATE camera_vao SET trang_thai='CAN_KIEM_TRA' WHERE ma_lenh=? AND trang_thai='DANG_MO'",[this.pending.id])
                this.event('CAN_KIEM_TRA','Chưa nhận được xác nhận mở cổng. Chưa ghi đã vào; giám thị kiểm tra ở trang Điểm danh theo ca.')
                this.pending=null
            }
        }
    }
    // Ca khác mà sinh viên đã đăng ký, trùng giờ với ca c (04/12/2026): cùng ngày và khoảng [bắt đầu, kết thúc) giao nhau.
    // Hai ca nối tiếp (một ca kết thúc 10:00, ca kia bắt đầu 10:00) không tính là trùng.
    async caTrungGio(mssv,c) {
        return this.all(`SELECT c2.ma_ca,c2.ten_mon,c2.gio_bat_dau,c2.gio_ket_thuc,c2.ma_phong
            FROM dang_ky_thi k JOIN ca_thi c2 ON c2.ma_ca=k.ma_ca
            WHERE k.mssv=? AND c2.ma_ca<>? AND c2.ngay=? AND c2.gio_bat_dau<? AND ?<c2.gio_ket_thuc
            ORDER BY c2.gio_bat_dau`,[mssv,c.ma_ca,c.ngay,c.gio_ket_thuc,c.gio_bat_dau])
    }
    async register(body,remove=false) {
        const c=await this.exam(body.ma_ca)
        if(!remove) validateExamInput(c)
        if(stamp(c,'gio_ket_thuc')<=this.clock()) throw new Error('Ca đã kết thúc, không thể thay đổi đăng ký.')
        if(!remove) {
            if(!beforeExamStart(c,this.clock())) throw new Error('Chỉ được đăng ký vào ca thi chưa đến giờ bắt đầu.')
        }
        const s=await this.all('SELECT mssv FROM sinh_vien WHERE mssv=?',[String(body.mssv||'')])
        if(!s.length) throw new Error('Không tìm thấy sinh viên.')
        if(!remove) {
            const t=(await this.caTrungGio(body.mssv,c))[0]
            if(t) throw new Error(`Không đăng ký được: ${body.mssv} đã có ca ${t.ma_ca} (${t.ten_mon}, ${t.gio_bat_dau}–${t.gio_ket_thuc}, phòng ${t.ma_phong}) trùng giờ với ca ${c.ma_ca} (${c.gio_bat_dau}–${c.gio_ket_thuc}). Một sinh viên không thi hai ca trùng giờ.`)
        }
        if(remove) {
            const r=(await this.roster(c.ma_ca)).find(r=>r.mssv===body.mssv)
            if(r&&(r.gio_vao||r.xu_ly!=='CHUA_VAO')) throw new Error('Không thể hủy đăng ký của sinh viên đã vào hoặc đang chờ xác nhận.')
            await this.run('DELETE FROM dang_ky_thi WHERE ma_ca=? AND mssv=?',[c.ma_ca,body.mssv])
        } else await this.run('INSERT OR IGNORE INTO dang_ky_thi(ma_ca,mssv) VALUES(?,?)',[c.ma_ca,body.mssv])
        return {ok:true,text:remove?'Đã hủy đăng ký.':'Đã đăng ký sinh viên vào ca thi.'}
    }
    // Xóa ca thi (04/12/2026): xóa ca và các đăng ký dự thi của ca trong một giao dịch.
    // Lịch sử quẹt thẻ (diem_danh, camera_vao) vẫn giữ để đối soát, giống "Xóa sinh viên"; mã ca là AUTOINCREMENT nên không bị
    // dùng lại cho ca mới (riêng ca demo 1, 2 thì nút "Đặt lại ca demo" tự xóa và tạo lại cả lịch sử).
    // Ca đã có lượt quẹt, hoặc đang trong giờ mở cổng/đang thi, phải gửi xac_nhan: true. Còn lượt chờ đối soát thì không xóa.
    async deleteExam(body) {
        const id=Number(body.ma_ca)
        if(!Number.isInteger(id)||id<=0) throw new Error('Mã ca không hợp lệ.')
        const c=(await this.all('SELECT * FROM ca_thi WHERE ma_ca=?',[id]))[0]
        if(!c) throw new Error('Không tìm thấy ca thi.')
        if(this.session?.ma_ca===id) throw new Error('Camera nhận diện đang mở cho ca này. Hãy tắt camera trước khi xóa ca.')
        const dem=async(sql)=>(await this.all(sql,[id]))[0].n
        const cho=await dem("SELECT COUNT(*) AS n FROM camera_vao WHERE ma_ca=? AND trang_thai IN ('DANG_MO','CAN_KIEM_TRA')")
        if(cho) throw new Error(`Ca ${id} còn ${cho} lượt vào cổng đang chờ xác nhận hoặc đối soát. Đối soát xong ở trang Điểm danh theo ca rồi mới xóa được.`)
        const soDangKy=await dem('SELECT COUNT(*) AS n FROM dang_ky_thi WHERE ma_ca=?')
        const soLuot=await dem('SELECT COUNT(*) AS n FROM diem_danh WHERE ma_ca=?')
        const dangDienRa=this.dangDienRa(c)
        if((soLuot||dangDienRa)&&body.xac_nhan!==true)
            throw new Error(`Ca ${id} ${soLuot?`đã có ${soLuot} lượt quẹt thẻ`:'đang trong giờ mở cổng hoặc đang thi'}. Cần xác nhận lần nữa mới xóa.`)
        await this.exec('BEGIN IMMEDIATE')
        try {
            await this.run('DELETE FROM dang_ky_thi WHERE ma_ca=?',[id])
            await this.run('DELETE FROM ca_thi WHERE ma_ca=?',[id])
            await this.exec('COMMIT')
        } catch(e) { await this.exec('ROLLBACK').catch(()=>{}); throw e }
        const ngay=String(c.ngay).split('-').reverse().join('/')
        return {ok:true,ma_ca:id,so_dang_ky:soDangKy,so_luot:soLuot,
            text:`Đã xóa ca ${id} (${c.ten_mon}, ${ngay} ${c.gio_bat_dau}–${c.gio_ket_thuc})`
                +(soDangKy?`, bỏ ${soDangKy} đăng ký dự thi`:'')+(soLuot?`; ${soLuot} lượt quẹt thẻ vẫn giữ trong lịch sử`:'')+'.'}
    }
    async reconcile(body) {
        const rows=await this.all("SELECT * FROM camera_vao WHERE ma_ca=? AND mssv=? AND trang_thai='CAN_KIEM_TRA'",[Number(body.ma_ca),body.mssv])
        if(!rows.length) throw new Error('Không có lượt cần đối soát.')
        if(body.entered===true) await this.ack({act:'face_open',ma_lenh:rows[0].ma_lenh,result:'opened'},true)
        else if(body.entered===false) await this.run('DELETE FROM camera_vao WHERE ma_lenh=?',[rows[0].ma_lenh])
        else throw new Error('Cần chọn kết quả kiểm tra thực tế.')
        await this.run('INSERT INTO diem_danh(thoi_gian,ma_cong,mssv,ma_ca,ket_qua,ghi_chu) VALUES(?,?,?,?,?,?)',
            [localTime(new Date(this.clock())),'gate01',body.mssv,Number(body.ma_ca),'DOI_SOAT',body.entered?'Giám thị xác nhận đã vào':'Giám thị xác nhận chưa vào, cho phép thử lại'])
        return {ok:true}
    }
    async students() {
        const rows=await this.all('SELECT mssv,ho_ten,uid,da_dang_ky_mat FROM sinh_vien ORDER BY ho_ten,mssv')
        return Promise.all(rows.map(async s=>{
            let photo=null
            if(s.da_dang_ky_mat && /^[A-Za-z0-9_-]{1,64}$/.test(s.mssv)) {
                try {const st=await fs.stat(path.join(this.dataset,s.mssv,'01.jpg'));if(st.isFile())photo='/n21/api/student-photo?mssv='+encodeURIComponent(s.mssv)+'&v='+Math.floor(st.mtimeMs)} catch(e){if(e.code!=='ENOENT')throw e}
            }
            return {...s,photo}
        }))
    }
    // Nhập danh sách sinh viên từ tệp Excel vào một ca chưa bắt đầu (04/12/2026).
    // MSSV mới: tạo sinh viên rồi đăng ký. MSSV đã có: giữ thông tin cũ (chỉ điền mã thẻ nếu đang trống), đăng ký vào ca.
    // Cả lần nhập là một giao dịch: lỗi giữa chừng thì không ghi gì. Trả danh sách sinh viên chưa có khuôn mặt để giám thị đi đăng ký.
    async importStudents(body) {
        const c=await this.exam(body.ma_ca)
        validateExamInput(c)
        if(!beforeExamStart(c,this.clock())) throw new Error('Chỉ nhập được vào ca thi chưa đến giờ bắt đầu.')
        if(typeof body.du_lieu!=='string'||!body.du_lieu) throw new Error('Chưa chọn tệp Excel.')
        const doc=await nhapExcel.docTepExcel(Buffer.from(body.du_lieu,'base64'))
        const kq={ma_ca:c.ma_ca,ten_mon:c.ten_mon,ten_tep:String(body.ten_tep||'').slice(0,200),
            so_dong:doc.dong.length+doc.bo_qua.length,tao_moi:0,da_co:0,dien_the:0,dang_ky_moi:0,da_dang_ky:0,
            bo_qua:doc.bo_qua,canh_bao:[...doc.canh_bao],chua_co_mat:[]}
        await this.exec('BEGIN IMMEDIATE')
        try {
            for(const d of doc.dong) {
                const cu=(await this.all('SELECT mssv,ho_ten,uid,da_dang_ky_mat FROM sinh_vien WHERE mssv=? COLLATE NOCASE',[d.mssv]))[0]
                // Chỉ ghi MSSV: sinh viên đã có thì dùng thông tin trong hệ thống; MSSV mới thì cần họ tên để tạo
                if(!cu&&!d.ho_ten) { kq.bo_qua.push({dong:d.dong,mssv:d.mssv,ly_do:'MSSV chưa có trong hệ thống nên cần họ tên'}); continue }
                const mssv=cu?cu.mssv:d.mssv
                // Sinh viên đã có ca khác trùng giờ thì không đăng ký (kiểm trước khi ghi gì cho dòng này)
                const t=cu?(await this.caTrungGio(mssv,c))[0]:null
                if(t) { kq.bo_qua.push({dong:d.dong,mssv,ly_do:`Trùng giờ với ca ${t.ma_ca} (${t.ten_mon}, ${t.gio_bat_dau}–${t.gio_ket_thuc}) đã đăng ký`}); continue }
                let uid=d.uid||null
                if(uid) {
                    const chu=(await this.all('SELECT mssv FROM sinh_vien WHERE uid=? COLLATE NOCASE AND mssv<>?',[uid,mssv]))[0]
                    if(chu){kq.canh_bao.push({dong:d.dong,mssv,noi_dung:`Mã thẻ ${uid} đang thuộc sinh viên ${chu.mssv}, chưa gán`});uid=null}
                }
                if(!cu) {
                    await this.run('INSERT INTO sinh_vien(mssv,ho_ten,uid,da_dang_ky_mat) VALUES(?,?,?,0)',[mssv,d.ho_ten,uid])
                    kq.tao_moi++
                } else {
                    kq.da_co++
                    if(d.ho_ten&&!nhapExcel.cungTen(cu.ho_ten,d.ho_ten)) kq.canh_bao.push({dong:d.dong,mssv,noi_dung:`Họ tên trong tệp "${d.ho_ten}" khác hệ thống "${cu.ho_ten}", giữ theo hệ thống`})
                    if(uid&&!cu.uid) { await this.run('UPDATE sinh_vien SET uid=? WHERE mssv=?',[uid,mssv]); kq.dien_the++ }
                    else if(uid&&String(cu.uid).toUpperCase()!==uid) kq.canh_bao.push({dong:d.dong,mssv,noi_dung:`Mã thẻ trong tệp ${uid} khác hệ thống ${cu.uid}, giữ theo hệ thống`})
                }
                const r=await this.run('INSERT OR IGNORE INTO dang_ky_thi(ma_ca,mssv) VALUES(?,?)',[c.ma_ca,mssv])
                if(r.changes) kq.dang_ky_moi++; else kq.da_dang_ky++
                if(!cu||!cu.da_dang_ky_mat) kq.chua_co_mat.push({mssv,ho_ten:cu?cu.ho_ten:d.ho_ten,moi:!cu})
            }
            await this.exec('COMMIT')
        } catch(e) { await this.exec('ROLLBACK').catch(()=>{}); throw e }
        kq.bo_qua.sort((a,b)=>a.dong-b.dong)
        kq.text=`Đã nhập vào ca ${c.ma_ca} (${c.ten_mon}): tạo mới ${kq.tao_moi}, đã có ${kq.da_co} sinh viên; đăng ký mới ${kq.dang_ky_moi}, đã đăng ký từ trước ${kq.da_dang_ky}.`
            +(kq.dien_the?` Điền mã thẻ cho ${kq.dien_the} sinh viên.`:'')+(kq.bo_qua.length?` Bỏ qua ${kq.bo_qua.length} dòng.`:'')
        return kq
    }
    enrollmentState() {
        return {camera_ready:!!this.cameraReady(),supported:this.camera.version>=3,
            attendance_active:!!this.session,camera_busy:!!this.camera.busy,
            preview:this.enrollment?{id:this.enrollment.id,owner:this.enrollment.owner}:null,job:this.enrollJob}
    }
    renewEnrollment() {if(this.enrollment)this.publish('n21/cam01/auto',{act:'enroll_preview_start',session:this.enrollment.id})}
    async startEnrollment(owner) {
        if(typeof owner!=='string'||owner.length<8||owner.length>100)throw new Error('Phiên trình duyệt không hợp lệ.')
        if(this.session||this.pending)throw new Error('Hãy dừng nhận diện vào thi trước khi đăng ký khuôn mặt.')
        if(this.enrollment && this.enrollment.owner!==owner)throw new Error('Camera đăng ký đang mở ở cửa sổ khác.')
        if(!this.client.connected||!this.cameraReady()||this.camera.version<3)throw new Error('Hãy chạy Camera AI bản mới trước khi mở camera đăng ký.')
        if(!this.enrollment && this.camera.busy)throw new Error('Camera đang bận. Vui lòng chờ.')
        if(!this.enrollment){this.enrollment={id:randomUUID(),owner,expires:this.clock()+25000};this.enrollJob=null}
        this.renewEnrollment()
        return this.enrollmentState()
    }
    async stopEnrollment() {
        if(this.enrollment)this.publish('n21/cam01/auto',{act:'enroll_preview_stop',session:this.enrollment.id})
        this.enrollment=null
        if(['pending','capturing'].includes(this.enrollJob?.state))this.enrollJob={...this.enrollJob,state:'cancelled',text:'Đã tắt camera và hủy chụp. Mẫu cũ được giữ nguyên.'}
    }
    async captureEnrollment(body) {
        if(!this.enrollment||this.enrollment.owner!==body.owner)throw new Error('Hãy mở camera đăng ký ở cửa sổ này trước.')
        if(!this.client.connected||!this.cameraReady())throw new Error('Camera mất kết nối.')
        if(['pending','capturing'].includes(this.enrollJob?.state))throw new Error('Đang chụp khuôn mặt. Vui lòng chờ.')
        const mssv=String(body.mssv||'')
        if(!/^[A-Za-z0-9_-]{1,64}$/.test(mssv))throw new Error('MSSV chỉ gồm chữ, số, dấu gạch ngang hoặc gạch dưới.')
        if(!(await this.all('SELECT mssv FROM sinh_vien WHERE mssv=?',[mssv])).length)throw new Error('Hãy lưu thông tin sinh viên trước khi đăng ký khuôn mặt.')
        this.enrollJob={request:randomUUID(),mssv,count:0,total:20,state:'pending',text:'Đang yêu cầu camera chụp…',deadline:this.clock()+35000}
        this.publish('n21/cam01/auto',{act:'enroll_capture',session:this.enrollment.id,request:this.enrollJob.request,mssv})
        return this.enrollmentState()
    }
    async enrollStatus(p) {
        const j=p.job
        if(!this.enrollment||p.session!==this.enrollment.id||!j||j.request!==this.enrollJob?.request||j.mssv!==this.enrollJob.mssv) return
        if(!['pending','capturing'].includes(this.enrollJob.state))return
        if(!['capturing','success','error','cancelled'].includes(j.state))return
        if(j.state==='success') {
            await fs.access(path.join(this.dataset,j.mssv,'01.jpg'))
            await this.run('UPDATE sinh_vien SET da_dang_ky_mat=1 WHERE mssv=?',[j.mssv])
        }
        this.enrollJob={...this.enrollJob,state:j.state,count:Number(j.count)||0,total:20,text:String(j.text||'')}
    }
    async handle(method,action,query={},body={}) {
        if(method==='GET') {
            if(action==='students')return {students:await this.students()}
            if(action==='enroll-state')return this.enrollmentState()
            if(action==='import-template')return {_tep:{ten:'mau_danh_sach_sinh_vien.xlsx',kieu:nhapExcel.KIEU_XLSX,du_lieu:await nhapExcel.taoTepMau()}}
            if(action==='student-photo') {
                const mssv=String(query.mssv||'')
                if(!/^[A-Za-z0-9_-]{1,64}$/.test(mssv))throw new Error('MSSV không hợp lệ.')
                const s=await this.all('SELECT da_dang_ky_mat FROM sinh_vien WHERE mssv=?',[mssv])
                if(!s[0]?.da_dang_ky_mat)throw new Error('Sinh viên chưa có ảnh khuôn mặt.')
                return fs.readFile(path.join(this.dataset,mssv,'01.jpg'))
            }
            if(action==='enroll-preview') {
                if(!this.enrollment||!this.cameraReady())throw new Error('Camera đăng ký chưa bật.')
                const file=path.join(this.root,'anh_chup','enroll_preview.jpg'),st=await fs.stat(file)
                if(this.clock()-st.mtimeMs>4000)throw new Error('Chưa có hình mới từ camera.')
                return fs.readFile(file)
            }
            if(action==='overview') return this.overview(query.ma_ca)
            if(action==='exams') return {exams:query.scope==='registration'?await this.registrationExams():await this.exams(query.all==='1'),students:await this.all('SELECT mssv,ho_ten FROM sinh_vien ORDER BY ho_ten')}
            if(action==='roster') return {exam:await this.exam(query.ma_ca),students:await this.roster(query.ma_ca)}
            if(action==='preview') {
                if(!this.session||!this.cameraReady()) throw new Error('Camera chưa bật.')
                const file=path.join(this.root,'anh_chup','camera_preview.jpg'), st=await fs.stat(file)
                if(this.clock()-st.mtimeMs>4000) throw new Error('Chưa có hình mới từ camera.')
                return fs.readFile(file)
            }
        }
        if(method==='POST') {
            if(action==='enroll-start')return this.startEnrollment(body.owner)
            if(action==='enroll-capture')return this.captureEnrollment(body)
            if(action==='enroll-stop'||action==='enroll-heartbeat') {
                if(this.enrollment && this.enrollment.owner!==body.owner)throw new Error('Camera đăng ký đang mở ở cửa sổ khác.')
                if(action==='enroll-stop')await this.stopEnrollment()
                else if(this.enrollment){this.enrollment.expires=this.clock()+25000;this.renewEnrollment()}
                return this.enrollmentState()
            }
            if(action==='start') return this.start(body.ma_ca,body.owner)
            if(action==='heartbeat') {
                if(this.session?.owner===body.owner) { this.session.expires=this.clock()+25000;this.renew() }
                return {ok:true}
            }
            if(action==='stop') {
                if(this.session && this.session.owner!==body.owner) throw new Error('Camera đang được điều khiển ở cửa sổ khác.')
                await this.stop(); return {ok:true}
            }
            if(action==='register') return this.register(body)
            if(action==='unregister') return this.register(body,true)
            if(action==='import-students') return this.importStudents(body)
            if(action==='delete-exam') return this.deleteExam(body)
            if(action==='reconcile') return this.reconcile(body)
        }
        throw new Error('Yêu cầu không hợp lệ.')
    }
    async close() {
        clearInterval(this.timer); await this.sequence; await this.stop(); await this.stopEnrollment(); this.closed=true
        await new Promise(resolve=>this.client.end(false,{},resolve))
        await new Promise(resolve=>this.db.close(resolve))
    }
}
module.exports={DiemDanhCamera,windowFor,localTime}
