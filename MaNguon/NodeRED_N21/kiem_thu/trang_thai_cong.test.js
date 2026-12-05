// Chế độ thẻ + khuôn mặt (từ 21/11, firmware v7): Node-RED không còn gửi face_ping cho cổng;
// "Cổng sẵn sàng" theo LWT n21/gate01/status, trạng thái cổng theo n21/gate01/state.
// Chạy: node --test kiem_thu/trang_thai_cong.test.js
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('events')
const fs = require('fs'), os = require('os'), path = require('path')
const { DiemDanhCamera } = require('../lib/diem_danh_camera')

class Broker extends EventEmitter {
    constructor() { super(); this.connected = true; this.sent = []; this.subs = [] }
    publish(topic, data) { this.sent.push({ topic, payload: JSON.parse(data) }) }
    subscribe(list) { this.subs.push(...list) }
    end(_force, _opts, done) { done() }
}

async function dichVu(t, moCongBangMat) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'n21-cong-')), client = new Broker()
    const s = new DiemDanhCamera({ root: dir, dataset: path.join(dir, 'dataset'), client, noTimer: true, moCongBangMat, onError: e => { throw e } })
    await s.ready
    await s.exec(fs.readFileSync(path.resolve(__dirname, '../csdl/schema.sql'), 'utf8'))
    t.after(async () => { await s.close(); fs.rmSync(dir, { recursive: true, force: true }) })
    client.emit('connect')
    const nhan = async (topic, text) => { client.emit('message', topic, Buffer.from(text)); await s.sequence }
    return { s, client, nhan }
}

test('Thẻ + mặt: không gửi face_ping; sẵn sàng theo LWT status', async t => {
    const { s, client, nhan } = await dichVu(t, false)
    assert.ok(client.subs.includes('n21/gate01/status') && client.subs.includes('n21/gate01/state'))
    assert.ok(!client.sent.some(m => m.topic === 'n21/gate01/cmd'), 'không còn lệnh face_ping xuống cổng')
    assert.ok(client.sent.some(m => m.topic === 'n21/cam01/auto' && m.payload.act === 'ping'), 'vẫn hỏi camera')
    assert.equal(s.gateReady(), false)
    await nhan('n21/gate01/status', 'online')
    assert.equal(s.gateReady(), true)
    await nhan('n21/gate01/state', '{"trang_thai":"MO_CONG","cong_mo":true,"den":28}')
    const o = await s.overview()
    assert.equal(o.gate_ready, true)
    assert.deepEqual(o.gate_state, { trang_thai: 'MO_CONG', cong_mo: true })
    await nhan('n21/gate01/status', 'offline')
    assert.equal(s.gateReady(), false)
})

test('Chế độ 1:N cũ (khi bật) vẫn hỏi cổng bằng face_ping như trước', async t => {
    const { s, client } = await dichVu(t, true)
    assert.ok(client.sent.some(m => m.topic === 'n21/gate01/cmd' && m.payload.act === 'face_ping'))
    s.gate = { version: 5, seen: Date.now() }
    assert.equal(s.gateReady(), true)
})
