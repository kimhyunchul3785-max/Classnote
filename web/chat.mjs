// 질문 메신저. Messages live in Stream Chat (getstream.io); this file only connects and draws them.
// The server hands out a short-lived Stream token at /api/chat/token (see server/chat.mjs).
// Demo mode keeps a pretend conversation in this browser tab and never reaches Stream.

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const KST = {timeZone:'Asia/Seoul'};
const dayKey = d => new Date(d).toLocaleDateString('en-CA',KST);
const dayLabel = d => new Date(d).toLocaleDateString('ko-KR',{...KST,month:'long',day:'numeric',weekday:'short'});
const timeLabel = d => new Date(d).toLocaleTimeString('ko-KR',{...KST,hour:'numeric',minute:'2-digit'});
const listTime = d => { if(!d)return ''; return dayKey(d)===dayKey(Date.now()) ? timeLabel(d) : new Date(d).toLocaleDateString('ko-KR',{...KST,month:'numeric',day:'numeric'}); };
const MAX_TEXT = 2000;
export const TEACHER_NAME = '차현종 선생님';

class Emitter {
  constructor(){ this.fns=new Set(); this.queued=false; }
  on(fn){ this.fns.add(fn); return () => this.fns.delete(fn); }
  emit(){ if(this.queued)return; this.queued=true; queueMicrotask(()=>{ this.queued=false; for(const f of [...this.fns])f(); }); }
}

/* ── Live: Stream Chat ───────────────────────────────────────────── */
class LiveChat extends Emitter {
  constructor(api,role){ super(); this.api=api; this.role=role; this.status='idle'; this.error=''; this.unread=0; this.roster={}; this.channels=new Map(); this.more=new Map(); }
  connect(){
    if(this.ready)return this.ready;
    this.status='connecting'; this.emit();
    this.ready=(async()=>{
      const cfg=await this.api('chat/token',{});
      if(!cfg.enabled){
        // No Stream keys on the server: use the questions stored by Classnote itself.
        const own=new ServerChat(this.api,this.role); this.server=own;
        own.on(()=>{ this.status=own.status; this.error=own.error; this.emit(); });
        await own.connect(); return;
      }
      this.cfg=cfg; this.me=cfg.userId; this.roster=cfg.students||{};
      const {StreamChat}=await import('/stream-chat.mjs');
      if(this.closed)return;
      const client=new StreamChat(cfg.apiKey,{timeout:12000});
      this.client=client;
      let first=cfg.token;
      await client.connectUser({id:cfg.userId,name:cfg.name},async()=>{
        if(first){ const t=first; first=null; return t; }
        const again=await this.api('chat/token',{});
        if(again.students)this.roster=again.students;
        return again.token;
      });
      this.unread=client.user?.total_unread_count||0;
      client.on(event=>{
        if(typeof event.total_unread_count==='number')this.unread=event.total_unread_count;
        if(this.role==='teacher' && (event.type==='notification.message_new'||event.type==='notification.added_to_channel'||(event.type==='message.new'&&event.channel_id&&!this.channels.has(event.channel_id))))this.loadInbox().catch(()=>{});
        this.emit();
      });
      if(this.role==='student'){
        const ch=client.channel('messaging',cfg.channelId);
        await ch.watch({messages:{limit:40}});
        this.channels.set('me',ch); this.more.set('me',ch.state.messages.length>=40);
      } else await this.loadInbox();
      this.status='ready'; this.emit();
    })().catch(e=>{
      this.status='error'; this.error=e?.message||'메신저를 열지 못했어요.'; this.ready=null;
      try{ this.client?.disconnectUser(); }catch{}
      this.client=null; this.emit();
    });
    return this.ready;
  }
  async loadInbox(){
    const list=await this.client.queryChannels({type:'messaging',members:{$in:[this.me]}},[{last_message_at:-1}],{watch:true,state:true,limit:30,message_limit:40});
    for(const ch of list){ this.channels.set(ch.id,ch); if(!this.more.has(ch.id))this.more.set(ch.id,ch.state.messages.length>=40); }
    this.emit();
  }
  inbox(){
    return [...this.channels.values()].filter(ch=>ch.state.messages.length).map(ch=>{
      const last=ch.state.messages[ch.state.messages.length-1];
      return {key:ch.id,...this.who(ch.id),
        last:last?(last.user?.id===this.me?'나: ':'')+(last.text||''):'',at:ch.state.last_message_at||last?.created_at,unread:ch.countUnread()};
    }).sort((a,b)=>new Date(b.at||0)-new Date(a.at||0));
  }
  who(key){
    const ch=this.channels.get(key), r=this.roster[key];
    return {studentId:r?.id||ch?.data?.classnote_student||'',name:r?.name||String(ch?.data?.name||'학생').replace(/ 질문$/,''),sub:r?.className||''};
  }
  keyFor(studentId){ for(const [k,ch] of this.channels)if((this.roster[k]?.id||ch.data?.classnote_student)===studentId)return k; return null; }
  async open(studentId){
    const known=this.keyFor(studentId); if(known)return known;
    const cfg=await this.api('chat/token',{studentId});
    if(cfg.students)this.roster=cfg.students;
    const ch=this.client.channel('messaging',cfg.channelId);
    await ch.watch({messages:{limit:40}});
    this.channels.set(ch.id,ch); this.more.set(ch.id,ch.state.messages.length>=40); this.emit();
    return ch.id;
  }
  thread(key){
    const ch=this.channels.get(key); if(!ch)return null;
    const other=Object.values(ch.state.read||{}).find(r=>r.user?.id!==this.me);
    return {key,hasMore:this.more.get(key),otherRead:other?.last_read?new Date(other.last_read):null,
      messages:ch.state.messages.filter(m=>m.type!=='deleted'&&m.type!=='system').map(m=>({id:m.id,text:m.text||'',mine:m.user?.id===this.me,at:new Date(m.created_at),failed:m.status==='failed',sending:m.status==='sending'}))};
  }
  async send(key,text){ await this.channels.get(key)?.sendMessage({text}); }
  markRead(key){ const ch=this.channels.get(key); if(ch&&ch.countUnread()>0)ch.markRead().catch(()=>{}); }
  async loadMore(key){
    const ch=this.channels.get(key), oldest=ch?.state.messages[0]; if(!oldest)return;
    const r=await ch.query({messages:{limit:30,id_lt:oldest.id}});
    this.more.set(key,(r.messages||[]).length>=30); this.emit();
  }
  close(){ this.closed=true; this.fns.clear(); try{ this.client?.disconnectUser(); }catch{} this.client=null; }
}

