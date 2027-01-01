/**
 * Template prompt and one-shot grouped-data-flow selection E2E.
 * Run only against this isolated local preview by default:
 *   node scripts/benchmark/template-prompts-ui.mjs http://127.0.0.1:4410
 * All pages use fresh ephemeral browser contexts. All POST requests blocked:
 * no model invocation, no user data, no permanent state on the site.
 */
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const target=new URL(process.argv[2]||'http://127.0.0.1:4410');
assert.ok(['localhost','127.0.0.1'].includes(target.hostname)||process.argv.includes('--allow-public-readonly'),'explicit opt-in required for public-site read-only UI checks');
const world='world-continents-oceans',ocr='receipt-ocr';
const expected={
 [world]:['画一张手绘风格的世界地图，标出七大洲、五大洋与格陵兰，并画出赤道、本初子午线和指北针。','Draw a hand-drawn world map labeling the seven continents, five oceans, and Greenland, with the equator, prime meridian, and a north compass.'],
 cnn:['画一张深度卷积神经网络（CNN）架构图，按从左到右展示 32×32 RGB 输入层、卷积块 1、最大池化 1、卷积块 2、最大池化 2、展平与全连接（Dropout）和 Softmax 10 类输出层，并在下方标出各层特征图输出尺寸变化。','Draw a convolutional neural network (CNN) architecture diagram flowing left to right: 32×32 RGB input, Conv Block 1, MaxPool 1, Conv Block 2, MaxPool 2, Flatten + Fully Connected (Dropout), and Softmax 10-class output, with the output tensor shape progression listed underneath.'],
};
const anchors={
 'rag-knowledge-qa':[['离线知识入库','向量数据库','Top-K'],['Offline Indexing','vector database','Top-K']],
 'cloud-delivery':[['CI/CD','VPC'],['CI/CD','VPC']],
 'azure-regions':[['Azure Front Door','Entra ID'],['Azure Front Door','Entra ID']],
 'library-model':[['主键','外键'],['foreign keys']],
 'climate-art':[['碳足迹','低碳'],['footprint','low-carbon']],
 'installation-journey':[['发现下载','情绪曲线'],['Find & Download','emotion curve']],
 'mcp-optim':[['决策树'],['decision tree']],
 'oci-azure-hybrid':[['ExpressRoute','FastConnect'],['ExpressRoute','FastConnect']],
 'kubernetes-shop':[['Ingress','Redis'],['Ingress','Redis']],
 'lightbulb-laser':[['功率'],['same power']],
 [ocr]:[['S3','SQS','Lambda','Gemini','OpenAI'],['S3','SQS','Lambda','Gemini','OpenAI']],
};
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||(process.platform==='win32'?'msedge':undefined),headless:true});
try{
 for(const en of (process.argv.includes('--english-only')?[true]:process.argv.includes('--chinese-only')?[false]:[false,true])){
  const language=en?'en':'zh-CN',index=en?1:0,ctx=await browser.newContext({locale:en?'en-US':'zh-CN',serviceWorkers:'block',viewport:{width:1480,height:920}});
  await ctx.addInitScript(language=>{localStorage.setItem('autoflow.locale',language);localStorage.setItem('v-excalibur:quick-guide-seen','1');},language);
  const writes=[];
  await ctx.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin!==target.origin&&['http:','https:'].includes(u.protocol))return route.abort();
   if(!['GET','HEAD','OPTIONS'].includes(req.method())){writes.push({url:u.pathname,method:req.method()});return route.abort();}
   return route.continue();
  });
  const page=await ctx.newPage(),input=page.locator('textarea:visible').last(),chip=page.locator('.instruction-selected'),remove=page.getByRole('button',{name:en?'Remove selected instruction':'移除本次指令',exact:true});
  const label=en?'Grouped data flow':'分区数据流架构';
  const otherLabel=en?'Clean layered architecture':'清爽分层架构';
  const go=path=>page.goto(target.origin+path,{waitUntil:'domcontentloaded',timeout:125000});
  const until=async(test,why,timeout=30000)=>{const end=Date.now()+timeout;while(Date.now()<end){const val=await test();if(val)return val;await page.waitForTimeout(75);}throw Error(why+': '+(await page.locator('body').innerText()).slice(0,1200));};
  const value=()=>input.inputValue();
  const home=async()=>{await input.waitFor({timeout:125000});await until(()=>input.isEnabled(),'home composer ready');};
  const noSubmit=async()=>{assert.equal(new URL(page.url()).pathname,'/');assert.equal(new URL(page.url()).searchParams.has('template'),false,'template URL consumed');assert.deepEqual(writes,[],'no automatic model or other server writes');};
  const pick=async id=>{
   const nav=page.getByRole('link',{name:en?'Templates':'模板库',exact:true}).first();
   await nav.click();await page.waitForURL(u=>u.pathname==='/templates');
   const card=page.locator('.template-card').filter({has:page.locator('a[href="/?template='+id+'"]')});
   await card.getByRole('link',{name:en?'Use prompt':'使用提示词',exact:true}).click();
   await page.waitForURL(u=>u.pathname==='/');await home();
   await until(async()=>!new URL(page.url()).searchParams.has('template'),'template applied');
  };
  const visiblePrompts=new Map();
  const assertPrompt=async id=>{try{await until(async()=>await value()===(expected[id]?.[index]??visiblePrompts.get(id)),'exact template prompt '+id,8000);}catch(e){console.error('PROMPT EXPECTED',expected[id]?.[index]??visiblePrompts.get(id),'ACTUAL',await value());throw e;}};
  const checkChip=async text=>{
   await until(async()=>await chip.count()===1&&await chip.innerText()===text,'single selected instruction '+text);
   assert.equal(await remove.count(),1);
  };
  const noChip=async()=>until(async()=>await chip.count()===0,'no selected instruction');
  const reload=async()=>{await page.reload({waitUntil:'domcontentloaded'});await home();};
  const instructions=page.getByRole('button',{name:en?'Saved instructions':'常用指令',exact:true});
  const builtInList=async()=>{
   await instructions.click();
   const dialog=page.getByRole('dialog').last();
   const grouped=dialog.getByRole('button',{name:(en?'Use ':'使用 ')+label,exact:true});
   await grouped.waitFor();assert.equal(await grouped.count(),1,'built-in instruction exists exactly once');
   return {dialog,grouped};
  };

  await go('/templates');
  await page.locator('.template-card').first().waitFor({timeout:125000});
  await page.getByRole('button',{name:en?'Switch to Chinese':'切换到英文',exact:true}).waitFor({timeout:30000});
  const checkedTemplates=process.argv.includes('--interaction-only')?[world,'cnn',ocr]:[...Object.keys(expected),...Object.keys(anchors)];
  for(const id of checkedTemplates){
   const card=page.locator('.template-card').filter({has:page.locator('a[href="/?template='+id+'"]')});
   assert.equal(await card.count(),1,'template listed '+id);
   const actual=await card.locator('.template-card-prompt').innerText();visiblePrompts.set(id,actual);
   if(expected[id])assert.equal(actual,expected[id][index],language+' card prompt '+id);
   else for(const word of anchors[id][index])assert.ok(actual.includes(word),language+' card anchor '+id+': '+word);
   // Card, preview modal, and the "Use prompt" route share the same prompt.
   await card.locator('.template-card-prompt').click();
   const dlg=page.getByRole('dialog').last();await dlg.waitFor();
   const detail=dlg.locator('.template-detail-prompt');
   if(!await detail.evaluate(el=>el.open))await detail.locator('summary').click();
   assert.equal(await detail.locator('p').innerText(),actual,language+' preview prompt '+id);
   await page.keyboard.press('Escape');await dlg.waitFor({state:'hidden'});
  }
  console.log('PASS',language,checkedTemplates.length,'template card/preview prompt pairs');

  // Seed the previous home draft via normal UI and confirm it persisted.
  await go('/');await home();const prior='Unrelated unsent previous draft '+language;
  await input.fill(prior);await page.waitForTimeout(300);await reload();
  await until(async()=>await value()===prior,'previous home draft loaded');
  await pick(ocr);await assertPrompt(ocr);
  await checkChip(label);await noSubmit();
  await page.getByRole('button',{name:en?'Switch to Chinese':'切换到英文',exact:true}).click();
  await until(async()=>await chip.count()===1&&await chip.innerText()===(en?'分区数据流架构':'Grouped data flow'),'localized automatic preset');
  await page.getByRole('button',{name:en?'切换到英文':'Switch to Chinese',exact:true}).click();await checkChip(label);
  const originalPrompt=await value();assert.ok(originalPrompt.trim()&&originalPrompt!==prior,'OCR replaces previous draft without submission');
  await reload();await until(async()=>await value()===originalPrompt,'OCR prompt survives refresh');await checkChip(label);
  // Manual cancellation, even after refreshing, must not be overridden by template URL effects.
  await remove.click();await noChip();await reload();await noChip();assert.equal(await value(),originalPrompt);
  await noSubmit();

  // Explicit template selection again deliberately reactivates its preset, exactly once.
  await pick(ocr);await checkChip(label);await pick(ocr);await checkChip(label);
  const {dialog}=await builtInList();
  await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
  await chip.locator('.instruction-selected-name').click();
  const editor=page.getByRole('dialog').last(),field=editor.getByLabel(en?'Instruction':'指令内容',{exact:true});
  await field.waitFor();
  const unmodified=await field.inputValue();
  assert.ok(en?unmodified.includes('around its main data flow'):unmodified.includes('围绕本次需求的主数据流布局'),'same built-in instruction content, not injected into prompt');
  await field.fill(unmodified+'\nQA editable one-shot note.');
  await editor.getByRole('button',{name:en?'Use once':'用于本次',exact:true}).click();
  await checkChip(label);await chip.locator('.instruction-selected-name').click();
  await field.waitFor();assert.equal(await field.inputValue(),unmodified+'\nQA editable one-shot note.');
  await page.keyboard.press('Escape');await editor.waitFor({state:'hidden'});
  await noSubmit();

  // Remove manual edit and switch from a newly applied OCR preset to unrelated map.
  await remove.click();await pick(ocr);await checkChip(label);await pick(world);await assertPrompt(world);await noChip();
  await reload();await assertPrompt(world);await noChip();await noSubmit();

  // A normal built-in instruction manually selected for another template must not be removed.
  const other=await builtInList();
  await other.dialog.getByRole('button',{name:(en?'Use ':'使用 ')+otherLabel,exact:true}).click();
  await checkChip(otherLabel);
  await pick(ocr);await checkChip(label);await pick(world);await assertPrompt(world);await checkChip(otherLabel);
  await pick(world);await assertPrompt(world);await checkChip(otherLabel);
  await remove.click();await noChip();
  await pick('cnn');await assertPrompt('cnn');await noChip();await noSubmit();
  console.log('PASS',language,'existing home draft, OCR one-shot preset, no duplicates, edit, cancel and refresh, other-template switching, no mutations/model calls');

  // Check that editing a copy is not the same as choosing a prompt and stays a local draft.
  // Do not generate, edit, export, or submit a model request during this suite.
  assert.deepEqual(writes,[]);
  await ctx.close();
 }
}finally{await browser.close();}
