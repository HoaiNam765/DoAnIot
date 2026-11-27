<template>
<section class="n21-camera n21-exam-list">
  <h3>Danh sách ca thi</h3>
  <p class="n21-muted">Chuẩn bị mở: chưa tới giờ bắt đầu. Đang mở: từ giờ bắt đầu đến hết 15 phút đầu. Đã đóng: quá giờ bắt đầu 15 phút hoặc ca đã kết thúc.</p>
  <div class="n21-date-filters"><label>Từ ngày<input type="date" v-model="dateFrom" aria-label="Danh sách ca: từ ngày"></label><label>Đến ngày<input type="date" v-model="dateTo" aria-label="Danh sách ca: đến ngày"></label></div>
  <div class="n21-actions"><button @click="today">Hôm nay</button><button @click="dateFrom='';dateTo=''">Bỏ lọc ngày</button><span class="n21-muted">{{filtered.length}} ca thi</span></div>
  <input v-model="search" placeholder="Tìm môn thi, mã ca hoặc phòng" aria-label="Tìm trong danh sách ca">
  <p v-if="dateFrom&&dateTo&&dateFrom>dateTo" class="n21-alert error">Ngày bắt đầu lọc phải trước hoặc bằng ngày kết thúc lọc.</p><p v-if="error" class="n21-alert error">{{error}}</p>
  <div class="n21-table-wrap"><table><thead><tr><th>Mã ca</th><th>Môn thi</th><th>Ngày</th><th>Giờ thi</th><th>Phòng</th><th>Trạng thái</th></tr></thead><tbody><tr v-for="c in filtered" :key="c.ma_ca"><td>{{c.ma_ca}}</td><td>{{c.ten_mon}}</td><td>{{c.ngay.split('-').reverse().join('/')}}</td><td>{{c.gio_bat_dau}}–{{c.gio_ket_thuc}}</td><td>{{c.ma_phong}}</td><td><span class="n21-badge" :class="c.ma_trang_thai">{{c.trang_thai}}</span></td></tr><tr v-if="!filtered.length"><td colspan="6">Không có ca thi phù hợp bộ lọc.</td></tr></tbody></table></div>
</section>
</template>
<script>
export default {
 data(){return{exams:[],dateFrom:'',dateTo:'',search:'',error:'',timer:null,loading:false}},
 computed:{filtered(){const q=this.search.toLocaleLowerCase('vi');return this.exams.filter(c=>(!this.dateFrom||c.ngay>=this.dateFrom)&&(!this.dateTo||c.ngay<=this.dateTo)&&`${c.ma_ca} ${c.ten_mon} ${c.ma_phong}`.toLocaleLowerCase('vi').includes(q))}},
 methods:{today(){const d=new Date(),p=n=>String(n).padStart(2,'0');this.dateFrom=this.dateTo=`${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`},async refresh(){if(this.loading)return;this.loading=true;try{const r=await fetch('/n21/api/exams?all=1',{cache:'no-store'});const j=await r.json();if(!r.ok)throw new Error(j.error);this.exams=j.exams;this.error=''}catch(e){this.error=e.message}finally{this.loading=false}}},
 mounted(){this.refresh();this.timer=setInterval(()=>this.refresh(),2000)},beforeUnmount(){clearInterval(this.timer)}
}
</script>
