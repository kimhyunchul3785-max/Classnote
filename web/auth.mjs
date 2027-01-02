const marks = {
  book: '<path d="M3 5.5c3.5-.7 6.1.2 9 2.2 2.9-2 5.5-2.9 9-2.2v13c-3.4-.6-5.9.2-9 2.2-3.1-2-5.6-2.8-9-2.2zM12 8v12"/>',
  key: '<circle cx="8.5" cy="11.5" r="4.5"/><path d="M13 11.5h8m-3 0v3m-3-3v2"/>',
  phone: '<rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M10 17.5h4"/>',
  visible: '<path d="M2 12s3.7-6.5 10-6.5S22 12 22 12s-3.7 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="2.7"/>',
  hidden: '<path d="m3 3 18 18M9 5.9c.9-.3 1.9-.4 3-.4 6.3 0 10 6.5 10 6.5a23.2 23.2 0 0 1-3 3.8M6.2 6.9A23.8 23.8 0 0 0 2 12s3.7 6.5 10 6.5c1.6 0 3-.4 4.3-1M10 10a2.8 2.8 0 0 0 4 4"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.2v5l3.3 2"/>',
  demo: '<rect x="3" y="5" width="18" height="14" rx="2.4"/><path d="m10 9 4 3-4 3z"/>'
};
function icon(name) {
  return '<svg class="ca-icon" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+marks[name]+'</svg>';
}
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const isoExpiry = iso => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul',month:'long',day:'numeric',hour:'numeric',minute:'2-digit'}).format(date);
};
function phoneValue(input) {
  const digits=input.replace(/[\s()-]/g,'').replace(/^\+82(0?)/,'0');
  return /^01[016789]\d{7,8}$/.test(digits) ? digits : '';
}
const studyCover = '<div class="ca-cover" aria-hidden="true"><img src="/classnote-cover.webp" alt="" fetchpriority="high" decoding="async"></div>';

