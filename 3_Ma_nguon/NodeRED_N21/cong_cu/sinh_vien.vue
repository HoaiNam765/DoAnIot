<template>
  <section class="n21-camera">
    <div class="n21-heading"><div><h2>Thông tin sinh viên</h2><p>Xem hồ sơ và ảnh khuôn mặt đã đăng ký.</p></div><a href="/dashboard/quan-ly#dang-ky-khuon-mat">Đăng ký khuôn mặt →</a></div>
    <div v-if="error" class="n21-alert error" role="alert">{{error}}</div>
    <div class="n21-form-grid"><label>Tìm sinh viên<input v-model="search" placeholder="Họ tên, MSSV hoặc mã thẻ RFID" aria-label="Tìm thông tin sinh viên"></label><label>Khuôn mặt<select v-model="filter" aria-label="Lọc đăng ký khuôn mặt"><option value="all">Tất cả sinh viên</option><option value="yes">Đã đăng ký khuôn mặt</option><option value="no">Chưa đăng ký khuôn mặt</option></select></label></div>
    <p class="n21-muted">Hiển thị {{filtered.length}} / {{students.length}} sinh viên · {{students.filter(s=>s.da_dang_ky_mat).length}} đã đăng ký khuôn mặt</p>
    <div class="n21-student-grid"><article class="n21-panel n21-student-card" v-for="s in filtered" :key="s.mssv">
      <div class="n21-portrait"><img v-if="s.photo&&!failed[s.mssv]" :src="s.photo" :alt="'Ảnh khuôn mặt của '+s.ho_ten" @error="failed[s.mssv]=true"><span v-else>{{s.da_dang_ky_mat?'Chưa có ảnh mẫu để hiển thị':'Chưa đăng ký khuôn mặt'}}</span></div>
      <div class="n21-student-detail"><h3>{{s.ho_ten}}</h3><dl><dt>MSSV</dt><dd>{{s.mssv}}</dd><dt>Thẻ RFID</dt><dd>{{s.uid||'Chưa gán thẻ'}}</dd></dl><span class="n21-badge" :class="s.da_dang_ky_mat?'present':''">{{s.da_dang_ky_mat?'Đã đăng ký khuôn mặt':'Chưa đăng ký khuôn mặt'}}</span><p><a :href="'/dashboard/quan-ly?mssv='+encodeURIComponent(s.mssv)+'#dang-ky-khuon-mat'">{{s.da_dang_ky_mat?'Đăng ký lại khuôn mặt':'Đăng ký khuôn mặt'}} →</a></p></div>
    </article></div>
    <div v-if="!filtered.length" class="n21-panel n21-muted">{{students.length?'Không có sinh viên phù hợp bộ lọc.':'Chưa có sinh viên trong hệ thống.'}}</div>
  </section>
</template>
<script>
export default {
  data(){return{students:[],search:'',filter:'all',error:'',failed:{},loading:false,timer:null}},
  computed:{filtered(){const q=this.search.toLocaleLowerCase('vi');return this.students.filter(s=>(this.filter==='all'||!!s.da_dang_ky_mat===(this.filter==='yes'))&&`${s.mssv} ${s.ho_ten} ${s.uid||''}`.toLocaleLowerCase('vi').includes(q))}},
  methods:{async refresh(){if(this.loading)return;this.loading=true;try{const r=await fetch('/n21/api/students',{cache:'no-store'}),j=await r.json();if(!r.ok)throw Error(j.error||'Không tải được sinh viên.');for(const s of j.students)if(this.students.find(old=>old.mssv===s.mssv)?.photo!==s.photo)delete this.failed[s.mssv];this.students=j.students;this.error=''}catch(e){this.error=e.message}finally{this.loading=false}}},
  mounted(){this.refresh();this.timer=setInterval(()=>this.refresh(),5000)},beforeUnmount(){clearInterval(this.timer)}
}
</script>