for(const name of ['inbox','who','keyFor','open','thread','send','markRead','loadMore']){
  const own=LiveChat.prototype[name];
  LiveChat.prototype[name]=function(...args){ return this.server ? this.server[name](...args) : own.apply(this,args); };
}
Object.defineProperty(LiveChat.prototype,'unread',{get(){ return this.server ? this.server.unread : this._unread||0; },set(v){ this._unread=v; }});
{ const close=LiveChat.prototype.close; LiveChat.prototype.close=function(){ this.server?.close(); close.call(this); }; }

/* ── Built-in: questions stored by the Classnote server, refreshed by polling ── */
class ServerChat extends Emitter {
  constructor(api,role){ super(); this.api=api; this.role=role; this.status='idle'; this.error=''; this.unread=0; this.threads=new Map(); this.list=[]; this.timer=null; this.busy=false; }
  async connect(){
    this.status='connecting'; this.emit();
    try{ await this.poll(true); this.status='ready'; this.error=''; }
    catch(e){ this.status='error'; this.error=e?.message||'메신저를 열지 못했어요.'; }
    this.emit();
    clearInterval(this.timer);
    this.timer=setInterval(()=>{ if(!document.hidden)this.poll().then(()=>this.emit(),()=>{}); },this.role==='teacher'?6000:4000);
  }
  async poll(first=false){
    if(this.busy&&!first)return; this.busy=true;
    try{
      if(this.role==='teacher'){
        const r=await this.api('chat/inbox',{}); this.list=r.threads; this.unread=r.unread;
        if(this.active)await this.fetch(this.active);
      } else await this.fetch('me');
    } finally { this.busy=false; }
  }
  async fetch(key){
    const r=await this.api('chat/messages',this.role==='teacher'?{studentId:key}:{});
    const old=this.threads.get(key), older=old?.messages.filter(m=>m.at<(r.messages[0]?.at??Infinity))||[];
    this.threads.set(key,{messages:[...older,...r.messages],read:r.read,hasMore:old&&older.length?old.hasMore:r.hasMore});
  }
  inbox(){ return this.list.map(t=>({key:t.studentId,studentId:t.studentId,name:t.name,sub:t.className||'',last:t.last,at:t.at,unread:t.unread})); }
  who(key){ const t=this.list.find(x=>x.studentId===key); return {studentId:key,name:t?.name||'학생',sub:t?.className||''}; }
  keyFor(id){ return id; }
  async open(studentId){ this.active=studentId; await this.fetch(studentId); this.emit(); return studentId; }
  thread(key){
    if(this.role==='teacher'&&key!==this.active){ this.active=key; this.fetch(key).then(()=>this.emit(),()=>{}); }
    const t=this.threads.get(key); if(!t)return this.role==='teacher'?{key,messages:[],hasMore:false,otherRead:null}:null;
    const mine=this.role==='teacher'?'teacher':'student', other=mine==='teacher'?'student':'teacher';
    return {key,hasMore:t.hasMore,otherRead:t.read?.[other]?new Date(t.read[other]):null,
      messages:t.messages.map(m=>({id:m.id,text:m.text,mine:m.sender===mine,at:new Date(m.at)}))};
  }
  async send(key,text){
    const r=await this.api('chat/send',this.role==='teacher'?{studentId:key,text}:{text});
    const t=this.threads.get(key)||{messages:[],read:{},hasMore:false};
    t.messages=[...t.messages.filter(m=>m.id!==r.message.id),r.message]; this.threads.set(key,t);
    this.emit(); this.poll().then(()=>this.emit(),()=>{});
  }
  markRead(key){
    const t=this.threads.get(key); if(!t)return;
    const mine=this.role==='teacher'?'teacher':'student', last=t.messages.filter(m=>m.sender!==mine).at(-1);
    if(!last||(t.read?.[mine]||0)>=last.at||this.reading===key)return;
    this.reading=key;
    this.api('chat/read',this.role==='teacher'?{studentId:key}:{}).then(()=>{
      t.read={...t.read,[mine]:Date.now()};
      const item=this.list.find(x=>x.studentId===key); if(item){ this.unread=Math.max(0,this.unread-item.unread); item.unread=0; }
      this.emit();
    },()=>{}).finally(()=>{ this.reading=null; });
  }
  async loadMore(key){
    const t=this.threads.get(key), first=t?.messages[0]; if(!first)return;
    const r=await this.api('chat/messages',this.role==='teacher'?{studentId:key,before:first.at}:{before:first.at});
    t.messages=[...r.messages,...t.messages]; t.hasMore=r.hasMore; this.emit();
  }
  close(){ clearInterval(this.timer); this.fns.clear(); }
}

