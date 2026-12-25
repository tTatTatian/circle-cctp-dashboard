// CI-only browser smoke test. No wallet is injected, and external requests are blocked.
import {spawn} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const url='http://127.0.0.1:4173';
const server=spawn('python3',['-m','http.server','4173','--bind','127.0.0.1','--directory','dist'],{stdio:'ignore'});
let browser;
try{
 for(let i=0;i<40;i++){try{if((await fetch(url)).ok)break;}catch{}await new Promise(r=>setTimeout(r,250));}
 browser=await chromium.launch({channel:'chrome',args:['--no-sandbox']});
 await mkdir('ui-screenshots',{recursive:true});
 const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,colorScheme:'dark',isMobile:true,hasTouch:true});
 const page=await context.newPage();
 const errors=[];page.on('pageerror',error=>errors.push(String(error)));
 await page.route('**/*',route=>route.request().url().startsWith(url+'/')?route.continue():route.abort());
 await page.goto(url);
 await page.getByRole('heading',{name:'Bridge',exact:true}).waitFor();
 assert.equal(await page.title(),'Jojox Bridge');
 assert.equal(await page.getByLabel('Jojox Bridge home').count(),1);
 assert.equal(await page.getByLabel('From',{exact:true}).inputValue(),'6');
 assert.equal(await page.getByLabel('To',{exact:true}).inputValue(),'0');
 await page.screenshot({path:'ui-screenshots/mobile-usdc-dark.png'});
 await page.locator('.transfer-options summary').first().click();
 await page.locator('.choice-group').first().scrollIntoViewIfNeeded();
 await page.screenshot({path:'ui-screenshots/mobile-usdc-options.png'});
 await page.locator('.transfer-options summary').first().click();
 await page.evaluate(()=>scrollTo(0,0));
 await page.getByRole('button',{name:'Reverse source and destination'}).click();
 assert.equal(await page.getByLabel('From',{exact:true}).inputValue(),'0');
 assert.equal(await page.getByLabel('To',{exact:true}).inputValue(),'6');
 await page.getByLabel('Token',{exact:true}).first().selectOption('EURC');
 await page.getByRole('heading',{name:'EURC transfer options'}).waitFor();
 await page.locator('.execution-panel .transfer-options summary').click();
 const fast=page.getByRole('radio',{name:/Fast Earlier attestation/}).first();
 await fast.check();assert.equal(await fast.isChecked(),true);
 const manual=page.getByRole('radio',{name:/Manual Lower upfront fee/}).first();
 await manual.check();assert.equal(await manual.isChecked(),true);
 await page.locator('.execution-panel .transfer-options summary').click();
 assert.equal(await page.getByText('Recover missing USDC transfer',{exact:true}).count(),0);
 assert.equal(await page.getByRole('link',{name:'Recover missing EURC transfer'}).isVisible(),true);
 await page.getByRole('button',{name:'Switch to light theme'}).click();
 assert.equal(await page.locator('.app-shell').getAttribute('data-theme'),'light');
 await page.evaluate(()=>scrollTo(0,0));
 await page.screenshot({path:'ui-screenshots/mobile-eurc-light.png'});
 for(const width of [390,320]){
  await page.setViewportSize({width,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Unexpected horizontal overflow at '+width+'px');
 }
 await page.setViewportSize({width:1280,height:900});
 await page.getByLabel('Token',{exact:true}).first().selectOption('USDC');
 await page.evaluate(()=>scrollTo(0,0));
 await page.screenshot({path:'ui-screenshots/desktop-usdc-light.png'});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Unexpected desktop overflow');
 await page.getByRole('link',{name:'Activity',exact:true}).click();
 await page.getByRole('heading',{name:'Transfer history',exact:true}).waitFor();
 assert.equal(await page.locator('#bridge').isVisible(),false);
 await page.getByRole('link',{name:'Tools',exact:true}).click();
 await page.getByRole('heading',{name:'Advanced tools & testnet'}).waitFor();
 assert.equal(await page.locator('#activity').isVisible(),false);
 await page.getByRole('link',{name:'Bridge',exact:true}).click();
 await page.getByRole('heading',{name:'Bridge',exact:true}).waitFor();
 assert.equal(await page.locator('#advanced').isVisible(),false);
 assert.deepEqual(errors,[]);
 console.log('Browser smoke passed: mobile 320/390px, desktop 1280px, reversal, asset selection, speed/delivery, theme and no page errors.');
}finally{await browser?.close();server.kill();}
