<template>
  <section class="n21-camera" id="dang-ky-khuon-mat">
    <div class="n21-heading"><div><h2>Đăng ký khuôn mặt</h2><p>Bật camera để canh khuôn mặt, sau đó chụp 20 ảnh cho sinh viên đã chọn.</p></div><a href="/dashboard/sinh-vien">Xem thông tin sinh viên →</a></div>
    <div class="n21-health"><span :class="state.camera_ready&&state.supported?'ok':'warn'">● {{state.camera_ready&&state.supported?'Camera sẵn sàng':'Hãy chạy Camera AI bản mới'}}</span><span v-if="state.attendance_active" class="warn">Đang nhận diện vào thi; hãy dừng ở trang Giám sát cổng.</span></div>
    <div v-if="error" role="alert" class="n21-alert error">{{error}}</div>
    <label class="n21-field">Sinh viên đăng ký khuôn mặt
      <input v-model="search" placeholder="Tìm theo MSSV hoặc họ tên" aria-label="Tìm sinh viên đăng ký mặt" :disabled="capturing">
      <select v-model="selected" aria-label="Sinh viên đăng ký khuôn mặt" :disabled="capturing||busy"><option value="">Chọn sinh viên</option><option v-for="s in options" :key="s.mssv" :value="s.mssv">{{s.mssv}} · {{s.ho_ten}}{{s.da_dang_ky_mat?' · Đã có mẫu':''}}</option></select>
    </label>
    <p v-if="!students.length" class="n21-muted">Chưa có sinh viên. Hãy dùng biểu mẫu Thêm / sửa sinh viên trước.</p>
    <div class="n21-preview"><img v-if="mine&&preview" :src="preview" alt="Camera đăng ký khuôn mặt trực tiếp" @load="previewFailed=false" @error="previewFailed=true"><div v-if="!mine||previewFailed||!preview" class="n21-preview-label">{{state.preview&&!mine?'Camera đang được sử dụng ở cửa sổ khác':mine?'Đang chờ hình từ camera…':'Camera chưa mở'}}</div></div>
    <div class="n21-actions">
      <button class="primary" :disabled="busy||!!state.preview||state.attendance_active||!state.camera_ready||!state.supported||state.camera_busy" @click="act('enroll-start')">Bật camera đăng ký</button>
      <button v-if="mine" :disabled="busy" @click="act('enroll-stop')">Tắt camera</button>
      <button class="primary" :disabled="busy||!mine||!selected||capturing||previewFailed||!preview" @click="capture">{{capturing?'Đang chụp…':current?.da_dang_ky_mat?'Chụp lại 20 ảnh':'Chụp 20 ảnh khuôn mặt'}}</button>
    </div>
    <p class="n21-muted">Mỗi lần một người, nhìn thẳng rồi xoay nhẹ đầu. Tắt camera trong lúc chụp sẽ hủy lượt đang chụp và giữ mẫu cũ.</p>
    <div v-if="state.job" class="n21-alert" :class="state.job.state==='success'?'success':['error','cancelled'].includes(state.job.state)?'error':''" role="status" aria-live="polite"><strong>{{state.job.mssv}} · {{state.job.text}}</strong><small>{{state.job.count}} / {{state.job.total}} ảnh</small><progress :value="state.job.count" :max="state.job.total" aria-label="Tiến độ chụp khuôn mặt"></progress></div>
    <div v-if="current?.photo" class="n21-saved-photo"><img :src="current.photo" alt="Ảnh khuôn mặt đã lưu"><div><strong>{{current.ho_ten}}</strong><p class="n21-muted">Ảnh khuôn mặt đã lưu · {{current.mssv}}</p></div></div>
  </section>
</template>
<script>
export default {
  data(){return{students:[],state:{},selected:'',search:'',owner:'',error:'',busy:false,loading:false,preview:'',previewFailed:true,lastBeat:0,timer:null,previewTimer:null}},
  computed:{mine(){return this.state.preview?.owner===this.owner},capturing(){return ['pending','capturing'].includes(this.state.job?.state)},current(){return this.students.find(s=>s.mssv===this.selected)},options(){const q=this.search.toLocaleLowerCase('vi');return this.students.filter(s=>s.mssv===this.selected||`${s.mssv} ${s.ho_ten}`.toLocaleLowerCase('vi').includes(q))}},
  methods:{
    async api(action,body){const r=await fetch('/n21/api/'+action,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,cache:'no-store'});const j=await r.json();if(!r.ok)throw Error(j.error||'Không kết nối được hệ thống.');return j},
    async refresh(){if(this.loading||this.busy)return;this.loading=true;try{const [state,data]=await Promise.all([this.api('enroll-state'),this.api('students')]);this.state=state;this.students=data.students;if(this.mine&&Date.now()-this.lastBeat>6000){await this.api('enroll-heartbeat',{owner:this.owner});this.lastBeat=Date.now()}if(!this.mine){this.preview='';this.previewFailed=true}}catch(e){this.error=e.message}finally{this.loading=false}},
    async act(action){this.busy=true;this.error='';try{this.state=await this.api(action,{owner:this.owner,mssv:this.selected});if(action==='enroll-start')this.lastBeat=Date.now();if(action==='enroll-stop'){this.preview='';this.previewFailed=true}}catch(e){this.error=e.message}finally{this.busy=false}},
    async capture(){if(this.current?.da_dang_ky_mat&&!window.confirm('Chụp lại khuôn mặt cho '+this.current.ho_ten+' ('+this.selected+')? Mẫu mới sẽ thay mẫu cũ khi chụp thành công.'))return;await this.act('enroll-capture')},
    leave(){if(this.mine)fetch('/n21/api/enroll-stop',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({owner:this.owner}),keepalive:true}).catch(()=>{})}
  },
  mounted(){this.owner=crypto.randomUUID();this.selected=new URLSearchParams(location.search).get('mssv')||'';this.refresh();this.timer=setInterval(()=>this.refresh(),1000);this.previewTimer=setInterval(()=>{if(this.mine)this.preview='/n21/api/enroll-preview?t='+Date.now()},800);window.addEventListener('pagehide',this.leave)},
  beforeUnmount(){clearInterval(this.timer);clearInterval(this.previewTimer);window.removeEventListener('pagehide',this.leave);this.leave()}
}
</script>
