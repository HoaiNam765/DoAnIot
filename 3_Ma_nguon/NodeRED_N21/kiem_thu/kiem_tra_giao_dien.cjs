// Kiểm tra chỉ đọc trên Dashboard thật; không quét mặt, không mở cổng.
const {chromium}=require('C:/Users/kinhd/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')
const fs=require('fs'),path=require('path'),assert=require('assert/strict')
;(async()=>{
 const secret=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../bi_mat.json'),'utf8'))
 const password=secret.dashboard.mat_khau_thu || secret.mat_khau_thu
 if(!password)throw Error('Không tìm thấy mật khẩu thử cho kiểm tra UI')
 const browser=await chromium.launch({headless:true,channel:'msedge'})
 const context=await browser.newContext({httpCredentials:{username:secret.dashboard.user,password},viewport:{width:1440,height:1000}})
 const page=await context.newPage(),errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 try{
  const response=await context.request.get('http://127.0.0.1:1880/n21/api/exams?all=1')
  assert.equal(response.status(),200)
  const data=await response.json()
  console.log('API:',data.exams.length,'ca thi,',data.students.length,'sinh viên')
  for(const [route,title]of[['giam-sat','Đón sinh viên theo ca thi'],['quan-ly','Đăng ký sinh viên vào ca thi'],['diem-danh','Điểm danh theo ca']]){
   await page.goto('http://127.0.0.1:1880/dashboard/'+route)
   await page.getByRole('heading',{name:title,exact:true}).waitFor({timeout:20000})
   if(route==='giam-sat' && await page.locator('.n21-exam').count()){
    await page.locator('.n21-exam').first().click()
    await page.waitForFunction(()=>document.querySelector('.n21-roster h3')?.textContent.includes('Ca '))
   }
   if(route==='quan-ly'){
    const active=await(await context.request.get('http://127.0.0.1:1880/n21/api/exams?scope=registration')).json()
    const registration=page.locator('section').filter({has:page.getByRole('heading',{name:'Đăng ký sinh viên vào ca thi',exact:true})}).locator('select').first()
    if(active.exams.some(c=>c.lich_hop_le)){await registration.selectOption(String(active.exams.find(c=>c.lich_hop_le).ma_ca))}
    const values=await registration.locator('option').evaluateAll(opts=>opts.map(o=>o.value).filter(Boolean))
    assert.deepEqual(values.sort(),active.exams.map(c=>String(c.ma_ca)).sort())
   }
   await page.screenshot({path:path.join(__dirname,'ui-'+route+'.png'),fullPage:true})
   console.log('UI OK:',route)
  }
  if(data.exams.length){await page.locator('.n21-form-grid select').first().selectOption(String(data.exams[0].ma_ca));await page.locator('.n21-stats').waitFor();await page.screenshot({path:path.join(__dirname,'ui-diem-danh-selected.png'),fullPage:true});console.log('Chọn ca và tải danh sách: OK')}
  await page.setViewportSize({width:390,height:844})
  await page.screenshot({path:path.join(__dirname,'ui-mobile.png'),fullPage:true})
  assert.deepEqual(errors,[])
  console.log('Không có lỗi JavaScript trên 3 trang.')
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1})