/* ── Demo: pretend conversation, this tab only ───────────────────── */
const DEMO_KEY='classnote-chat-demo-1';
class DemoChat extends Emitter {
  constructor(role,students){
    super(); this.role=role; this.status='ready'; this.unread=0;
    const names=Object.fromEntries((students||[]).map(s=>[s.id,s]));
    let saved=null; try{ saved=JSON.parse(sessionStorage.getItem(DEMO_KEY)); }catch{}
    const ago=m=>Date.now()-m*60000;
    this.data=saved||{threads:{
      'demo-student-01':[{id:'d1',from:'s',text:'선생님, 오늘 과제 3번에서 관계대명사 what이 왜 주어 자리에 오는지 헷갈려요.',at:ago(95)},
        {id:'d2',from:'t',text:'좋은 질문이에요. what이 이끄는 절 전체가 명사 역할을 해서 문장의 주어가 될 수 있어요. 수업 때 예문 두 개 더 같이 볼게요.',at:ago(80)}],
      'demo-student-02':[{id:'d3',from:'s',text:'클리닉 시간에 모의고사 31번 빈칸 같이 봐 주실 수 있나요?',at:ago(30)}],
      'demo-student-04':[{id:'d4',from:'s',text:'단어 시험 범위가 Day 12까지 맞나요?',at:ago(400)},{id:'d5',from:'t',text:'네, Day 12까지예요.',at:ago(380)}],
    },read:{'demo-student-01':ago(80),'demo-student-02':0,'demo-student-04':ago(380)}};
    this.names=names;
  }
  save(){ try{ sessionStorage.setItem(DEMO_KEY,JSON.stringify(this.data)); }catch{} this.emit(); }
  connect(){ this.emit(); return Promise.resolve(); }
  mine(m){ return this.role==='teacher' ? m.from==='t' : m.from==='s'; }
  keyOf(k){ return this.role==='student' ? 'demo-student-01' : k; }
  inbox(){
    return Object.entries(this.data.threads).filter(([,l])=>l.length).map(([id,list])=>{
      const last=list[list.length-1];
      return {key:id,studentId:id,name:this.names[id]?.name||'체험 학생',sub:this.names[id]?.className||'',last:(last.from==='t'?'나: ':'')+last.text,at:last.at,
        unread:list.filter(m=>m.from==='s'&&m.at>(this.data.read[id]||0)).length};
    }).sort((a,b)=>b.at-a.at);
  }
  who(key){ const s=this.names[key]; return {studentId:key,name:s?.name||'체험 학생',sub:s?.className||''}; }
  get unreadTotal(){ return this.role==='teacher' ? this.inbox().reduce((n,x)=>n+x.unread,0) : 0; }
  async open(studentId){ this.data.threads[studentId] ||= []; return studentId; }
  thread(key){
    const id=this.keyOf(key), list=this.data.threads[id]||[];
    return {key,hasMore:false,otherRead:this.role==='student'?new Date(this.data.read[id]||0):new Date(Date.now()),
      messages:list.map(m=>({id:m.id,text:m.text,mine:this.mine(m),at:new Date(m.at)}))};
  }
  async send(key,text){
    const id=this.keyOf(key), list=(this.data.threads[id] ||= []);
    list.push({id:'m'+Date.now(),from:this.role==='teacher'?'t':'s',text,at:Date.now()});
    if(this.role==='teacher')this.data.read[id]=Date.now();
    this.save();
    if(this.role==='student')setTimeout(()=>{
      this.data.read[id]=Date.now();
      list.push({id:'r'+Date.now(),from:'t',text:'(체험용 자동 답장) 질문 잘 받았어요. 실제 앱에서는 선생님이 PC에서 직접 답장해요.',at:Date.now()});
      this.save();
    },1400);
  }
  markRead(key){ if(this.role==='teacher'){ const id=this.keyOf(key); if((this.data.read[id]||0)<Date.now()-1000){ this.data.read[id]=Date.now(); this.save(); } } }
  loadMore(){}
  close(){ this.fns.clear(); }
}

