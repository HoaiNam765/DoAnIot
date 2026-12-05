<template>
    <div v-if="msg && msg.payload && msg.payload.ket_qua" class="lq">
        <div class="kq" :style="{ background: msg.payload.mau }">{{ msg.payload.ket_qua }}</div>
        <div class="ten">{{ msg.payload.ho_ten || 'Không rõ chủ thẻ' }}<span v-if="msg.payload.mssv"> · {{ msg.payload.mssv }}</span></div>
        <div class="phu">{{ msg.payload.thoi_gian }} · thẻ {{ msg.payload.uid }}</div>
        <div class="phu" v-if="msg.payload.ghi_chu">{{ msg.payload.ghi_chu }}</div>
        <img v-if="msg.payload.anh" :src="'/anh/' + msg.payload.anh" class="anh" alt="Ảnh camera AI">
    </div>
    <div v-else class="phu">Chưa có lần quẹt thẻ nào kể từ khi mở trang.</div>
</template>

<style scoped>
.lq { display: flex; flex-direction: column; gap: 6px; }
.kq { color: #fff; font-weight: 700; font-size: 1.3rem; padding: 8px 12px; border-radius: 6px; text-align: center; letter-spacing: 1px; }
.ten { font-weight: 600; font-size: 1.05rem; }
.phu { color: #5b6470; font-size: 0.9rem; }
.anh { width: 100%; border-radius: 6px; margin-top: 4px; }
</style>
