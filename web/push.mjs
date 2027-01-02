// 닫힌 휴대폰으로 받는 제출 알림. 앱 안의 선생님 화면에서만 켤 수 있고, 휴대폰 쪽은 앱이 넣어 주는 window.cnPush가 맡는다.
//   cnPush.platform() → 'android' | 'ios'
//   cnPush.request(ask) → 잠시 뒤 window.onCnPush({state:'ok'|'unset'|'denied'|'unavailable', token}) 호출. ask가 참이면 권한 창을 띄운다.
//   cnPush.forget() → 이 휴대폰의 알림 등록을 지운다.
const KEY='cn-push';
const choice=value=>{try{if(value!==undefined)localStorage.setItem(KEY,value);return localStorage.getItem(KEY);}catch{return null;}};

export function createPush({api,demo}){
  const native=!demo&&window.cnPush||null,platform=native?String(native.platform()):'';
  const push={native:Boolean(native),platform,status:null,token:'',
    /** 이 휴대폰에서 켜 둔 상태인지 */
    get on(){return Boolean(native)&&choice()==='1';},
    /** 처음 한 번 물어볼지: 서버 준비가 끝났고 아직 고르지 않았을 때 */
    get offer(){return Boolean(native)&&choice()===null&&Boolean(push.status?.ready[platform]);},
    later(){choice('0');},
    async load(){
      if(demo)return;
      push.status=await api('push/status',{});
      // 휴대폰의 토큰은 바뀔 수 있어서 화면을 열 때마다 다시 알려 준다.
      if(push.on){const r=await ask(false);if(r.state==='ok')await register(r.token);}
    },
    async enable(){
      const r=await ask(true);
      if(r.state==='denied')throw new Error('휴대폰 설정 → 앱 → 차현종 영어에서 알림을 허용한 뒤 다시 눌러 주세요.');
      if(r.state!=='ok')throw new Error('이 휴대폰에서 알림을 준비하지 못했습니다. 앱을 최신 버전으로 업데이트해 주세요.');
      await register(r.token);choice('1');
    },
    async disable(){
      const r=push.token?{token:push.token}:await ask(false);
      if(r.token)push.status=await api('push/off',{token:r.token});
      push.token='';choice('0');native.forget();
    },
    async test(){await api('push/test',{token:push.token});},
    async clearAll(){push.status=await api('push/off',{all:true});push.token='';if(native){choice('0');native.forget();}},
  };
  async function register(token){push.status=await api('push/on',{platform,token});push.token=token;}
  function ask(permission){
    return new Promise(done=>{
      // 권한 창은 선생님이 답할 때까지 기다리고, 조용히 묻는 경우는 오래 기다리지 않는다.
      const timer=setTimeout(()=>finish({state:'unavailable'}),permission?90000:15000);
      const finish=r=>{clearTimeout(timer);window.onCnPush=null;done(r||{state:'unavailable'});};
      window.onCnPush=finish;
      try{native.request(permission);}catch{finish(null);}
    });
  }
  return push;
}
