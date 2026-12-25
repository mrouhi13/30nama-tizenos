/* Offline regression test. npm install --no-save playwright, then node tests/tv-ui.cjs.
   Set CHROME_PATH, ARTIFACT_DIR, BASELINE=1, or COMPAT85=1 as needed.
   COMPAT85 discards CSS properties absent from Chromium 85; it is NOT a Tizen emulator. */
const fs = require('fs'), path = require('path'), cp = require('child_process');
const {chromium} = require('playwright');
const root = path.resolve(__dirname, '..');
const out = process.env.ARTIFACT_DIR || path.join(root, 'test-results');
fs.mkdirSync(out, {recursive:true});
const baseline = !!process.env.BASELINE, compat = !!process.env.COMPAT85;
const unsupported = /(^|[;{])\s*(?:inset(?:-(?:inline|block)(?:-(?:start|end))?)?|(?:margin|padding)-(?:inline|block)(?!-))\s*:[^;}]+;?/g;
const results = [], errors=[];
function assert(ok, message, detail) { results.push({pass:!!ok,message,detail}); if (!ok) console.error('FAIL',message,detail || ''); }
function source(file) { return baseline ? cp.execFileSync('git',['show',(process.env.BASELINE_REF || '78f14ebe18fb933591a5f92a59e35c9ba1cd1a98')+':'+file],{cwd:root}).toString() : fs.readFileSync(path.join(root,file),'utf8'); }
const artwork = (poster,i=0) => `<svg xmlns="http://www.w3.org/2000/svg" width="${poster?360:1920}" height="${poster?540:1080}"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${poster?['#81263b','#205566','#4e3c7b','#89612e'][i%4]:'#e8edf1'}"/><stop offset="1" stop-color="${poster?'#101622':'#6689aa'}"/></linearGradient></defs><path fill="url(#g)" d="M0 0h1920v1080H0z"/><path fill="#fff" opacity=".2" d="M0 440L240 100l200 270L800 80l1120 600v400H0z"/><text x="24" y="${poster?450:900}" fill="white" font-family="sans-serif" font-size="${poster?34:80}">${poster?'TV FIXTURE '+(i+1):'OFFLINE LAYOUT TEST'}</text></svg>`;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--no-first-run']});
 try {
 for(const lang of ['en','fa']) {
 const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.pathname.startsWith('/art')) return route.fulfill({contentType:'image/svg+xml',body:artwork(u.pathname.includes('poster'),Number(u.searchParams.get('i')))});
   if(u.hostname!=='tv.test') return route.fulfill({status:404,body:''});
   let rel='tizen-app'+(u.pathname==='/'?'/index.html':u.pathname);
   if(rel.includes('..')) return route.abort();
   if(u.pathname.includes('$WEBAPIS') || u.pathname.endsWith('tmdb-token.js'))return route.fulfill({contentType:'application/javascript',body:''});
   try {
    let body=source(rel);
    if(rel.endsWith('.css') && compat) { for(let i=0;i<4;i++)body=body.replace(unsupported,'$1'); }
    if(rel.endsWith('/api.js')) body+= `\n(function(){
      var titles=['A deliberately long sample movie title','Another sample television series title','An example with a lengthy subtitle'];
      var posts=Array.from({length:35},function(_,i){return {id:i+1,title:{english:titles[i%titles.length]+' — Long title '+(i+1),local:'عنوان فارسی بسیار طولانی برای آزمون '+(i+1)},plot:{english:'Offline fixture for layout and remote control testing.',local:'آزمون چیدمان و کنترل تلویزیون'},info:{year:2022},options:{},image:{poster:{jpg:{medium:'/art/poster?i='+i}},cover:{jpg:'/art/backdrop'}}};});
      window.testPosts=posts;N.api.init=function(){return Promise.resolve();};
      N.api.get=function(action,p){
       if(action==='home_stream')return Promise.resolve({hero_header:{posts:posts.slice(0,3)},suggested:{posts:posts},movies:{posts:posts},new_releases:{posts:posts}});
       if(action==='search')return Promise.resolve({posts:p.query==='none'?[]:posts.slice(0,17)});
       if(action==='archive')return new Promise(function(resolve){setTimeout(function(){resolve({posts:posts.slice((p.page-1)*14,p.page*14),pages:3,total:35});},100);});
       if(action==='user_list' && p.action==='list')return Promise.resolve({posts:posts.slice(0,17),pages:1,total:17});
       if(action==='single')return Promise.resolve(Object.assign({},posts[0],{options:{free_stream:true,is_series:true}}));
       if(action==='stream')return N.api.call(action,p).then(function(j){return j.result;});
       if(action==='menu')return Promise.resolve({categories:[{name:'Movies',slug:'movies'}],genres:[{id:1,name:'Drama',slug:'drama',count:35}]});
       return Promise.resolve({});
      };N.api.call=function(action){return Promise.resolve({success:true,result:action==='stream'?{hls:Array.from({length:10},function(_,i){return {info:{file_id:i+1,season:i<5?1:2,episode:i%5+1},file:{m3u8:'https://offline.invalid/test.m3u8'}};})}:{}});};
     })();`;
    if(/\.(png|woff2)$/.test(rel)) return route.fulfill({contentType:rel.endsWith('.png')?'image/png':'font/woff2',body:fs.readFileSync(path.join(root,rel))});
    return route.fulfill({contentType:rel.endsWith('.css')?'text/css':rel.endsWith('.js')?'application/javascript':'text/html',body});
   } catch(e) {return route.fulfill({status:404,body:''});}
 });
 await page.addInitScript(({lang})=>{localStorage.setItem('n30.guest','true');localStorage.setItem('n30.lang',JSON.stringify(lang));localStorage.setItem('n30.calm','true');},{lang});
 await page.goto('http://tv.test/'); await page.waitForSelector('.home .card'); await page.waitForTimeout(1600);
 const check=async (name,fn)=>{const r=await page.evaluate(fn);assert(r.ok,lang+': '+name,r);};
 await check('unofficial sidebar mark renders with visible dimensions',()=>{const e=document.querySelector('.rail-brand .mark'),r=e.getBoundingClientRect();return {ok:e.tagName.toLowerCase()==='svg'&&r.width>0&&r.height>0};});
 await check('Tab is prevented without changing focus or scrolling the TV canvas',()=>{const before=N.nav.cur,e=new KeyboardEvent('keydown',{keyCode:9,bubbles:true,cancelable:true});document.dispatchEvent(e);return {ok:e.defaultPrevented&&N.nav.cur===before&&window.scrollX===0&&window.scrollY===0};});
 await page.screenshot({path:path.join(out,lang+'-home.png')});
 if(!baseline) {
   await page.keyboard.press('ArrowDown');
   for(let i=0;i<38;i++)await page.keyboard.press(lang==='fa'?'ArrowLeft':'ArrowRight');
   await page.waitForTimeout(300);
   await check('home track reveals its last poster inside safe area',()=>{const r=N.nav.cur.getBoundingClientRect();return {ok:N.nav.cur._post.id===35&&r.left>=96&&r.right<=1824,left:r.left,right:r.right};});
   await page.screenshot({path:path.join(out,lang+'-home-browse.png')});
   for(let i=0;i<3;i++)await page.keyboard.press('ArrowDown');
   await check('home guest action remains reachable after the last row',()=>({ok:!!N.nav.cur.closest('.guest-note')&&document.querySelector('.rows').style.transform.indexOf('NaN')<0}));
   await page.keyboard.press('ArrowUp');
   await check('guest action returns to the last content row',()=>({ok:!!N.nav.cur.closest('.hrow')}));
 }

 await page.evaluate(()=>N.go('search',{}, {reset:true})); await page.waitForSelector('.rgrid .card');await page.waitForTimeout(350);
 await page.screenshot({path:path.join(out,lang+'-search.png')});
 await check('grid, captions, keyboard, rail and shading geometry',()=>{
   const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};
   const grid=rect('.rgrid'),panel=rect('.search .panel'),title=rect('.gt'),card=rect('.rgrid .card'),dim=rect('.stage-dim'),rail=rect('.ri .ico');
   const keys=[...document.querySelectorAll('.kb .grid .key')]; const cols=N.lang==='fa'?8:7;
   const sameRow=keys.slice(0,cols).every(k=>k.offsetTop===keys[0].offsetTop)&&keys[cols].offsetTop>keys[0].offsetTop;
   const separate=N.isRtl()?grid.right<=panel.x-20:grid.x>=panel.right+20;
   return {ok:separate && title.width<=card.width && title.width>0 && dim.width===1920 && dim.height===1080 && sameRow && (N.isRtl()?rail.x>1800:rail.right<120),grid,panel,title,dim,sameRow,rail};
 });
 if(baseline) {await page.close();continue;}
 await check('search renders five columns matching vertical navigation',()=>{const a=[...document.querySelectorAll('.rgrid .gcell')];return {ok:a[4].offsetTop===a[0].offsetTop&&a[5].offsetTop>a[0].offsetTop};});
 // Traverse keyboard edge into results using actual key events.
 await page.evaluate(()=>N.nav.focus(document.querySelector('.kb .grid').children[N.lang==='fa'?7:6],true));
 await page.keyboard.press(lang==='fa'?'ArrowLeft':'ArrowRight');
 await check('keyboard edge enters first result',()=>({ok:N.nav.cur===document.querySelector('.rgrid .card')}));
 await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');await page.waitForTimeout(350);
 await check('last result row is fully visible with caption',()=>{const c=N.nav.cur, r=c.getBoundingClientRect(),t=c._cell.querySelector('.gt').getBoundingClientRect(),v=document.querySelector('.rgrid-viewport').getBoundingClientRect();return {ok:c===document.querySelectorAll('.rgrid .card')[10]&&r.top>=v.top+6&&t.bottom<=v.bottom-6,top:r.top,bottom:t.bottom};});
 await page.screenshot({path:path.join(out,lang+'-search-scrolled.png')});
 await page.keyboard.press(lang==='fa'?'ArrowRight':'ArrowLeft');
 await check('result start edge returns to remembered keyboard key',()=>({ok:N.nav.cur.closest('.kb')!==null}));
 await page.evaluate(()=>N.nav.focus(document.querySelector('.kb .grid').firstChild,true));
 await page.keyboard.press(lang==='fa'?'ArrowRight':'ArrowLeft');
 await check('keyboard start edge opens rail',()=>({ok:N.rail.open&&N.rail.isRail(N.nav.cur)}));
 await page.screenshot({path:path.join(out,lang+'-rail.png')});
 await page.evaluate(()=>document.dispatchEvent(new KeyboardEvent('keydown',{keyCode:10009,bubbles:true})));
 await check('Samsung Back restores content focus',()=>({ok:!N.rail.open&&!!N.nav.cur.closest('.kb')}));
 // Search repaint must preserve live focus.
 await page.evaluate(()=>N.nav.focus(document.querySelector('.rgrid .card')));
 await page.keyboard.type('test');await page.waitForTimeout(850);
 await check('search replacement keeps a live result focused',()=>({ok:document.body.contains(N.nav.cur)&&N.nav.cur.closest('.rgrid')!==null&&document.querySelectorAll('.rgrid .card').length===17}));
 await page.evaluate(()=>N.confirm({title:'Test',ok:'OK',onOk:function(){}}));
 await page.keyboard.press('ArrowRight');
 await check('modal traps navigation',()=>({ok:!!N.nav.cur.closest('.modal')}));
 await page.keyboard.press('Escape');
 await check('closing modal is excluded from focus candidates',()=>({ok:!N.nav.candidates().some(e=>e.closest('.modal'))}));
 await page.evaluate(()=>N.go('archive',{slug:'movies',name:'Movies'},{reset:true}));await page.waitForSelector('.ggrid .card');await page.waitForTimeout(350);
 await check('archive uses seven columns',()=>{const a=[...document.querySelectorAll('.ggrid .gcell')];return {ok:a[6].offsetTop===a[0].offsetTop&&a[7].offsetTop>a[0].offsetTop};});
 for(let i=0;i<18;i++)await page.keyboard.press('ArrowDown');await page.waitForTimeout(250);
 for(let i=0;i<8;i++)await page.keyboard.press('ArrowDown');await page.waitForTimeout(300);
 await check('rapid navigation loads every archive page once',()=>({ok:document.querySelectorAll('.ggrid .card').length===35,count:document.querySelectorAll('.ggrid .card').length}));
 await check('focused archive caption remains inside safe area',()=>{const r=N.nav.cur._cell.querySelector('.gt').getBoundingClientRect();return {ok:r.top>=54&&r.bottom<=1026,bottom:r.bottom};});
 await page.screenshot({path:path.join(out,lang+'-archive.png')});
 await page.evaluate(()=>{window.savedId=N.nav.cur._post.id;N.go('settings',{});});await page.waitForSelector('.slist');await page.waitForTimeout(250);await page.keyboard.press('Escape');await page.waitForSelector('.ggrid .card');await page.waitForTimeout(900);
 await check('Back restores deep archive focus and scroll',()=>{const r=N.nav.cur.getBoundingClientRect();return {ok:N.nav.cur._post.id===savedId&&r.top>=54&&r.bottom<1026,id:N.nav.cur._post.id};});
 // Hidden ancestors keep layout size; they must never be navigation candidates.
 await page.evaluate(()=>{const p=document.createElement('div');p.style.visibility='hidden';p.innerHTML='<button class="f" style="width:50px;height:50px">Hidden</button>';document.body.appendChild(p);window.hiddenFixture=p;});
 await check('visibility-hidden ancestors are skipped',()=>({ok:!N.nav.candidates().includes(hiddenFixture.firstChild)}));
 await page.evaluate(()=>N.go('details',{id:1}));await page.waitForSelector('.d-btns .btn');await page.waitForTimeout(300);
 await check('closed episode sheet cannot receive focus',()=>({ok:!N.nav.candidates().some(e=>e.closest('.sheet-eps'))}));
 await page.keyboard.press(lang==='fa'?'ArrowLeft':'ArrowRight');await page.keyboard.press('Enter');
 await check('episode action opens a scoped sheet',()=>({ok:!!N.nav.cur.closest('.sheet-eps')&&N.nav.scopes.length===1}));
 await page.keyboard.press('ArrowUp');await page.keyboard.press(lang==='fa'?'ArrowLeft':'ArrowRight');await page.keyboard.press('ArrowDown');await page.waitForTimeout(250);
 await check('season switching focuses a live episode',()=>({ok:!!N.nav.cur.closest('.sheet-eps')&&document.body.contains(N.nav.cur)&&N.nav.cur._idx===5}));
 await page.screenshot({path:path.join(out,lang+'-episodes.png')});
 await page.keyboard.press('Escape');
 await check('Back closes episode scope and restores the action',()=>({ok:!N.nav.scopes.length&&!!N.nav.cur.closest('.d-btns')}));
 // Preserve player.js; smoke-test AVPlay control wiring with a mock, not real streaming.
 await page.evaluate(()=>{
  window.avCalls=[];let listener;
  window.webapis={avplay:{open:u=>avCalls.push('open'),setDisplayRect:()=>{},setDisplayMethod:()=>{},setStreamingProperty:()=>{},setListener:l=>{listener=l;},prepareAsync:ok=>ok(),getDuration:()=>120000,getCurrentTime:()=>10000,getState:()=> 'PLAYING',play:()=>avCalls.push('play'),pause:()=>avCalls.push('pause'),stop:()=>avCalls.push('stop'),close:()=>avCalls.push('close'),seekTo:(v,ok)=>{if(ok)ok();},getTotalTrackInfo:()=>[],setSilentSubtitle:()=>{}}};
  N.player.start(testPosts[0],[{info:{file_id:'fixture'},file:{m3u8:'https://offline.invalid/test.m3u8'}}],0);
 });
 await page.keyboard.press('Enter');await page.keyboard.press('Enter');await page.keyboard.press('Escape');await page.keyboard.press('Escape');
 await check('AVPlay start, pause, resume, close and UI restoration',()=>({ok:!N.player.open&&!document.body.classList.contains('playing')&&avCalls.includes('open')&&avCalls.includes('pause')&&avCalls.includes('close')&&document.body.contains(N.nav.cur),calls:avCalls}));
 // Exercise the library controls merged from upstream using only mocked account APIs.
 await page.evaluate(()=>{N.isLoggedIn=function(){return true;};N.lib.clear();N.go('details',{id:1},{reset:true});});
 await page.waitForSelector('.lib-watchlist');await page.waitForTimeout(350);
 await page.evaluate(()=>N.nav.focus(document.querySelector('.lib-watchlist')));await page.waitForTimeout(250);
 await check('library action labels stay centered in English and Persian',()=>{const e=document.querySelector('.lib-watchlist'),b=e.getBoundingClientRect(),l=document.querySelector('.lib-watchlist .io-label').getBoundingClientRect();return {ok:Math.abs((b.left+b.width/2)-(l.left+l.width/2))<2&&getComputedStyle(e).width==='72px'&&l.width>0,button:b.toJSON(),label:l.toJSON()};});
 await page.keyboard.press('Enter');await page.waitForTimeout(100);
 await check('library action toggles through the existing API and keeps focus',()=>({ok:N.lib.has('watchlist',1)&&N.nav.cur.classList.contains('lib-watchlist')&&N.nav.cur.classList.contains('on')&&!N.nav.cur.classList.contains('busy')}));
 await page.evaluate(()=>N.go('mylist',{}, {reset:true}));await page.waitForSelector('.ggrid .card');await page.waitForTimeout(350);
 await page.keyboard.press('ArrowDown');
 await check('My List retains seven-column navigation after the merge',()=>{const a=[...document.querySelectorAll('.ggrid .card')];return {ok:a.length===17&&N.nav.cur===a[7]&&a[6]._cell.offsetTop===a[0]._cell.offsetTop&&a[7]._cell.offsetTop>a[0]._cell.offsetTop,count:a.length,index:a.indexOf(N.nav.cur)};});
 // 30nama's own answers: every shape My List can come in, the subscription's end as an object, progress under `data`.
 const shapes=await page.evaluate(async()=>{
  const get=N.api.get,out={},p=id=>({id,title:{english:'T'+id}}),ids={watchlist:{post:[7,8]},favorite:{post:[]}};
  const run=async(name,list,mine)=>{N.api.drop('user_list');N.api.drop('single');N.api.get=(a,q)=>a==='user_list'?(list instanceof Error?Promise.reject(list):Promise.resolve(list)):a==='user_mylist'?(mine instanceof Error?Promise.reject(mine):Promise.resolve(mine)):a==='single'?Promise.resolve(p(q.post_id)):get(a,q);
   out[name]=await N.lib.list('watchlist',1).then(r=>r.posts.map(x=>String(x.id)).join(),e=>'error '+e.message);};
  await run('array',{posts:[p(1),null,p(2)]},ids);await run('keyed',{posts:{0:p(1),2:p(3)}},ids);await run('null',null,ids);
  await run('failed',new Error('boom'),ids);await run('empty',null,{watchlist:{post:[]}});await run('down',new Error('boom'),new Error('offline'));
  N.api.drop('user_list');N.api.get=get;return out;});
 assert(JSON.stringify(shapes)===JSON.stringify({array:'1,2',keyed:'1,3',null:'7,8',failed:'7,8',empty:'',down:'error boom'}),lang+': My List copes with every answer',shapes);
 await page.evaluate(()=>{N.session={token:'t',user:{user_name:'u',user_type:'golden',user_expire:{days:30,g:'2030-01-15 12:00:00',j:'۱۴۰۸-۱۰-۲۵ ۱۲:۰۰:۰۰'}}};N.go('settings',{section:'account'},{reset:true});});await page.waitForTimeout(500);
 await check('subscription end reads as a date',()=>{const t=document.querySelector('.spane').innerText;return {ok:!t.includes('[object')&&t.includes(N.lang==='fa'?'۱۴۰۸-۱۰-۲۵':'2030-01-15'),t};});
 await page.evaluate(()=>{const get=N.api.get;N.api.get=(a,q)=>a==='continue_watching'?Promise.resolve({posts:[Object.assign({},testPosts[4],{data:{id:5,time:450,progress:'25.5',season:2,episode:3}})]}):get(a,q);N.api.drop('continue_watching');N.go('home',{},{reset:true});});await page.waitForTimeout(1500);
 await check('Continue Watching shows the episode and progress',()=>{const i=document.querySelector('.home .prog i');return {ok:!!i&&i.style.transform==='scaleX(0.255)'&&document.querySelector('.home').innerText.includes('S2'),t:i&&i.style.transform};});
 // Continue Watching: titles played here stay until finished or removed; finished episodes move on to the next.
 const cw=await page.evaluate(async()=>{
  const S=N.store,out={},now=Date.now(),p=id=>({id,title:{english:'T'+id}}),rec=(f,t,o)=>Object.assign({file_id:f,time:t,duration:1000,at:now-90*864e5},o);
  const show=(posts,raw)=>{const m=N.wp.cw(posts,raw);return m.raw.map((r,i)=>{const c=r.continue_watching||r.data;return m.posts[i].id+':'+(c.season||0)+'/'+(c.episode||0)+'@'+c.time;}).join(' ');};
  const set=(loc)=>{S.del('wpServer');S.set('wpLocal',loc);const q={};Object.keys(loc).forEach(k=>q[k]=p(+k));S.set('wpPosts',q);};
  const nx={file_id:'b',time:0,duration:0,season:1,episode:2};
  set({7:rec('a',400,{season:1,episode:1,next:nx})});out.dropped=show([],[]);
  set({7:rec('a',960,{season:1,episode:1,next:nx})});out.nextUp=show([],[]);
  set({7:rec('a',960)});out.finishedMovie=show([p(7)],[{data:{id:7,time:950}}]);
  set({7:rec('a',400,{season:1,episode:2})});
  out.serverBehind=show([p(7)],[{data:{id:7,time:900,season:1,episode:1}}]);out.serverAhead=show([p(7)],[{data:{id:7,time:10,season:1,episode:3}}]);out.serverFurther=show([p(7)],[{data:{id:7,time:500,season:1,episode:2}}]);
  const items=[1,2].map(e=>({info:{file_id:'f'+e,season:1,episode:e}})),k=N.progress.pick(99,{file_id:'f1',time:960,duration:1000},items);out.resume=k.idx+'@'+k.time;
  const get=N.api.get;N.api.get=a=>Promise.reject(new Error('DISMISS_FAILED'));await N.wp.dismiss(7).catch(()=>{});out.dismissed=show([],[]);
  N.api.get=a=>Promise.reject(new Error('offline'));set({7:rec('a',400)});out.offline=await N.wp.dismiss(7).then(()=>'removed',()=>'kept')+' '+show([],[]);
  N.api.get=get;N.wp.clear();return out;});
 const cwWant={dropped:'7:1/1@400',nextUp:'7:1/2@0',finishedMovie:'',serverBehind:'7:1/2@400',serverAhead:'7:1/3@10',serverFurther:'7:1/2@500',resume:'1@0',dismissed:'',offline:'kept 7:0/0@400'};
 assert(JSON.stringify(cw)===JSON.stringify(cwWant),lang+': Continue Watching keeps what was played here',cw);
 // 4K: WEB-DL before Remux, Dolby Vision without HDR10 last, 1080p after every 4K file, DTS never.
 const order=await page.evaluate(()=>{const n=['X.2160p.BluRay.REMUX.HDR.HEVC.mkv','X.1080p.WEB-DL.DDP5.1.mkv','X.2160p.WEB-DL.DV.DDP5.1.mkv','X.2160p.BluRay.HDR.DTS-HD.mkv','X.2160p.WEB-DL.DDP5.1.H265.mkv','X.2160p.WEB-DL.DV.HDR.DDP5.1.mkv'];
  const it=[{info:{},file:{m3u8:[]}}];N.direct.attach(it,N.direct.extract(n.map(x=>({url:'https://offline.invalid/'+x}))),false);return N.direct.cands(it[0].file.m3u8).map(c=>n.indexOf(c.url.split('/').pop())).join();});
 assert(order==='5,4,0,2,1',lang+': 4K files most likely to play come first',order);
 // Player buttons: Down enters, arrows move, OK opens, Back returns to the time line; an episode's end is not reported for the next.
 await page.evaluate(()=>{N.player.start(testPosts[0],[1,2,3].map(e=>({info:{file_id:'e'+e,season:1,episode:e},file:{m3u8:'https://offline.invalid/'+e+'.m3u8'}})),0);});await page.waitForTimeout(400);
 const on=()=>page.evaluate(()=>[...document.querySelectorAll('#osd-btns .ob')].findIndex(b=>b.classList.contains('focus')));
 const fwd=lang==='fa'?'ArrowLeft':'ArrowRight',steps=[await on()];
 await page.keyboard.press('ArrowDown');steps.push(await on());await page.waitForTimeout(350);await page.screenshot({path:path.join(out,lang+'-player.png')});
 await check('player buttons stay inside the safe area, clear of the time line',()=>{const b=[...document.querySelectorAll('#osd-btns .ob')].map(e=>e.getBoundingClientRect()),t=document.getElementById('osd-time').getBoundingClientRect();return {ok:b.length===4&&b.every(r=>r.left>=95&&r.right<=1825&&r.bottom<=1026&&r.top>=t.bottom),b,t};});
 await page.keyboard.press(fwd);steps.push(await on());await page.keyboard.press('Escape');steps.push(await on());
 assert(steps.join()==='-1,0,1,-1'&&await page.evaluate(()=>N.player.open),lang+': player buttons follow the remote',steps);
 await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');await page.waitForTimeout(350);await page.screenshot({path:path.join(out,lang+'-player-eps.png')});
 await check('Episodes button opens the episode list',()=>({ok:!!N.nav.cur.closest('#player-eps')}));
 await page.keyboard.press('Escape');await page.waitForTimeout(100);
 await page.evaluate(()=>{const b=[...document.querySelectorAll('#osd-btns .ob')];window.subsAt=b.findIndex(x=>x.textContent===N.t('subtitles'));});
 const subsAt=await page.evaluate(()=>subsAt);if(await on()<0)await page.keyboard.press('ArrowDown');while(await on()<subsAt)await page.keyboard.press(fwd);
 await page.keyboard.press('Enter');await page.waitForTimeout(350);await page.screenshot({path:path.join(out,lang+'-player-subs.png')});
 await check('Subtitles button opens the subtitle options',()=>({ok:!!N.nav.cur.closest('#player-menu')&&N.nav.cur.classList.contains('opt')&&document.querySelector('#player-menu .pm-h').textContent===N.t('subtitles')}));
 await page.keyboard.press('Escape');await page.waitForTimeout(100);
 await check('nothing is reported while the next episode loads',()=>{const av=webapis.avplay,pr=av.prepareAsync,save=N.progress.save;let n=0;av.prepareAsync=()=>{};N.player.playIndex(1);N.progress.save=()=>{n++;};N.player.report();N.player.reportNow();N.progress.save=save;av.prepareAsync=pr;return {ok:n===0&&N.player.index===1,n};});
 await page.evaluate(()=>N.player.close());
 // Playback that breaks: a controllable AVPlay. Timers for retries are shortened by patching setTimeout for this block only.
 const br=await page.evaluate(async()=>{
  const out={},S=N.store,wait=ms=>new Promise(r=>setTimeout(r,ms)),st=window.setTimeout,av0=webapis.avplay;let L=null,opened=[],seeks=[],paused=0,failLoad=0,holdSeek=false,held=null;
  window.setTimeout=(f,ms,...a)=>st(f,[1000,3000,8000,15000].includes(ms)?20:ms,...a);
  webapis.avplay=Object.assign({},av0,{open:u=>opened.push(u.split('/').pop()),setListener:l=>{L=l;},getDuration:()=>1000000,seekTo:(v,ok)=>{seeks.push(v/1000);if(holdSeek)held=ok;else ok&&ok();},pause:()=>paused++,getTotalTrackInfo:()=>[{type:'AUDIO',index:0,extra_info:'{"fourCC":"ac-3"}'}],getCurrentStreamInfo:()=>[],prepareAsync:(ok,ko)=>failLoad-->0?ko('PLAYER_ERROR_CONNECTION_FAILED'):ok()});
  const E=(h,n)=>({label:h+'p',default:'https://offline.invalid/'+n,direct:true,h,p:{h},a:'ok'}),film=()=>[{info:{},file:{m3u8:[{label:'1080p',default:'https://offline.invalid/s.m3u8'},E(2160,'a.2160p.X.mkv'),E(1080,'b.1080p.X.mkv')]}}];
  const realEp=N.direct.realEp;N.direct.realEp=()=>Promise.resolve(null);
  const begin=async(items,o)=>{opened=[];seeks=[];N.player.start(testPosts[0],items,0,o);await wait(60);};
  const drop=async()=>{L.onerror('PLAYER_ERROR_CONNECTION_FAILED');L.onerror('again');await wait(80);};
  S.del('dlMode');S.del('preferDl');S.del('qPref');
  await begin(film());out.first4k=opened.join();
  L.oncurrentplaytime(300000);await drop();out.sameFile=opened.join()+' '+seeks.join();
  L.oncurrentplaytime(310000);failLoad=2;await drop();await wait(150);out.stillDown=opened.join()+' '+seeks[seeks.length-1];
  failLoad=0;N.player.close();
  await begin(film());L.oncurrentplaytime(200000);failLoad=99;await drop();await wait(600);out.gaveUp=[...new Set(opened)].join()+' '+!!N.player.dead;
  failLoad=0;opened=[];N.player.togglePause();await wait(60);out.okAgain=opened.join()+' '+seeks[seeks.length-1]+' '+N.player.dead;N.player.close();
  // a jump asked for while another is under way waits for it, only the last one counts, and the old position doesn't show meanwhile
  await begin(film());holdSeek=true;const b0=N.player.be;b0.seek(100);b0.seek(200);b0.seek(300);L.oncurrentplaytime(5000);out.jumps=seeks.join()+' '+b0.time();holdSeek=false;held();out.jumps+=' '+seeks.join();N.player.close();
  // away and back, paused stays paused
  await begin(film());L.oncurrentplaytime(420000);N.player.togglePause();opened=[];
  const hide=v=>{Object.defineProperty(document,'hidden',{value:v,configurable:true});document.dispatchEvent(new Event('visibilitychange'));};
  hide(true);const saved=N.progress.get(1).time;hide(false);await wait(60);out.away=[opened.join(),seeks[seeks.length-1],saved,N.player.paused].join(' ');delete document.hidden;N.player.close();
  // a film with only download files: in Continue Watching, and resumes
  N.wp.clear();
  await begin([{info:{},file:{m3u8:[E(2160,'only.2160p.mkv')]}}]);L.oncurrentplaytime(500000);N.player.close();await wait(50);
  const cw=N.wp.cw([],[]);out.onlyFiles=cw.posts.map(p=>p.id).join()+' '+N.progress.pick(1,null,film()).time;
  // subtitle timing carries over to the next episode of the same release, not to another; each keeps its own once set
  S.del('subOff');const ep=(e,r)=>({info:{file_id:'q'+e,season:1,episode:e},file:{m3u8:[E(2160,'Show.S01E0'+e+'.Name'+e+'.2160p.WEB-DL-'+r+'.mkv')]}});
  await begin([ep(1,'A'),ep(2,'A'),ep(3,'B')]);N.player.setSubOff(1);const off=[N.player.subOffV];for(const i of [1,2]){N.player.playIndex(i);await wait(40);off.push(N.player.subOffV);}
  N.player.playIndex(1);await wait(40);N.player.setSubOff(0);N.player.playIndex(0);await wait(40);off.push(N.player.subOffV);out.subs=off.join();N.player.close();await wait(50);
  // the whole episode list is asked for on the first and last report only
  const call=N.api.call;let asked=0;N.api.call=(a,p)=>{if(a==='stream')asked++;return call(a,p);};
  await begin([ep(1,'A')]);for(let t=1;t<6;t++){L.oncurrentplaytime(t*10000);N.player.report();await wait(10);}N.player.close();await wait(60);out.asked=asked;N.api.call=call;
  // a finished series comes back with a new episode
  const old=Date.now()-864e5;S.set('wpLocal',{77:{file_id:'5',time:990,duration:1000,season:1,episode:5,at:old}});S.set('wpPosts',{77:{id:77,title:{english:'T'},options:{is_series:true}}});
  const before=N.wp.cw([],[]).raw.length;await N.wp.findNew();const c=N.wp.cw([],[]).raw[0];out.newEp=before+' '+(c&&c.continue_watching.season+'/'+c.continue_watching.episode);
  N.direct.realEp=realEp;webapis.avplay=av0;window.setTimeout=st;N.wp.clear();return out;});
 const brWant={first4k:'a.2160p.X.mkv',sameFile:'a.2160p.X.mkv,a.2160p.X.mkv 300',stillDown:Array(5).fill('a.2160p.X.mkv').join()+' 310',gaveUp:'a.2160p.X.mkv,b.1080p.X.mkv,s.m3u8 true',okAgain:'s.m3u8 200 null',jumps:'100 300 100,300',away:'a.2160p.X.mkv 420 420 true',onlyFiles:'1 500',subs:'1,1,0,1',asked:2,newEp:'0 2/1'};
 for(const k of Object.keys(brWant))assert(br[k]===brWant[k],lang+': broken playback and records, '+k,{got:br[k],want:brWant[k]});
 // the server's Continue Watching answers after Home is drawn from the TV's own records: its titles join the row
 await page.evaluate(()=>{const get=N.api.get;N.store.set('wpLocal',{9:{file_id:'z',time:300,duration:1000,at:Date.now()}});N.store.set('wpPosts',{9:testPosts[8]});N.api.get=(a,q)=>a==='continue_watching'?new Promise(r=>setTimeout(()=>r({posts:[Object.assign({},testPosts[8],{data:{id:9,time:200}}),Object.assign({},testPosts[4],{data:{id:5,time:450,progress:'25',season:2,episode:3}})]}),900)):get(a,q);N.api.drop('continue_watching');N.go('home',{},{reset:true});});await page.waitForTimeout(2200);
 await check('late Continue Watching titles join the row',()=>{const c=[...document.querySelectorAll('.home .card.k-land')];return {ok:c.map(x=>x._post.id).join()==='9,5'&&c[1]._x>c[0]._x,ids:c.map(x=>x._post.id)};});
 // subtitle delay, set with the remote, moves the lines on screen for a stream and for a file
 for(const kind of ['hls','file']){
  await page.evaluate(kind=>{N.store.set('sub','en');N.store.del('subOff');const av=webapis.avplay;window.avSub={};av.setListener=l=>{avSub.L=l;};av.getTotalTrackInfo=()=>[{type:'AUDIO',index:0,extra_info:'{"fourCC":"audio/mpeg"}'}];const url=kind==='hls'?'https://offline.invalid/s.m3u8':'https://offline.invalid/sub.2160p.mkv';
   const u='https://offline.invalid/s.vtt',vtt='WEBVTT\n\n1\n00:00:10.000 --> 00:00:12.000\nTEN\n\n2\n00:00:12.000 --> 00:00:14.000\nTWELVE';window.fetch0=window.fetch0||window.fetch;window.fetch=(a,b)=>String(a).includes('s.vtt')?Promise.resolve(new Response(vtt)):fetch0(a,b);
   N.player.start(testPosts[0],[{info:{file_id:'sub'},file:{m3u8:[{label:'x',default:url,direct:kind==='file',h:2160,p:{h:2160},a:'ok'}],subtitle:{en:u}}}],0);},kind);
  await page.waitForTimeout(500);
  const at=async t=>{await page.evaluate(t=>avSub.L.oncurrentplaytime(t*1000),t);await page.waitForTimeout(350);return page.evaluate(()=>document.getElementById('subtitle').textContent);};
  const seen=[await at(11.5)];
  await page.keyboard.press('ArrowUp');await page.waitForTimeout(150);
  await page.evaluate(()=>{const t=[...document.querySelectorAll('.pmt')].find(x=>x.innerHTML.includes('i-cc'));N.nav.focus(t);});
  for(let i=0;i<9&&!(await page.evaluate(()=>N.nav.cur.classList.contains('sync')));i++)await page.keyboard.press('ArrowDown');
  const more=lang==='fa'?'ArrowLeft':'ArrowRight',less=lang==='fa'?'ArrowRight':'ArrowLeft';
  for(let i=0;i<4;i++){await page.keyboard.press(more);await page.waitForTimeout(280);}seen.push(await at(11.5),await at(12.5),await page.evaluate(()=>N.nav.cur.querySelector('.v').textContent));
  for(let i=0;i<8;i++){await page.keyboard.press(less);await page.waitForTimeout(280);}seen.push(await at(11.5));
  await page.keyboard.press('Escape');await page.evaluate(()=>N.player.close());
  assert(seen.join('|')==='TEN||TEN|\u2039 2.0s '+(lang==='fa'?'دیرتر':'later')+' \u203a|TWELVE',lang+': subtitle delay moves the lines ('+kind+')',seen);
 }
 // a file with its own subtitle track lines up 30Nama's by itself: two lines must agree, a repeated line doesn't count, a chosen timing stays
 const sy=await page.evaluate(async()=>{const wait=ms=>new Promise(r=>setTimeout(r,ms)),av=webapis.avplay,o=[];let L,now=0;av.setListener=l=>{L=l;};av.getCurrentTime=()=>now*1000;N.player.subCache={};
  const T=s=>new Date(s*1000).toISOString().substr(11,12),C=[[100,'Where are you going?'],[110,'Yes, of course.'],[120,'Thank you, goodbye.'],[130,'Yes, of course.'],[140,'See you tomorrow!']],en='WEBVTT\n\n'+C.map(c=>T(c[0])+' --> '+T(c[0]+3)+'\n'+c[1]).join('\n\n'),fa=en.replace(/[A-Z].*[.?!]/g,'سلام');
  window.fetch=(a,b)=>/\/(en|fa)\.vtt/.test(a)?Promise.resolve(new Response(String(a).includes('en.vtt')?en:fa)):fetch0(a,b);
  const play=async n=>{N.player.start(testPosts[0],[{info:{file_id:'as'},file:{m3u8:[{label:'x',default:'https://offline.invalid/'+n,direct:/mkv/.test(n),h:1080,p:{h:1080},a:'ok'}],subtitle:{en:'https://offline.invalid/en.vtt',fa:'https://offline.invalid/fa.vtt'}}}],0);await wait(300);};
  const say=async(t,x)=>{now=t;L.onsubtitlechange('3000',x,'0');await wait(30);};N.store.set('sub','fa');N.store.del('subOff');
  await play('as.1080p.mkv');await say(70,'first line loads');await say(77.1,'Where are<br>you going?\r\u0000');o.push(N.player.subOffV);await say(87,'Yes, of course.');o.push(N.player.subOffV);await say(97.1,'Thank you, goodbye.');o.push(N.player.subOffV,Object.keys(N.store.get('subOff',{})||{}).length);
  L.oncurrentplaytime(98000);await wait(300);o.push(document.getElementById('subtitle').textContent);N.player.setSubOff(-20);N.player.close();
  await play('as.1080p.mkv');await say(77.1,'Where are you going?');await say(97.1,'Thank you, goodbye.');await say(117.1,'See you tomorrow!');o.push(N.player.subOffV);N.player.close();N.store.del('subOff');
  await play('as.m3u8');await say(77.1,'Where are you going?');await say(97.1,'Thank you, goodbye.');await say(117.1,'See you tomorrow!');o.push(N.player.subOffV);N.player.close();window.fetch=fetch0;return o.join('|');});
 assert(sy==='0|0|-22.9|0|سلام|-20|0',lang+': a file lines its subtitles up by itself',sy);
 // Stats for nerds: switched on from the player's menu, only known values shown, gone with the film and when switched off
 await page.evaluate(()=>{Object.assign(webapis.avplay,{getDuration:()=>7171000,getCurrentStreamInfo:()=>[{type:'VIDEO',extra_info:'{"fourCC":"video/x-h265","Width":"3840","Height":"1594","Bit_rate":"0"}'},{type:'AUDIO',extra_info:'{"language":"","channels":"6","sample_rate":"48000","bit_rate":"0","fourCC":"audio/mpeg"}'}],getTotalTrackInfo:()=>[{type:'AUDIO',index:0,extra_info:'{"fourCC":"audio/mpeg"}'}],getStreamingProperty:()=>'30161432'});
  N.player.start(testPosts[0],[{info:{},file:{m3u8:[{label:'2160p · HEVC · WEB-DL · MKV · 5.34 GB',size:'5.34 GB',default:'https://offline.invalid/a.2160p.mkv',direct:true,h:2160,p:{h:2160},a:'ok'}]}}],0);});await page.waitForTimeout(400);
 await check('stats are off at first',()=>({ok:document.getElementById('stats').offsetWidth===0}));
 await page.keyboard.press('ArrowUp');await page.waitForTimeout(100);await page.evaluate(()=>{const t=[...document.querySelectorAll('.pmt')];N.nav.focus(t[t.length-1]);});
 await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');await page.waitForTimeout(300);await page.screenshot({path:path.join(out,lang+'-stats-menu.png')});await page.keyboard.press('Enter');await page.waitForTimeout(500);await page.screenshot({path:path.join(out,lang+'-stats.png')});
 await check('stats show what the player reports',()=>{const e=document.getElementById('stats'),r=e.getBoundingClientRect(),v=[...e.children].filter(x=>!x.classList.contains('hidden')).map(x=>x.lastChild).map(x=>x.textContent),want=['2160p · HEVC · WEB-DL · MKV · 5.34 GB','HEVC · 3840×1594','AAC · 5.1 · 48 kHz','6.4 Mbps ('+N.t('stAvg')+')','30 Mbps','0× · 0.0 s'];return {ok:JSON.stringify(v)===JSON.stringify(want)&&r.left>=95&&r.right<=1825&&!N.player.menuOpen,v,r};});
 await page.evaluate(()=>{N.player.close();});await check('stats go away with the film',()=>({ok:document.getElementById('stats').classList.contains('hidden')&&N.player.statsOn}));
 await page.evaluate(()=>N.player.setStats(false));
 await page.close();
 }
 assert(errors.length===0,'No uncaught browser errors',errors);
 const report={browser:browser.version(),baseline,compatibilitySimulation:compat,viewport:'1920x1080',results};
 fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify({browser:report.browser,baseline,compat,passed:results.filter(x=>x.pass).length,failed:results.filter(x=>!x.pass).length,errors},null,2));
 if(results.some(x=>!x.pass))process.exitCode=1;
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
