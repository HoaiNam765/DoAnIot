'use strict'
const path = require('path')
const {DiemDanhCamera} = require('../lib/diem_danh_camera')
module.exports = function(RED) {
    function Service(config) {
        RED.nodes.createNode(this,config)
        const node=this
        // Bắt buộc thẻ + khuôn mặt: nhận diện 1:N theo ca không được tự mở cổng
        const service=new DiemDanhCamera({root:path.resolve(__dirname,'..'),moCongBangMat:false,
            onMode:active=>node.context().global.set('n21_face_active',active),onError:e=>node.error(e)})
        node.context().global.set('n21_face_active',false)
        node.on('input',(msg,send,done)=>{
            service.enqueue(()=>service.handle(msg.req.method,msg.req.params.action,msg.req.query,msg.payload||{}))
                .then(payload=>{
                    if(payload&&payload._tep) {   // tệp tải về (tệp Excel mẫu)
                        msg.payload=payload._tep.du_lieu;msg.statusCode=200
                        msg.headers={'Cache-Control':'no-store','Content-Type':payload._tep.kieu,'Content-Disposition':`attachment; filename="${payload._tep.ten}"`}
                        send(msg);done();return
                    }
                    msg.payload=payload;msg.statusCode=200;msg.headers={'Cache-Control':'no-store','Content-Type':Buffer.isBuffer(payload)?'image/jpeg':'application/json'};send(msg);done()
                })
                .catch(e=>{msg.statusCode=400;msg.payload={error:e.message};msg.headers={'Cache-Control':'no-store','Content-Type':'application/json'};send(msg);done()})
        })
        node.on('close',(_removed,done)=>service.close().then(()=>done(),done))
        node.status({fill:'green',shape:'dot',text:'Nhận diện theo ca'})
    }
    RED.nodes.registerType('n21-face-service',Service)
}
