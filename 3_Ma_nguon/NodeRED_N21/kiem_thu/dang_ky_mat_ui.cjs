// Chỉ bật/tắt xem trước thật; không chụp mẫu và không gửi lệnh mở cổng.
const {chromium}=require('C:/Users/kinhd/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')
const fs=require('fs'),path=require('path'),assert=require('assert/strict')
;(async()=>{
 const s=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../bi_mat.json')))
 const browser=await chromium.launch({headless:true,channel:'msedge'})
 const context=await browser.newContext({httpCredentials:{username:s.dashboard.user,password:s.dashboard.mat_khau_thu||s.mat_khau_thu},viewport:{width:1440,height:1000}})
 const base='http://127.0.0.1:1880',page=await context.newPage(),errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 try {
  for(let i=0;i<30;i++){
   try {const r=await context.request.get(base+'/n21/api/enroll-state');if(r.ok()&&(await r.json()).supported)break}catch{}
   await new Promise(r=>setTimeout(r,1000))
  }
  await page.goto(base+'/dashboard/quan-ly')
  const section=page.locator('#dang-ky-khuon-mat')
  await section.getByRole('heading',{name:'Đăng ký khuôn mặt',exact:true}).waitFor()
  const data=await(await context.request.get(base+'/n21/api/students')).json()
  assert.ok(data.students.length)
  await section.getByLabel('Sinh viên đăng ký khuôn mặt',{exact:true}).selectOption(data.students[0].mssv)
  await section.getByRole('button',{name:'Bật camera đăng ký',exact:true}).click()
  await section.getByRole('button',{name:'Tắt camera',exact:true}).waitFor()
  await page.waitForFunction(()=>{const i=document.querySelector('#dang-ky-khuon-mat .n21-preview img');return i?.complete&&i.naturalWidth>0},null,{timeout:20000})
  await section.screenshot({path:path.join(__dirname,'ui-dang-ky-mat.png')})
  await section.getByRole('button',{name:'Tắt camera',exact:true}).click()
  await page.waitForFunction(()=>!document.querySelector('#dang-ky-khuon-mat .n21-preview img'))
  assert.equal((await context.request.get(base+'/n21/api/enroll-preview')).status(),400)
  console.log('Camera đăng ký: bật, nhận hình trực tiếp, tắt OK')
  await page.goto(base+'/dashboard/sinh-vien')
  await page.getByRole('heading',{name:'Thông tin sinh viên',exact:true}).waitFor()
  await page.waitForFunction(n=>document.querySelectorAll('.n21-student-card').length===n,data.students.length)
  for(const student of data.students.filter(s=>s.photo)) {
   const r=await context.request.get(base+student.photo)
   assert.equal(r.status(),200);assert.match(r.headers()['content-type'],/image\/jpeg/);assert.ok((await r.body()).length>100)
  }
  const target=data.students.find(s=>s.photo)||data.students[0]
  await page.getByLabel('Tìm thông tin sinh viên').fill(target.mssv)
  assert.equal(await page.locator('.n21-student-card').count(),1)
  await page.getByLabel('Tìm thông tin sinh viên').fill('')
  await page.getByLabel('Lọc đăng ký khuôn mặt').selectOption('no')
  assert.equal(await page.locator('.n21-student-card').count(),data.students.filter(s=>!s.da_dang_ky_mat).length)
  await page.getByLabel('Lọc đăng ký khuôn mặt').selectOption('all')
  await page.screenshot({path:path.join(__dirname,'ui-thong-tin-sinh-vien.png'),fullPage:true})
  await page.setViewportSize({width:390,height:844})
  await page.screenshot({path:path.join(__dirname,'ui-thong-tin-sinh-vien-mobile.png'),fullPage:true})
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
  assert.deepEqual(errors,[])
  console.log('Hồ sơ: ảnh thật, tìm MSSV, lọc khuôn mặt, mobile OK; không có lỗi JavaScript')
 }finally{await page.goto('about:blank');await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
