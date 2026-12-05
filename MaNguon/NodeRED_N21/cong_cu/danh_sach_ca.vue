<template>
<section class="n21-camera n21-exam-list">
  <h3>Danh sách ca thi</h3>
  <p class="n21-muted">Chuẩn bị mở: chưa tới giờ bắt đầu. Đang mở: từ giờ bắt đầu đến hết 15 phút đầu. Đã đóng: quá giờ bắt đầu 15 phút hoặc ca đã kết thúc.</p>
  <p class="n21-muted">Nút Xóa bỏ ca thi và các đăng ký dự thi của ca; lịch sử quẹt thẻ vẫn giữ lại để đối soát.</p>
  <div class="n21-date-filters"><label>Từ ngày<input type="date" v-model="dateFrom" aria-label="Danh sách ca: từ ngày"></label><label>Đến ngày<input type="date" v-model="dateTo" aria-label="Danh sách ca: đến ngày"></label></div>
  <div class="n21-actions"><button @click="today">Hôm nay</button><button @click="dateFrom='';dateTo=''">Bỏ lọc ngày</button><span class="n21-muted">{{filtered.length}} ca thi</span></div>
  <input v-model="search" placeholder="Tìm môn thi, mã ca hoặc phòng" aria-label="Tìm trong danh sách ca">
  <p v-if="dateFrom&&dateTo&&dateFrom>dateTo" class="n21-alert error">Ngày bắt đầu lọc phải trước hoặc bằng ngày kết thúc lọc.</p><p v-if="error" class="n21-alert error">{{error}}</p>
  <div v-if="notice" class="n21-alert" :class="noticeError?'error':'success'" role="status">{{notice}}</div>
  <div class="n21-table-wrap"><table><thead><tr><th>Mã ca</th><th>Môn thi</th><th>Ngày</th><th>Giờ thi</th><th>Phòng</th><th>Trạng thái</th><th class="thao-tac">Thao tác</th></tr></thead><tbody><tr v-for="c in filtered" :key="c.ma_ca"><td>{{c.ma_ca}}</td><td>{{c.ten_mon}}</td><td>{{c.ngay.split('-').reverse().join('/')}}</td><td>{{c.gio_bat_dau}}–{{c.gio_ket_thuc}}</td><td>{{c.ma_phong}}</td><td><span class="n21-badge" :class="c.ma_trang_thai">{{c.trang_thai}}</span></td><td class="thao-tac"><button :disabled="busy" @click="xoa(c)" :aria-label="'Xóa ca '+c.ma_ca">Xóa</button></td></tr><tr v-if="!filtered.length"><td colspan="7">Không có ca thi phù hợp bộ lọc.</td></tr></tbody></table></div>
</section>
</template>
<style scoped>
.n21-exam-list .thao-tac{position:sticky;right:0;background:#fff;box-shadow:-8px 0 8px -8px rgba(23,36,53,.3)}
.n21-exam-list th.thao-tac{background:#f4f7f8}
.n21-exam-list .thao-tac button{min-height:34px;padding:5px 12px;color:#a52f27;border-color:#e2b4ae}
</style>
<script>
export default {
 data(){return{exams:[],dateFrom:'',dateTo:'',search:'',error:'',timer:null,loading:false,busy:false,notice:'',noticeError:false}},
 computed:{filtered(){const q=this.search.toLocaleLowerCase('vi');return this.exams.filter(c=>(!this.dateFrom||c.ngay>=this.dateFrom)&&(!this.dateTo||c.ngay<=this.dateTo)&&`${c.ma_ca} ${c.ten_mon} ${c.ma_phong}`.toLocaleLowerCase('vi').includes(q))}},
 methods:{today(){const d=new Date(),p=n=>String(n).padStart(2,'0');this.dateFrom=this.dateTo=`${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`},async refresh(){if(this.loading)return;this.loading=true;try{const r=await fetch('/n21/api/exams?all=1',{cache:'no-store'});const j=await r.json();if(!r.ok)throw new Error(j.error);this.exams=j.exams;this.error=''}catch(e){this.error=e.message}finally{this.loading=false}},
  // Xóa ca thi (04/12/2026): hỏi xác nhận, nêu rõ số đăng ký sẽ bỏ, lịch sử quẹt thẻ được giữ, ca đang diễn ra
  async xoa(c){const dong=[`Xóa ca ${c.ma_ca} · ${c.ten_mon} · ${c.ngay.split('-').reverse().join('/')} ${c.gio_bat_dau}–${c.gio_ket_thuc} · ${c.ma_phong}?`];if(c.so_dang_ky)dong.push(`- Bỏ ${c.so_dang_ky} đăng ký dự thi của ca này.`);if(c.so_luot)dong.push(`- Ca đã có ${c.so_luot} lượt quẹt thẻ. Lịch sử này vẫn giữ trong cơ sở dữ liệu, nhưng ca không còn ở trang Điểm danh theo ca.`);if(c.dang_dien_ra)dong.push('- Ca đang trong giờ mở cổng hoặc đang thi: xóa xong, cổng không nhận sinh viên của ca này nữa.');dong.push('Không hoàn tác được.');if(!confirm(dong.join('\n')))return;this.busy=true;try{const r=await fetch('/n21/api/delete-exam',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ma_ca:c.ma_ca,xac_nhan:true}),cache:'no-store'});const j=await r.json();if(!r.ok)throw new Error(j.error);this.notice=j.text;this.noticeError=false;this.exams=this.exams.filter(x=>x.ma_ca!==c.ma_ca)}catch(e){this.notice=e.message;this.noticeError=true}finally{this.busy=false}}},
 mounted(){this.refresh();this.timer=setInterval(()=>this.refresh(),2000)},beforeUnmount(){clearInterval(this.timer)}
}
</script>