// 휴대폰에 설치한 앱으로 초대를 넘기는 주소. PC에서는 보여 주지 않는다.
function appUrl(token) {
  if(/Android/i.test(navigator.userAgent))return 'intent://join/'+token+'#Intent;scheme=classnote;package=kr.chaenglish.student;end';
  return /iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)?'classnote://join/'+token:'';
}
/** Mount one role at a time. The shell owns role changes, sessions and the demo workspace. */
export function mountAuth(root,{role='student',join='',api,onSuccess,onDemo,onRole,onPending}) {
  const isTeacher=role==='teacher';
  let phase=join&&!isTeacher?'join':'login', details={}, alive=true, generation=0, timer, busy=false, checking=false;
  let displayPhone='', smsCode='', errorText='', keyVisible=false, classes=[], picked='', typedName='';
  // Forget only the local waiting screen when the user chooses another number.
  // The new application replaces its predecessor on the server.
  let suppressRestore=false;
  try { suppressRestore=sessionStorage.getItem('classnote:enroll-paused')==='yes'; } catch {}
  function pauseRestore(value) {
    suppressRestore=value;
    try {
      if(value)sessionStorage.setItem('classnote:enroll-paused','yes');
      else sessionStorage.removeItem('classnote:enroll-paused');
    } catch {}
  }
  function active(g) { return alive && generation===g; }
  function status(text) {
    errorText=text||'';
    const region=root.querySelector('[data-message]');
    if(region)region.textContent=errorText;
  }
  function setBusy(value, caption) {
    busy=value;
    const button=root.querySelector('[data-submit]');
    if(button) {
      button.disabled=value;
      button.textContent=value?caption:button.dataset.idle;
      if(value)button.setAttribute('aria-busy','true');
      else button.removeAttribute('aria-busy');
    }
  }
  const submit = label => '<button class="ca-primary" type="submit" data-submit data-idle="'+label+'">'+label+'</button>';
  const messages = '<p id="ca-message" class="ca-message" data-message role="alert"></p>';
  const changeNumber = '<button type="button" class="ca-textbtn" data-cmd="number">다른 번호로 시작</button>';
  const quickJoin = '<button type="button" class="ca-textbtn" data-cmd="signup">이름과 소속 반으로 가입</button>';
  const haveCode = '<button type="button" class="ca-textbtn" data-cmd="code">가입 코드 입력</button>';
  function render(focus=false) {
    if(!alive)return;
    let title,description,content;
    const help = value=>'<p class="ca-description">'+value+'</p>';
    if(phase==='join') {
      const ready=Boolean(details.name);
      title=ready?escapeHtml(details.name)+' 학생, 반가워요':'초대를 확인하고 있어요';
      description=ready?'아래 버튼을 누르면 가입이 끝나요. 번호나 비밀번호를 입력하지 않아도 돼요.':'잠시만 기다려 주세요.';
      const appLink=ready?appUrl(join):'';
      content='<form data-form="join">'+messages+(ready?submit('바로 시작하기'):'')+'</form>'+
        (appLink?'<div class="ca-change"><a class="ca-textbtn" href="'+appLink+'">설치한 앱에서 열기</a></div>':'')+
        (ready?'<p class="ca-hint">앱이 열리지 않으면 앱에서 내 번호와 가입 코드(<b>'+escapeHtml(details.code)+'</b>)를 입력하세요.</p>':'');
    } else if(phase==='signup') {
      title='처음 오셨네요';
      description='이름과 소속 반만 고르면 가입이 끝나고, 반 수업이 바로 보여요.';
      content='<form data-form="signup"><label class="ca-label" for="ca-name">이름</label><div class="ca-field"><input id="ca-name" type="text" autocomplete="name" maxlength="40" placeholder="본인 이름" aria-describedby="ca-message" required></div>'+
        '<span class="ca-label ca-gap">휴대폰 번호</span><div class="ca-number">'+icon('phone')+'<strong>'+escapeHtml(displayPhone)+'</strong></div>'+
        '<fieldset class="ca-classes"><legend class="ca-label">소속 반</legend>'+classes.map(c=>'<label><input type="radio" name="className" value="'+escapeHtml(c.name)+'" required '+(c.name===picked?'checked':'')+'><span><b>'+escapeHtml(c.name)+'</b><small>'+escapeHtml(c.schedule)+'</small></span></label>').join('')+'</fieldset>'+
        messages+submit('가입하고 시작하기')+'</form><div class="ca-change">'+haveCode+changeNumber+'</div>';
    } else if(phase==='code') {
      title='가입 코드를 입력하세요';
      description='이미 명단에 있는 번호는 선생님께 받은 숫자 6자리로 확인해요. 이 기기에서 한 번만 입력하면 돼요.';
      content='<div class="ca-number">'+icon('phone')+'<strong>'+escapeHtml(displayPhone)+'</strong></div><form data-form="code"><label class="ca-label" for="ca-invite">가입 코드</label><div class="ca-field">'+icon('key')+'<input id="ca-invite" type="text" inputmode="numeric" autocomplete="off" maxlength="6" pattern="[0-9]{6}" placeholder="숫자 6자리" aria-describedby="ca-message" required></div>'+messages+submit('시작하기')+'</form><div class="ca-change"><form data-form="enroll"><button type="submit" class="ca-textbtn">코드가 없어요</button></form>'+quickJoin+changeNumber+'</div>';
    } else if(phase==='pending') {
      const manual=details.method!=='sms';
      title='가입이 완료됐어요';
      description=manual?'내 홈을 바로 열 수 있어요. 선생님께 아래 문구를 보여드리면 이 번호에 등록된 수업과 과제도 연결돼요.':'휴대폰 인증을 마쳤습니다. 내 홈을 바로 열 수 있어요. 선생님이 명단을 확인하면 수업과 과제가 연결돼요.';
      const until=details.expires?isoExpiry(details.expires):'';
      const phrase=manual && details.phrase?'<div class="ca-phrase"><span>기기 확인 문구</span><strong>'+escapeHtml(details.phrase)+'</strong></div>':'';
      content=phrase+'<div class="ca-wait">'+icon('clock')+'<span>확인되면 자동으로 이동합니다.'+(until?'<small>신청 유효 기한 · '+escapeHtml(until)+'</small>':'')+'</span></div>'+
        '<form data-form="home">'+messages+submit('내 홈 열기')+'</form><div class="ca-change"><button class="ca-textbtn" type="button" data-cmd="check">연결 상태 새로고침</button>'+quickJoin+haveCode+changeNumber+'</div>';
    } else if(phase==='unlinked') {
      title='내 계정으로 접속했어요';
      description='내 홈을 바로 열 수 있어요. 선생님이 미리 등록한 수업과 과제를 보려면 기록 연결을 신청하세요.';
      content='<div class="ca-number">'+icon('phone')+'<strong>'+escapeHtml(details.phone)+'</strong></div><form data-form="home">'+messages+submit('내 홈 열기')+'</form><div class="ca-change"><form data-form="enroll"><button type="submit" class="ca-textbtn">수업 기록 연결 신청</button></form>'+quickJoin+haveCode+changeNumber+'</div>';
    } else if(phase==='sms') {
      title='휴대폰 인증'; description='문자로 받은 인증번호를 입력해 주세요.';
      content='<form data-form="verify"><label class="ca-label" for="ca-code">인증번호</label><div class="ca-field">'+icon('key')+'<input id="ca-code" type="text" inputmode="numeric" autocomplete="one-time-code" minlength="4" maxlength="10" pattern="[0-9]{4,10}" placeholder="인증번호" required></div>'+messages+submit('인증하기')+'</form><div class="ca-change">'+changeNumber+'</div>';
    } else if(isTeacher) {
      title='선생님 로그인'; description='차현종 선생님의 접속키로 수업 관리 화면을 여세요.';
      content='<form data-form="teacher"><label class="ca-label" for="ca-key">선생님 접속키</label><div class="ca-field">'+icon('key')+'<input id="ca-key" type="password" name="key" aria-describedby="ca-message" autocomplete="current-password" autocapitalize="none" spellcheck="false" placeholder="접속키 입력" required><button class="ca-eye" type="button" data-cmd="show" aria-label="접속키 표시" aria-pressed="false">'+icon('visible')+'</button></div>'+messages+submit('로그인')+'</form>';
    } else {
      title='학생 로그인'; description='내 휴대폰 번호로 수업 일정과 과제를 확인하세요.';
      content='<form data-form="student"><label class="ca-label" for="ca-phone">학생 휴대폰 번호</label><div class="ca-field">'+icon('phone')+'<input id="ca-phone" name="tel" aria-describedby="ca-hint ca-message" type="tel" inputmode="tel" autocomplete="tel" placeholder="010-0000-0000" maxlength="22" required></div><p id="ca-hint" class="ca-hint">처음이면 다음 화면에서 이름과 소속 반을 골라 가입해요.</p>'+messages+submit('내 번호로 시작')+'</form>';
    }
    const tabs='<nav class="ca-roles" aria-label="로그인 유형"><button type="button" data-role="student" aria-current="'+(!isTeacher?'page':'false')+'">학생</button><button type="button" data-role="teacher" aria-current="'+(isTeacher?'page':'false')+'">선생님</button></nav>';
    root.innerHTML='<div class="ca-page" data-phase="'+phase+'"><div class="ca-frame"><header class="ca-brand"><span class="ca-brand-mark">'+icon('book')+'</span><span class="ca-brand-name" lang="en">Classnote</span><span class="ca-brand-class">차현종 영어</span></header><main class="ca-panel">'+studyCover+'<div class="ca-entry">'+tabs+'<h1 tabindex="-1">'+title+'</h1>'+help(description)+content+'<div class="ca-demo"><button type="button" data-cmd="demo">'+icon('demo')+(isTeacher?'선생님':'학생')+' 화면 체험하기</button></div></div></main></div></div>';
    const phone=root.querySelector('#ca-phone'), code=root.querySelector('#ca-code');
    if(phone)phone.value=displayPhone;
    if(code)code.value=smsCode;
    const person=root.querySelector('#ca-name');
    if(person)person.value=typedName;
    status(errorText);
    if(focus)root.querySelector('h1')?.focus({preventScroll:true});
  }
  function schedulePoll() {
    clearTimeout(timer);
    if(!alive||phase!=='pending'||document.hidden)return;
    timer=setTimeout(()=>checkStatus(false),9000);
  }
  async function accept(result, initial=false) {
    if(!alive)return;
    const g=generation, current=result?.status;
    if(current==='ready'||(!current&&result?.ok===true)) {
      clearTimeout(timer);
      pauseRestore(false);
      await onSuccess();
      return;
    }
    if(current==='pending'||current==='sms'||current==='unlinked') {
      pauseRestore(false);
      const redraw=phase!==current || result.phrase!==details.phrase || details.method!==result.method || details.expires!==result.expires || details.phone!==result.phone;
      phase=current; details=result; errorText='';
      if(redraw)render(!initial);else status('');
      schedulePoll();
      return;
    }
    if(initial && (!current||current==='none'))return;
    if(!active(g))return;
    clearTimeout(timer); phase='login'; details={};
    errorText=current==='denied'?'기기 확인 요청이 거절됐습니다. 입력한 번호를 확인하고 다시 신청해 주세요.':
      current==='expired'?'확인 기한이 지났습니다. 번호를 입력해 다시 신청해 주세요.':
      current==='none'?'진행 중인 신청이 없습니다. 번호를 입력해 다시 신청해 주세요.':'신청 상태를 확인하지 못했습니다. 다시 시도해 주세요.';
    render(true);
  }
  async function checkStatus(manual, initial=false) {
    if(busy||checking||!alive)return;
    checking=true;
    const g=generation;
    if(manual)setBusy(true,'확인 중…');
    try {
      const result=await api('auth/enroll-status',{});
      if(!active(g))return;
      await accept(result,initial);
    } catch(error) {
      if(active(g) && (manual||!initial))status(error.message||'접속 상태를 확인하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      checking=false;
      if(active(g)) {
        if(manual)setBusy(false);
        schedulePoll();
      }
    }
  }
  // 가입 화면에 보일 반을 불러온다. 고를 반이 없으면 예전처럼 가입 코드를 받는다.
  async function openSignup(g) {
    setBusy(true,'확인 중…');
    try {
      const list=(await api('auth/classes',{})).classes;
      if(!active(g))return;
      clearTimeout(timer); classes=list; phase=list.length?'signup':'code'; errorText=list.length?'':'지금 고를 수 있는 반이 없어요. 가입 코드를 입력하거나 선생님께 확인해 주세요.';
      render(true); root.querySelector('#ca-name,#ca-invite')?.focus();
    } catch(error) { if(active(g))status(error.message||'반 목록을 불러오지 못했습니다. 다시 시도해 주세요.'); }
    finally { if(active(g))setBusy(false); }
  }
  async function handleSubmit(event) {
    const form=event.target.closest('[data-form]');
    if(!form)return;
    event.preventDefault();
    if(busy)return;
    const kind=form.dataset.form;
    if(kind==='home') {
      if(!onPending){await checkStatus(true);return;}
      const g=++generation;
      clearTimeout(timer);setBusy(true,'내 홈 여는 중…');
      try {await onPending(details);}
      catch(error){if(active(g))status(error.message||'내 홈을 열지 못했습니다. 다시 시도해 주세요.');}
      finally {if(active(g)){setBusy(false);schedulePoll();}}
      return;
    }
    const g=++generation;
    status('');
    let body;
    if(kind==='student') {
      displayPhone=form.querySelector('input').value.trim();
      const phone=phoneValue(displayPhone);
      if(!phone){status('휴대폰 번호를 다시 확인해 주세요.');form.querySelector('input').focus();return;}
      body={phone};
    }
    if(kind==='enroll')body={phone:phoneValue(phase==='unlinked'?details.phone:displayPhone)};
    if(kind==='teacher')body={key:form.querySelector('input').value};
    if(kind==='join')body={token:join};
    if(kind==='code') {
      const code=form.querySelector('input').value.trim();
      if(!/^\d{6}$/.test(code)){status('가입 코드 6자리를 입력해 주세요.');return;}
      body={phone:phoneValue(displayPhone),code};
    }
    if(kind==='signup') {
      typedName=form.querySelector('#ca-name').value.trim();
      picked=form.querySelector('input[name="className"]:checked')?.value||'';
      if(!typedName||!picked){status(typedName?'소속 반을 골라 주세요.':'이름을 입력해 주세요.');return;}
      body={phone:phoneValue(displayPhone),name:typedName,className:picked};
    }
    if(kind==='verify') {
      smsCode=form.querySelector('input').value.trim();
      body={code:smsCode};
    }
    setBusy(true,'확인 중…');
    try {
      if(kind==='student') {
        let loginResult;
        try {
          loginResult=await api('auth/student',body);
        } catch(error) {
          if(!active(g))return;
          if(error.status!==401 || (error.reason && error.reason!=='ENROLL_REQUIRED'))throw error;
          await openSignup(g);
          return;
        }
        if(active(g))await accept(loginResult);
      } else if(kind==='signup') {
        try {
          const result=await api('auth/signup',body);
          if(active(g))await accept(result);
        } catch(error) {
          if(!active(g))return;
          if(error.reason!=='ALREADY_REGISTERED')throw error;
          phase='code'; errorText=error.message; render(true); root.querySelector('#ca-invite')?.focus();
        }
      } else if(kind==='enroll') {
        const result=await api('auth/enroll',body);
        if(active(g))await accept(result);
      } else if(kind==='join'||kind==='code') {
        const result=await api('auth/join',body);
        if(active(g))await accept(result);
      } else if(kind==='verify') {
        const result=await api('auth/enroll-verify',body);
        if(active(g))await accept(result);
      } else {
        await api('auth/teacher',body);
        if(active(g))await onSuccess();
      }
    } catch(error) {
      if(active(g))status(error.message||'서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.');
    } finally {
      if(active(g))setBusy(false);
    }
  }
  function handleClick(event) {
    const button=event.target.closest('button');
    if(!button||!root.contains(button))return;
    if(button.dataset.role) {
      if(button.dataset.role!==role)onRole(button.dataset.role);
      return;
    }
    if(button.dataset.cmd==='show') {
      keyVisible=!keyVisible;
      const input=root.querySelector('#ca-key'); input.type=keyVisible?'text':'password';
      button.setAttribute('aria-label',keyVisible?'접속키 숨김':'접속키 표시');
      button.setAttribute('aria-pressed',String(keyVisible));
      button.innerHTML=icon(keyVisible?'hidden':'visible');
    }
    if(button.dataset.cmd==='demo')onDemo(role);
    if(button.dataset.cmd==='check'&&!busy)checkStatus(true);
    if(button.dataset.cmd==='code'&&!busy) {
      generation++; clearTimeout(timer); displayPhone=details.phone||displayPhone; phase='code'; errorText=''; render(true); root.querySelector('#ca-invite')?.focus();
    }
    if(button.dataset.cmd==='signup'&&!busy) {
      const g=++generation; clearTimeout(timer); displayPhone=details.phone||displayPhone; status(''); openSignup(g);
    }
    if(button.dataset.cmd==='number') {
      generation++; clearTimeout(timer); busy=false; errorText=''; phase='login'; details={}; displayPhone=''; smsCode='';
      pauseRestore(true);render(true);
    }
  }
  // 여섯 자리를 다 넣으면 버튼을 누르지 않아도 바로 확인한다.
  function handleInput(event){if(event.target.id==='ca-invite'&&/^\d{6}$/.test(event.target.value)&&!busy)event.target.form.requestSubmit();}
  async function checkInvite() {
    const g=generation;
    try {
      const result=await api('auth/join',{token:join,check:true});
      if(!active(g))return;
      details={...result,name:result.name||'차현종 영어'}; render(true);
    } catch(error) {
      if(!active(g))return;
      phase='login'; details={}; errorText=error.message; render(true);
    }
  }
  function onVisible(){if(phase==='pending'&&!document.hidden&&!busy)checkStatus(false);}
  root.addEventListener('submit',handleSubmit);
  root.addEventListener('click',handleClick);
  root.addEventListener('input',handleInput);
  document.addEventListener('visibilitychange',onVisible);
  render();
  if(phase==='join')checkInvite();
  else if(!isTeacher&&!suppressRestore)checkStatus(false,true);
  return {destroy(){
    alive=false; generation++; clearTimeout(timer);
    root.removeEventListener('submit',handleSubmit);
    root.removeEventListener('click',handleClick);
    root.removeEventListener('input',handleInput);
    document.removeEventListener('visibilitychange',onVisible);
  }};
}
