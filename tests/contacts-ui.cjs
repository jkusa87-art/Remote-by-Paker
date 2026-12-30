const { chromium }=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const c=await browser.newContext({locale:'pl-PL',serviceWorkers:'block'});
  await c.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:8765/')?r.continue():r.abort());
  await c.addInitScript(()=>{ window.WebSocket=class{constructor(){this.readyState=0;} close(){this.readyState=3;} send(){}}; });
  const page=await c.newPage(); const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error('UI error:',e.stack||e.message);});
  await page.goto('http://127.0.0.1:8765/index.html');
  if(await page.locator('#introGo').isVisible()) await page.locator('#introGo').click();
  assert.deepEqual(errors,[]);
  await page.locator('#bookAdd').click();
  assert.equal(await page.locator('#bookPassword').count(),0);
  await page.locator('#bookId').fill('123456789');
  await page.locator('#bookOwner').fill('Klient testowy');
  await page.locator('#bookAlias').fill('Dekoder Salon');
  await page.locator('#bookType').selectOption('enigma2');
  await page.locator('#bookNotes').fill('Własne urządzenie');
  await page.locator('#contactForm button[type=submit]').click();
  await page.locator('#book').getByText('Klient testowy').waitFor();
  await page.locator('#book details summary').click(); assert.equal(await page.locator('#book details').getAttribute('open'),null);
  await page.locator('#book details summary').click();
  await page.locator('#bookSearch').fill('Brak dopasowania');assert.equal(await page.locator('#book details').count(),0);
  await page.locator('#bookSearch').fill('Klient');await page.locator('#book details').waitFor();
  await page.locator('[data-book-edit]').click();await page.locator('#bookAlias').fill('Dekoder sypialnia');
  await page.locator('#contactForm button[type=submit]').click();
  await page.locator('#book').getByText('Dekoder sypialnia',{exact:false}).waitFor();
  await page.reload();await page.locator('#book').getByText('Klient testowy').waitFor();
  await page.locator('[data-book-connect]').click();assert.equal(await page.locator('#cId').inputValue(),'123 456 789');
  await page.locator('[data-book-delete]').click();await page.locator('#dlg [data-close=yes]').click();assert.equal(await page.locator('#book details').count(),0);
  // Browser without secure storage preserves previously sealed credentials during edits.
  await page.evaluate(()=>localStorage.setItem('paker-remote-recent', JSON.stringify([{id:'234567890',alias:'Legacy',os:'enigma2',enc:'sealed-test-value',fav:true}])));
  await page.reload();await page.locator('#book').getByText(/Legacy/).waitFor();
  await page.locator('[data-book-edit]').click();assert.equal(await page.locator('#bookPassword').count(),0);
  await page.locator('#bookAlias').fill('Legacy edited');await page.locator('#contactForm button[type=submit]').click();
  await page.locator('#book').getByText(/Legacy edited/).waitFor();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('paker-remote-recent'))[0]);
  assert.equal(saved.enc,'sealed-test-value');assert.equal(saved.alias,'Legacy edited');assert(!('pw' in saved));
  assert.deepEqual(errors,[]);
  console.log('OK: real UI add, edit, groups, search, persistence, fill, delete; browser cannot save password');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
