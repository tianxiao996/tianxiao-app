(() => {
  'use strict';
  const base=new URL('.',document.currentScript.src);
  const host=document.getElementById('galleryPanelPage');
  const embedded=host instanceof HTMLDialogElement;
  const mobile=matchMedia('(max-width: 820px), (pointer:coarse) and (max-height:600px), (max-width:960px) and (max-height:500px)');
  const paths={
    back:'M20 12H4m7-7-7 7 7 7', right:'M4 12h16m-6-6 6 6-6 6', close:'m6 6 12 12M6 18 18 6',
    sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0',
    moon:'M21 13A9 9 0 1 1 11 3a7.2 7.2 0 0 0 10 10Z',
    book:'M12 6C9 4 6 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v14',
    pen:'M15 5l4 4M4 20l4-1L21 6l-3-3L5 16l-1 4ZM13 20h8',
    reset:'M3 5v5h5M3 10a9 9 0 1 1 2 8', check:'M4 12l5 5L20 6',
    pack:'M3 7h18v14H3zM2 3h20v4H2zM10 11h4', folder:'M2 18V6a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2ZM2 10h20',
    picture:'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm-2 14 5-5 3 3 5-6 5 6M8 7h.01',
    extract:'M12 2v13m-5-5 5 5 5-5M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4',
    mouse:'M5 11V9a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0v-4m7-5v4',
    idea:'M9 18h6M10 21h4M8 15c0-2-3-3-3-7a7 7 0 0 1 14 0c0 4-3 5-3 7',
    copy:'M9 9h12v12H9zM15 6V3H3v12h3',
    lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
    sparkle:'M10 3c0 6 3 9 8 9-5 0-8 3-8 9 0-6-3-9-8-9 5 0 8-3 8-9Zm9-2v6m-3-3h6'
  };
  const icon=k=>'<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[k]+'"/></svg>';
  const button=(action,img,text,cls='')=>'<button type="button" data-action="'+action+'" class="'+cls+'" aria-label="'+text+'">'+icon(img)+'<span>'+text+'</span></button>';
  const volumes=(a,b,c,d)=>({label:'分卷改名',title:'重命名两个分卷',info:'把两个文件下载到同一文件夹，再分别修改后缀。',files:[[a,c],[b,d]]});
  const lessons={
    a:[
      volumes('A100.bin','A100.db','A100.7z.001','A100.7z.002'),
      {label:'合并解压',title:'从第一个分卷解压',info:'选中 A100.7z.001 开始解压，工具会同时读取第二卷。',files:[['A100.7z.001'],['A100.7z.002']]},
      {label:'解压 A2',title:'给 A2.bin 换个后缀',info:'将新出现的 A2.bin 改为 A2.7z，然后解压。',files:[['A2.bin','A2.7z']]},
      {label:'解压 A1',title:'解压最后一层',info:'把 A1.bin 改为 A1.7z，再解压一次。',files:[['A1.bin','A1.7z']]}
    ],
    foxy:[
      volumes('F100.jpg','F100.png','F100.001','F100.002'),
      {label:'解压第一层',title:'解压第一个分卷',info:'选中 F100.001，用第一层密码解压。F100.002 会被自动读取。',files:[['F100.001'],['F100.002']],pass:'foxyfoxy'},
      {label:'解压第二层',title:'解压 F100.7z',info:'打开刚得到的 F100.7z，输入第二层密码。',files:[['F100.7z']],pass:'@xinkongkafei'}
    ]
  };
  // All operations use these in-memory examples only.
  const fresh=()=>({step:0,selected:0,renamed:new Set()});
  const progress={a:fresh(),foxy:fresh()};
  let kind='a',root,dialog,animation,opener;
  const $=id=>root.getElementById(id);
  const state=()=>progress[kind];
  const steps=()=>lessons[kind];
  const task=()=>steps()[state().step];
  const action=(index)=>task().files[index][1]&&!state().renamed.has(index)?'rename':'extract';
  const filename=(i)=>task().files[i][state().renamed.has(i)?1:0];
  // The narrator reacts to the practice state. Dialogue never locks the files.
  let speechTimer=0, lines=[], line=0, scene='';
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const avatar=new URL('tianxiao.jpg',base);
  function scriptForStep(){
    const s=state(),i=s.selected,step=task();
    if(!step)return ['漂亮！*全部解压成功*，这次你自己就能搞定啦。','以后忘了哪一步，打开*步骤速查*就能找到我。'];
    const [from,to]=step.files[i];
    if(!s.step){
      const intro=s.renamed.size?'好，第一份改好了！':i?'先改第二卷也行。':'嘿，先别急着解压！';
      return [intro+'\n把 *'+from+'* 改成'+(mobile.matches?'\n':' ')+'*'+to+'* 吧。',
        (kind==='a'?'*.bin* 是第一卷，*.db* 是第二卷。':'*.jpg* 是第一卷，*.png* 是第二卷。')+'\n两份都要下载，记得放在同一文件夹里。',
        (mobile.matches?'点一下文件，再选*填入示例*试试。':'选中文件，按 *F2* 或双击就能改名。')+'\n看不到后缀？打开*步骤速查*看看。'];
    }
    if(s.step===1&&i===1)return ['这是第二卷，先把它放一边。\n咱们要打开的是 *'+step.files[0][0]+'*。','只解压 *.001* 就好，工具会自动读取 *.002*。'];
    if(s.step===1)return ['两卷都齐了！现在打开 *'+from+'*。'+(step.pass?'\n第一层密码是 *'+step.pass+'*。':'\n第二卷会自动跟着解压。'),'如果工具说缺少分卷，检查两份文件的名字。\n只有最后的 *001* 和 *002* 应该不同。'];
    if(step.pass)return ['第一层打开啦！接着解压 *'+from+'*。\n这次用 *'+step.pass+'*。','别漏了密码开头的 *@*，它也是密码的一部分。'];
    if(s.renamed.has(i))return ['这就对啦！现在解压 *'+to+'*。',s.step===2?'这一层里还藏着一个 *A1.bin*。':'最后一步了！解压后记得看看练习记录。'];
    return [(s.step===2?'里面还有一层！':'最后一层啦！')+'\n把 *'+from+'* 改成'+(mobile.matches?'\n':' ')+'*'+to+'*，再解压。','把原来的 *.bin* 删掉，再换成 *.7z*。\n直接在末尾加后缀可不行。'];
  }
  function silence(){
    clearTimeout(speechTimer);speechTimer=0;
  }
  function drawLine(skip=false){
    silence();
    const box=$('talk'),text=$('words'),cue=$('cue');
    const message=lines[line];
    const segments=message.split('*');
    const parts=segments.map((str,n)=>{
      const span=document.createElement(n%2?'strong':'span');
      span.textContent=str;
      return span;
    });
    // Lay out the complete sentence first. Invisible runs reserve their final
    // space so the file names, arrow and controls never jump while typing.
    const chars=[];
    for(const span of parts){
      const run=Array.from(span.textContent,c=>{
        const ch=document.createElement('span');
        ch.textContent=c;ch.style.visibility='hidden';chars.push(ch);
        return ch;
      });
      span.replaceChildren(...run);
    }
    text.replaceChildren(...parts);
    $('speakerText').textContent='天笑：'+segments.join('');
    $('dots').textContent=(line+1)+' / '+lines.length;
    let count=0;
    const finish=()=>{
      silence();chars.forEach(ch=>ch.style.visibility='');
      box.classList.remove('typing');
      cue.textContent=line===lines.length-1?'再听一次':'下一句';
      box.setAttribute('aria-label','天笑，'+cue.textContent);
    };
    if(skip||reduced.matches){finish();return}
    box.classList.add('typing');box.setAttribute('aria-label','显示整句');
    cue.textContent='显示整句';
    const print=()=>{
      const ch=chars[count++];
      ch.style.visibility='';
      if(count===chars.length){finish();return}
      const ms=/[！？，。]/.test(ch.textContent)?95:/[a-zA-Z0-9.]/.test(ch.textContent)?16:33;
      speechTimer=setTimeout(print,ms);
    };
    print();
  }
  function speak(custom){
    const s=state();
    const key=[kind,s.step,s.selected,s.renamed.size,mobile.matches].join('/');
    if(!custom&&key===scene)return;
    scene=custom?'':key;
    lines=custom?[custom,...scriptForStep().slice(0,1)]:scriptForStep();
    line=0;drawLine();
  }
  function continueTalk(){
    if(speechTimer){drawLine(true);return}
    line=(line+1)%lines.length;
    drawLine();
  }
  function speakingPanel(){
    const sprite='<svg class="paw" viewBox="0 0 13 11" fill="currentColor" aria-hidden="true"><path d="M3 0h2v3H3zm5 0h2v3H8zM0 3h2v3H0zm11 0h2v3h-2zM5 4h3v1h1v1h1v2h1v2H9v1H7v-1H6v1H4v-1H2V8h1V6h1V5h1z"/></svg>';
    return '<div class="conversation"><button type="button" id="talk" data-action="talk" aria-describedby="speakerText">'+
      '<span class="portrait"><img alt="天笑" src="'+avatar+'" width="100" height="100"></span>'+
      '<span class="speech"><span class="speaker">'+sprite+'天笑</span><span id="words" aria-hidden="true"></span></span>'+
      '<span class="turn" aria-hidden="true"><small id="dots"></small><span id="cue"></span><i></i></span></button>'+
      '<span id="speakerText" class="sr" role="status" aria-atomic="true"></span></div>';
  }
  function landscape(){
    const pine='<path fill="currentColor" d="M-1-16h2v3h1v2h1v2H2v1h2v2h1v2H3v1h2v2h2v1H-7v-1h2v-2h2v-1h-2v-2h1v-2h2v-1h-1v-2h1v-2h1z"/>';
    const pines=[[3,45,1.5],[14,46,1],[22,47,.7],[43,43,.5],[58,43,.65],[73,45,1.2],[83,46,1.9],[93,45,1.5]];
    const trees=pines.map(([x,y,r])=>'<g transform="translate('+x+' '+y+') scale('+r+')">'+pine+'</g>').join('');
    return '<svg class="ridge" viewBox="0 0 96 51" shape-rendering="crispEdges" aria-hidden="true">'+
      '<g fill="var(--star)"><path d="M19 9h1v2h2v1h-2v2h-1v-2h-2v-1h2zM63 14h1v1h1v1h-1v1h-1v-1h-1v-1h1zM8 20h1v1H8zM39 7h1v1h-1zM47 18h1v1h-1zM53 10h1v1h-1zM28 20h1v1h-1z"/></g>'+
      '<path fill="var(--sun)" d="M73 6h6v1h2v2h1v6h-1v2h-2v1h-6v-1h-2v-2h-1V9h1V7h2z"/>'+
      '<path fill="var(--skyhill)" d="M0 25h7v2h5v3h8v-3h6v-3h3v-3h4v-2h4v2h2v3h3v3h4v3h6v3h4v-4h4v-3h5v-2h3v-2h6v3h4v3h6v-2h7v-3h5v28H0z"/>'+
      '<path fill="var(--mid)" d="M0 29h6v3h9v3h5v2h12v-2h4v-2h5v-2h4v-2h7v2h5v2h4v2h8v-2h6v-3h6v3h7v-2h8v20H0z"/>'+
      '<g color="var(--front)">'+trees+'<path fill="currentColor" d="M0 39h6v2h9v3h10v1h14v-2h19v-1h4v2h13v-2h5v-3h16v12H0z"/></g>'+
      '<path fill="#4b456b" d="M24 46V36h-2v-2h2v-2h2v-2h2v-2h2v-2h5v2h2v-5h3v9h2v2h2v2h-2v10z"/>'+
      '<path fill="#de7863" d="M25 35v-2h2v-2h2v-2h2v-2h3v2h2v2h2v2h2v2z"/>'+
      '<path fill="#f7b66e" d="M26 36h14v8H26z"/><path fill="#875261" d="M31 38h4v6h-4z"/>'+
      '<path fill="#fff8a2" d="M27 38h3v3h-3zM36 38h3v3h-3zM32 31h2v2h-2z"/>'+
      '<path fill="var(--mist)" d="M38 21v-2h2v-2h2v2h-1v2zm6-6v-2h3v2z"/>'+
      '<path fill="#ffbc68" d="M43 43h1v1h-1zM48 46h2v1h-2zM54 44h1v1h-1zM56 48h1v1h-1zM60 45h1v1h-1z"/></svg>';
  }
  function fileArt(name){
    const ext=name.split('.').at(-1).toUpperCase(), image=['JPG','PNG'].includes(ext);
    const tint=['DB','PNG','002'].includes(ext)?'violet':ext==='TXT'?'mint':'blue';
    const detail=image?'<path d="M10 8h3v3h-3zM8 15h2v-2h2v-1h1v1h2v-2h2V9h1v2h2v2h1v3H8z"/>':
      ext==='TXT'?'<path d="M8 10h2v2h2v2h1v-2h2v-2h2V8h2v3h-2v2h-2v2h-2v1h-2v-1h-1v-2H8z"/>':
      '<path d="M12 3h2v2h-2zm2 2h2v2h-2zm-2 2h2v2h-2zm2 2h2v2h-2zm-2 2h4v1h1v4h-6v-4h1z"/><path fill="white" d="M13 13h2v2h-2z"/>';
    return '<svg viewBox="0 0 28 32" class="paper '+tint+'" shape-rendering="crispEdges" aria-hidden="true">'+
      '<path class="depth" d="M5 1h14v2h2v2h2v2h2v22h-2v2H5v-2H3V3h2z"/>'+
      '<path class="sheet" d="M6 3h11v6h6v18h-2v1H6v-1H5V4h1z"/>'+
      '<path fill="currentColor" d="M18 3h1v1h2v2h2v2h-5z"/><g fill="currentColor">'+detail+'</g>'+
      '<path fill="#fff" d="M6 4h2v11H6zM8 4h3v2H8z"/><path class="depth" d="M1 18h22v10H1z"/>'+
      '<path d="M1 17h21v9H1z" fill="currentColor"/><text fill="white" x="11.5" y="24" text-anchor="middle" font-family="TXBits,monospace" font-size="8">'+ext+'</text></svg>';
  }
  function init(){
    if(root)return;
    if(window.FontFace&&document.fonts){
      const face=new FontFace('TXBits','url("'+new URL('guide-pixel.woff2?v=cb5eac5428689dd9a9245c534d938ffdded9187b7fe72855c10c39ad1f922033',base)+'") format("woff2")');
      document.fonts.add(face);
      face.load().catch(()=>document.fonts.delete(face));
    }
    root=host.querySelector('.guide-mount').attachShadow({mode:'open'});
    root.innerHTML='<link rel="stylesheet" href="'+new URL('lesson.css?v=7f98db6182a670e017965fac09f4334edb3879aeccbd4a4240efe6f3c9bc4157',base)+'"><main id="app" hidden>'+
      '<header><div class="bar"><div class="brand"><img width="34" height="34" src="'+new URL('../assets/site-icons/cat-f881eec6c104-180.png',base)+'" alt=""><b>天笑の窝</b></div><h1>解压教程</h1>'+
      button('guide','book','步骤速查','quick')+'<button type="button" data-action="theme" id="theme"></button>'+button('exit','close','退出教程','exit')+'</div></header>'+
      '<div class="stage"><div class="window"><nav aria-label="选择资源类型"><div class="tabs">'+button('a','folder','A 开头资源')+button('foxy','picture','foxy 资源')+'</div>'+button('reset','reset','重新开始','reset')+'</nav>'+
      '<div class="columns"><aside><div class="progress-head"><b>练习进度</b><span id="stepcount"></span></div><ol id="timeline"></ol>'+landscape()+'</aside>'+
      '<section class="practice" aria-labelledby="title"><h2 tabindex="-1" id="title"></h2><p id="info"></p><div class="files" id="files" role="group" aria-label="练习文件"></div>'+
      '<div id="feedback" role="status"></div><div class="actions"><span id="shortcuts"></span><button type="button" id="go" data-action="go" class="primary"></button></div></section>'+
      '</div>'+speakingPanel()+'</div>'+
      '<p class="foot">'+icon('lock')+'仅使用示例文件练习，不会读取或修改你的文件</p></div></main>'+
      '<dialog id="popup" aria-labelledby="popupTitle"></dialog>';
    dialog=$('popup');
    const style=root.querySelector('link');
    style.onload=()=>{$('app').hidden=false;if(!embedded||host.open)$('title').focus({preventScroll:true})};
    style.onerror=()=>{host.querySelector('.guide-error').hidden=false};
    if(style.sheet)$('app').hidden=false;
    SiteTheme.subscribe(dark=>{
      $('app').dataset.theme=dialog.dataset.theme=dark?'dark':'light';
      $('theme').innerHTML=icon(dark?'sun':'moon');
      $('theme').title=dark?'切换到日间模式':'切换到夜间模式';
      $('theme').setAttribute('aria-label',$('theme').title);
    });
    root.addEventListener('click',onClick);
    root.addEventListener('dblclick',event=>{
      const file=event.composedPath()[0].closest('[data-file]');
      if(file&&!mobile.matches&&!animation&&!dialog.open)operate(+file.dataset.file);
    });
    host.addEventListener('keydown',event=>{
      if(dialog.open||event.isComposing||animation||event.altKey||event.ctrlKey||event.metaKey)return;
      if(event.key==='Escape'){event.preventDefault();exit();return}
      const target=event.composedPath()[0];
      if((event.key===' '||event.key==='Enter')&&(!target.closest('button')||event.key===' '&&target.closest('[data-file]'))){
        event.preventDefault();if(!event.repeat)continueTalk();return;
      }
      if(!task())return;
      const file=event.composedPath()[0].closest('[data-file]');
      if(file&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)){
        event.preventDefault();
        const i=(state().selected+(/Left|Up/.test(event.key)?-1:1)+task().files.length)%task().files.length;
        select(i);$('files').children[i].focus();return;
      }
      if(event.key==='F2'||file&&event.key==='Enter'){
        event.preventDefault();
        if(!event.repeat)operate(file?+file.dataset.file:state().selected);
      }
    });
    dialog.addEventListener('click',e=>{if(e.target===dialog&&outside(dialog,e))dialog.close()});
    dialog.addEventListener('close',()=>{if(!dialog.open)dialog.replaceChildren()});
    const resize=()=>{if(!animation&&task())select(state().selected)};
    mobile.addEventListener('change',resize);
    if(embedded)host.addEventListener('cancel',e=>{e.preventDefault();exit()});
    const fit=()=>{
      const view=window.visualViewport;
      if(!view||!dialog.open||!mobile.matches||view.scale>1.05){
        dialog.style.removeProperty('--limit');dialog.style.removeProperty('--raise');return;
      }
      dialog.style.setProperty('--limit',Math.max(160,view.height-8)+'px');
      dialog.style.setProperty('--raise',Math.max(0,innerHeight-view.height-view.offsetTop)+'px');
    };
    window.visualViewport?.addEventListener('resize',fit);
    window.visualViewport?.addEventListener('scroll',fit);
    dialog.addEventListener('focusin',fit);
  }
  function outside(el,event){
    const r=el.getBoundingClientRect();
    return event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom;
  }
  function render(focus=false){
    const s=state(),list=steps(),step=task();
    $('app').dataset.kind=kind;
    root.querySelectorAll('.tabs button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.action===kind)));
    $('stepcount').textContent=step?(s.step+1)+' / '+list.length:'已完成';
    $('timeline').innerHTML=list.map((t,i)=>'<li '+(i===s.step?'aria-current="step"':'')+' class="'+(i<s.step?'past':'')+'"><i>'+(i<s.step?icon('check'):i+1)+'</i><span>'+t.label+'</span></li>').join('');
    $('feedback').textContent='';
    $('title').textContent=step?.title||'解压完成！';
    $('info').textContent=step?.info||'你已完成全部步骤。打开练习记录，随时回顾刚才的操作。';
    if(step&&s.step>0&&s.renamed.has(0)){
      $('title').textContent='解压 '+filename(0);
      $('info').textContent='后缀已改好，现在可以解压这个文件了。';
    }
    $('app').classList.toggle('done',!step);
    $('files').classList.toggle('solo',!step||step.files.length===1);
    $('files').innerHTML=step?step.files.map(([from,to],i)=>{
      const fixed=s.renamed.has(i),name=filename(i);
      const caption=fixed?'已改名':to?'改为 '+to:i===1?'第二卷 · 自动读取':s.step===1?'第一卷 · 从这里解压':'压缩包';
      return '<button type="button" data-file="'+i+'" class="file'+(fixed?' fixed':'')+'"><i class="tick">'+icon('check')+'</i>'+fileArt(name)+
        '<span class="filename"><b>'+name+'</b><small>'+caption+'</small></span><span class="touch">'+icon(fixed?'check':to?'pen':'extract')+'</span></button>';
    }).join(''):'<button type="button" class="file" data-action="guide">'+fileArt('完成教学.txt')+'<span class="filename"><b>完成教学.txt</b><small>查看练习记录</small></span>'+icon('right')+'</button>';
    if(step)select(s.selected);
    else{
      $('shortcuts').innerHTML=icon('check')+'已掌握全部 '+list.length+' 个步骤';
      $('go').innerHTML=icon('back')+(embedded?'返回网站':'返回首页');
    }
    if(!step)speak();
    if(focus){$('title').focus({preventScroll:true});$('app').scrollTop=0}
  }
  function select(i){
    if(state().step===0&&state().renamed.has(i))i=1-i;
    state().selected=i;
    speak();
    Array.from($('files').children).forEach((el,n)=>el.setAttribute('aria-pressed',String(i===n)));
    const rename=action(i)==='rename';
    $('go').innerHTML=icon(rename?'pen':'extract')+(rename?'重命名':'解压');
    $('shortcuts').innerHTML=icon('mouse')+(rename?'双击文件或按 <kbd>F2</kbd> 改名':'双击文件或按 <kbd>Enter</kbd> 解压');
    $('feedback').textContent='';
  }
  function panel(title,content,cls=''){
    if(speechTimer)drawLine(true);
    dialog.className=cls;
    dialog.innerHTML='<div class="pop-content"><div class="pop-head"><h2 id="popupTitle">'+title+'</h2>'+button('cancel','close','关闭','dismiss')+'</div>'+content+'</div>';
    dialog.showModal();dialog.scrollTop=0;
  }
  function operate(i){
    if(animation||dialog.open||!task())return;
    select(i);
    const s=state(),step=task(),rename=action(i)==='rename';
    if(!rename&&(s.step===0||i===1)){
      speak(s.step===0?'这一份已经改好了！\n接下来轮到 *'+filename(s.selected)+'*。':'等等，这是第二卷！\n请先打开 *'+filename(0)+'*。');
      $('feedback').textContent=s.step===0?'这个文件已经改好，请继续修改另一个分卷。':'请从 '+filename(0)+' 开始解压，第二卷会自动读取。';
      return;
    }
    if(!rename&&!step.pass){extract();return}
    const expected=rename?step.files[i][1]:step.pass;
    const title=rename?'重命名文件':step.label;
    panel(title,'<form><div class="prompt"><img alt="" width="38" height="38" src="'+avatar+'"><span><b>天笑</b>　'+(rename?'保留前面的文件名，改掉后缀就好。':'试试下方的密码，注意大小写。')+'</span></div><label for="edit">'+(rename?'完整文件名':'解压密码')+'</label><input id="edit" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" maxlength="80">'+
      '<button type="button" class="suggest" data-action="fill"><code>'+expected+'</code>填入示例</button>'+
      '<p role="alert" id="error"></p><div class="pop-actions"><button type="button" data-action="cancel">取消</button><button type="submit" class="primary">'+(rename?'确认改名':'开始解压')+'</button></div></form>');
    const input=$('edit');
    input.value=rename?filename(i):'';
    if(!mobile.matches){
      input.focus();input.setSelectionRange(rename?input.value.indexOf('.')+1:0,input.value.length);
    }
    dialog.querySelector('[data-action=fill]').onclick=()=>{input.value=expected;$('error').textContent=''};
    dialog.querySelector('form').onsubmit=e=>{
      e.preventDefault();
      const correct=rename?input.value.trim().toLowerCase()===expected.toLowerCase():input.value===expected;
      if(!correct){
        $('error').textContent=rename?'文件名不对，请改成 '+expected+'。':'密码不对，请检查大小写、空格和符号。';return}
      dialog.close();
      if(!rename){extract();return}
      s.renamed.add(i);
      if(s.step===0&&s.renamed.size===2){advance();return}
      s.selected=s.step===0?1-i:i;
      render();$('files').children[s.selected].focus({preventScroll:true});
    };
  }
  function advance(){
    const s=state();s.step++;s.selected=0;s.renamed.clear();render(true);
    if(task()&&!mobile.matches)$('files').firstElementChild.focus({preventScroll:true});
  }
  function extract(){
    if(animation)return;
    const file=filename(0);
    if(speechTimer)drawLine(true);
    $('files').innerHTML='<div class="extracting" role="status">'+fileArt(file)+'<b>正在解压 '+file+'</b><progress max="100" value="0"></progress></div>';
    $('feedback').textContent='';$('go').disabled=true;
    const bar=$('files').querySelector('progress'),start=performance.now();
    const duration=matchMedia('(prefers-reduced-motion:reduce)').matches?1:920;
    function tick(t){
      bar.value=Math.min(100,100*(t-start)/duration);
      if(bar.value<100)animation=requestAnimationFrame(tick);
      else{animation=null;$('go').disabled=false;advance()}
    }
    animation=requestAnimationFrame(tick);
  }
  function stop(){
    silence();scene='';
    if(animation)cancelAnimationFrame(animation);
    animation=null;$('go').disabled=false;
    if(dialog.open)dialog.close();
  }
  function reference(){
    const list=steps().map((t,i)=>{
      const pairs=t.files.filter(f=>f[1]).map(f=>'<p><code>'+f[0]+'</code>'+icon('right')+'<code>'+f[1]+'</code></p>').join('');
      const pass=t.pass?'<p>解压密码 <code>'+t.pass+'</code><button type="button" data-copy="'+t.pass+'">'+icon('copy')+'复制</button></p>':'';
      return '<li><b>'+t.label+'</b>'+pairs+(i?'<p>解压 <code>'+(t.files[0][1]||t.files[0][0])+'</code></p>':'')+pass+'</li>';
    }).join('');
    panel((kind==='a'?'A 开头':'foxy')+'资源 · 步骤速查','<div class="help"><p>先下载全部分卷并放进同一文件夹。保留相同的文件名，只改后缀。</p><ol>'+list+'</ol>'+
      '<details><summary>看不到文件后缀？</summary><p>电脑上，在 Windows 文件资源管理器的「查看」中启用「文件扩展名」。手机上可在文件管理器中长按文件，选择「重命名」，检查后缀是否完整。</p></details>'+
      '<details><summary>解压时提示缺少分卷？</summary><p>确认两卷都已下载完成，文件名中没有多余的空格、括号或重复后缀，再用支持分卷解压的工具打开 .001 文件。</p></details></div>','reference');
  }
  function onClick(e){
    const btn=e.target.closest('button');if(!btn)return;
    if(btn.dataset.copy){
      const value=btn.dataset.copy;
      navigator.clipboard?.writeText(value).then(()=>{btn.textContent='已复制'}).catch(()=>{btn.textContent='请手动复制'});
      if(!navigator.clipboard)btn.textContent='请手动复制';
      return;
    }
    if(btn.hasAttribute('data-file')){
      if(animation)return;
      const i=Number(btn.dataset.file);
      if(mobile.matches)operate(i);else select(i);
      return;
    }
    switch(btn.dataset.action){
      case 'a':case 'foxy':if(kind!==btn.dataset.action)open(btn.dataset.action);break;
      case 'go':if(task())operate(state().selected);else exit();break;
      case 'talk':continueTalk();break;
      case 'guide':reference();break;
      case 'reset':
        if(animation)return;
        if(!state().step&&!state().renamed.size){render(true);break}
        panel('重新开始练习？','<p>本组练习将回到第一步，另一组的进度会保留。</p><div class="pop-actions"><button data-action="cancel">继续练习</button><button class="primary" data-action="restart">重新开始</button></div>');
        break;
      case 'restart':dialog.close();progress[kind]=fresh();render(true);break;
      case 'theme':SiteTheme.toggle();break;
      case 'cancel':dialog.close();break;
      case 'exit':exit();break;
    }
  }
  function open(type,record=true){
    init();stop();kind=type==='foxy'?'foxy':'a';
    if(embedded&&!host.open){
      opener=document.activeElement;
      if(record)history.pushState({page:'unpackGuide',kind},'');
      host.showModal();
    }else if(embedded&&history.state?.page==='unpackGuide')history.replaceState({page:'unpackGuide',kind},'');
    render(true);
  }
  function hide(){
    stop();host.close();
    if(opener?.isConnected)opener.focus({preventScroll:true});
  }
  function exit(){
    if(!embedded){location.assign(new URL('../',base));return}
    if(dialog.open){dialog.close();return}
    if(history.state?.page==='unpackGuide')history.back();else hide();
  }
  if(embedded){
    window.openGalleryPanel=()=>{
      const detail=document.getElementById('cardDetailPage');
      const title=detail?.getClientRects().length?document.getElementById('cardDetailHeaderTitle')?.textContent:'';
      const type=/^\s*[【\[]?A\d+/i.test(title||'')?'a':/foxy|^\s*[【\[]?F\d+/i.test(title||'')?'foxy':kind;
      open(type);
    };
    window.openResourceGuide=type=>open(type);
    window.closeGalleryPanel=exit;
    window.addEventListener('popstate',e=>{
      if(e.state?.page==='unpackGuide'){e.stopImmediatePropagation();open(e.state.kind,false)}
      else if(host.open){
        e.stopImmediatePropagation();
        if(dialog.open){dialog.close();history.pushState({page:'unpackGuide',kind},'')}
        else hide();
      }
    },true);
    if(history.state?.page==='unpackGuide')open(history.state.kind,false);
  }else open(host.dataset.kind);
})();