export function createChat({api,demo,role,students}){
  const chat = demo ? new DemoChat(role,students) : new LiveChat(api,role);
  if(demo)Object.defineProperty(chat,'unread',{get(){ return chat.unreadTotal; },set(){}});
  return chat;
}

/* ── View ────────────────────────────────────────────────────────── */
const SEND='<svg viewBox="0 0 24 24" aria-hidden="true" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5m-6 6 6-6 6 6"/></svg>';
const BACK='<svg viewBox="0 0 24 24" aria-hidden="true" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5-7 7 7 7"/></svg>';
const initials = name => esc([...String(name||'학')].slice(-2).join(''));

/**
 * Draws the messenger into `el` and keeps it current. Teacher: student list + conversation.
 * Student: one conversation with the teacher. The element is reused across app re-renders,
 * so a half-typed message survives.
 */
export function mountChat(el,chat,{role,roster=()=>[],demo=false,embedded=false}){
  let active=role==='student'?'me':null, query='', busy=false, stick=true, lastCount=0, lastKey=null, sendError='';
  el.className='cn-chat cn-'+role+(embedded?' cn-embedded':'');
  el.innerHTML=(role==='teacher'?'<aside class="cn-list" aria-label="학생 대화 목록"><div class="cn-list-head"><h2>질문함</h2><label class="cn-search"><span class="cn-sr">학생 찾기</span><input type="search" placeholder="학생 이름으로 찾기" autocomplete="off"></label></div><div class="cn-list-body"></div></aside>':'')+
    '<section class="cn-thread" aria-label="대화"><header class="cn-thread-head"></header><div class="cn-scroll" tabindex="0" aria-live="polite"><div class="cn-messages"></div></div>'+
    '<form class="cn-compose"><label class="cn-sr" for="cn-input-'+role+'">메시지</label><textarea id="cn-input-'+role+'" rows="1" maxlength="'+MAX_TEXT+'" placeholder="'+(role==='teacher'?'답장을 입력하세요':'궁금한 점을 적어 보세요')+'"></textarea><button type="submit" class="cn-send" aria-label="보내기">'+SEND+'</button></form><p class="cn-send-error" role="alert" hidden></p></section>';
  const $=s=>el.querySelector(s);
  const list=$('.cn-list-body'), head=$('.cn-thread-head'), scroller=$('.cn-scroll'), box=$('.cn-messages'), form=$('.cn-compose'), input=$('textarea'), err=$('.cn-send-error');

  function grow(){ input.style.height='auto'; input.style.height=Math.min(input.scrollHeight,140)+'px'; }
  function statusPanel(){
    if(chat.status==='disabled')return '<div class="cn-state"><b>메신저가 아직 연결되지 않았어요</b><p>'+(role==='teacher'?'서버 설정에 Stream 키(STREAM_API_KEY, STREAM_API_SECRET)를 넣으면 질문함이 열립니다.':'선생님이 메신저 설정을 마치면 여기서 바로 질문할 수 있어요.')+'</p></div>';
    if(chat.status==='error')return '<div class="cn-state"><b>메신저를 열지 못했어요</b><p>'+esc(chat.error)+'</p><button type="button" class="cn-btn" data-chat="retry">다시 시도</button></div>';
    if(chat.status!=='ready')return '<div class="cn-state"><span class="cn-spinner" aria-hidden="true"></span><p>메신저를 여는 중이에요…</p></div>';
    return '';
  }
  function drawList(){
    if(!list)return;
    const blocked=statusPanel();
    if(blocked){ list.innerHTML=''; return; }
    const convos=chat.inbox(), q=query.trim().toLowerCase();
    const shown=q?convos.filter(c=>c.name.toLowerCase().includes(q)):convos;
    const others=q?roster().filter(s=>s.name.toLowerCase().includes(q)&&!convos.some(c=>c.studentId===s.id)).slice(0,8):[];
    const item=c=>'<button type="button" class="cn-item'+(c.key===active?' is-active':'')+'" data-chat="open" data-key="'+esc(c.key)+'"><span class="cn-avatar">'+initials(c.name)+'</span><span class="cn-item-body"><span class="cn-item-top"><b>'+esc(c.name)+'</b><time>'+esc(listTime(c.at))+'</time></span><span class="cn-item-last">'+esc(c.last)+'</span></span>'+(c.unread?'<em class="cn-badge" aria-label="읽지 않은 메시지 '+c.unread+'개">'+c.unread+'</em>':'')+'</button>';
    list.innerHTML=(shown.length?shown.map(item).join(''):'<p class="cn-empty">'+(q?'대화 중인 학생이 없어요.':'아직 받은 질문이 없어요.<br>학생이 앱에서 질문을 보내면 여기에 모입니다.')+'</p>')+
      (others.length?'<p class="cn-list-label">새 대화 시작</p>'+others.map(s=>'<button type="button" class="cn-item" data-chat="start" data-student="'+esc(s.id)+'"><span class="cn-avatar is-quiet">'+initials(s.name)+'</span><span class="cn-item-body"><span class="cn-item-top"><b>'+esc(s.name)+'</b></span><span class="cn-item-last">'+esc(s.className||'')+'</span></span></button>').join(''):'');
  }
  function bubbles(t){
    let html='', day='';
    if(t.hasMore)html+='<div class="cn-more"><button type="button" class="cn-btn is-quiet" data-chat="more">이전 메시지 보기</button></div>';
    const lastMine=[...t.messages].reverse().find(m=>m.mine);
    t.messages.forEach((m,i)=>{
      const k=dayKey(m.at); if(k!==day){ day=k; html+='<div class="cn-day"><span>'+esc(dayLabel(m.at))+'</span></div>'; }
      const next=t.messages[i+1], tail=!next||next.mine!==m.mine||dayKey(next.at)!==k||next.at-m.at>5*60000;
      const read=m===lastMine&&t.otherRead&&t.otherRead>=m.at;
      html+='<div class="cn-msg '+(m.mine?'is-mine':'is-theirs')+(tail?' is-tail':'')+'"><p class="cn-bubble">'+esc(m.text)+'</p>'+(tail?'<span class="cn-meta">'+(m.failed?'전송 실패':m.sending?'보내는 중':(read?'읽음 · ':'')+esc(timeLabel(m.at)))+'</span>':'')+'</div>';
    });
    return html;
  }
  function drawThread(){
    const blocked=statusPanel();
    const t=active?chat.thread(active):null;
    el.classList.toggle('has-active',Boolean(active&&t));
    form.hidden=Boolean(blocked)||!t;
    if(role==='teacher'){
      const w=t?chat.who(active):null;
      const st=w&&roster().find(s=>s.id===w.studentId);
      const name=st?.name||w?.name||'학생';
      head.innerHTML=t?'<button type="button" class="cn-back" data-chat="back" aria-label="대화 목록">'+BACK+'</button><span class="cn-avatar">'+initials(name)+'</span><div><b>'+esc(name)+'</b><small>'+esc(st?.className||w?.sub||'')+'</small></div>':'';
    } else head.innerHTML='<span class="cn-avatar is-ink">차</span><div><b>'+TEACHER_NAME+'</b><small>'+(demo?'체험 대화 · 실제로 전송되지 않아요':'수업·과제 질문을 남기면 확인 후 답장해요')+'</small></div>';
    if(blocked){ box.innerHTML=blocked; lastKey=null; return; }
    if(!t){ box.innerHTML='<div class="cn-state is-plain"><p>왼쪽에서 학생을 고르면 대화가 열려요.</p></div>'; lastKey=null; return; }
    const keepBottom=stick||lastKey!==active, before=scroller.scrollHeight-scroller.scrollTop;
    box.innerHTML=t.messages.length?bubbles(t):'<div class="cn-state is-plain"><b>'+(role==='teacher'?'아직 주고받은 메시지가 없어요':'무엇이든 편하게 물어보세요')+'</b><p>'+(role==='teacher'?'먼저 메시지를 보내면 학생 앱의 질문 화면에 나타나요.':'모르는 문제, 과제 범위, 클리닉 일정 등을 남겨 주세요.')+'</p></div>';
    if(keepBottom)scroller.scrollTop=scroller.scrollHeight;
    else if(t.messages.length>lastCount&&lastKey===active)scroller.scrollTop=scroller.scrollHeight-before;
    lastCount=t.messages.length; lastKey=active;
    if(!document.hidden&&el.isConnected)chat.markRead(active);
  }
  function draw(){ drawList(); drawThread(); }
  async function submit(){
    const text=input.value.trim();
    if(!text||busy||!active)return;
    busy=true; err.hidden=true; stick=true;
    try{ await chat.send(active,text); input.value=''; grow(); }
    catch(e){ err.hidden=false; err.textContent=e?.message?'보내지 못했어요. '+e.message:'보내지 못했어요. 다시 시도해 주세요.'; }
    finally{ busy=false; draw(); input.focus({preventScroll:true}); }
  }
  form.addEventListener('submit',e=>{ e.preventDefault(); submit(); });
  input.addEventListener('input',grow);
  input.addEventListener('keydown',e=>{ if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&role==='teacher'){ e.preventDefault(); submit(); } });
  scroller.addEventListener('scroll',()=>{ stick=scroller.scrollHeight-scroller.scrollTop-scroller.clientHeight<60; });
  el.querySelector('.cn-search input')?.addEventListener('input',e=>{ query=e.target.value; drawList(); });
  el.addEventListener('click',async e=>{
    const b=e.target.closest('[data-chat]'); if(!b)return;
    const a=b.dataset.chat;
    if(a==='retry'){ chat.connect(); return; }
    if(a==='open'){ active=b.dataset.key; stick=true; draw(); input.focus({preventScroll:true}); return; }
    if(a==='back'){ active=null; draw(); return; }
    if(a==='more'){ stick=false; b.disabled=true; try{ await chat.loadMore(active); }catch{} return; }
    if(a==='start'){
      b.disabled=true;
      try{ active=await chat.open(b.dataset.student); query=''; const s=el.querySelector('.cn-search input'); if(s)s.value=''; stick=true; draw(); input.focus({preventScroll:true}); }
      catch(x){ b.disabled=false; err.hidden=false; err.textContent=x?.message||'대화를 열지 못했어요.'; }
    }
  });
  const onVisible=()=>{ if(!document.hidden&&active)chat.markRead(active); };
  document.addEventListener('visibilitychange',onVisible);
  const off=chat.on(draw);
  chat.connect();
  draw();
  return {
    el,
    async openStudent(id){ if(chat.status!=='ready')await chat.connect(); if(chat.status!=='ready')return; try{ active=await chat.open(id); stick=true; draw(); }catch{} },
    refresh:draw,
    destroy(){ off(); document.removeEventListener('visibilitychange',onVisible); },
  };
}
