// 답안지 사진을 펴고 칸별로 자르는 계산. 브라우저와 테스트가 함께 쓰며, 화면 요소는 다루지 않는다.
// 흑백 그림은 {data:Uint8Array, width, height}, 종이 좌표는 mm다.
import {PAGE,CORNERS,MIDS,CODE_Y,codeX,sheetCode,validCode,cellBoxes} from './sheet.mjs';

export function toGray(rgba,width,height){
  const data=new Uint8Array(width*height);
  for(let i=0,j=0;i<data.length;i++,j+=4)data[i]=(rgba[j]*77+rgba[j+1]*151+rgba[j+2]*28)>>8;
  return {data,width,height};
}
function shrinkGray(g,long){
  const k=Math.max(g.width,g.height)/long;
  if(k<=1)return {image:g,k:1};
  const w=Math.round(g.width/k),h=Math.round(g.height/k),data=new Uint8Array(w*h);
  for(let y=0;y<h;y++){
    const y0=Math.floor(y*k),y1=Math.max(y0+1,Math.min(g.height,Math.floor((y+1)*k)));
    for(let x=0;x<w;x++){
      const x0=Math.floor(x*k),x1=Math.max(x0+1,Math.min(g.width,Math.floor((x+1)*k)));
      let sum=0;for(let v=y0;v<y1;v++)for(let u=x0;u<x1;u++)sum+=g.data[v*g.width+u];
      data[y*w+x]=sum/((y1-y0)*(x1-x0));
    }
  }
  return {image:{data,width:w,height:h},k};
}
export function sample(g,x,y){
  x=Math.max(0,Math.min(g.width-1.001,x));y=Math.max(0,Math.min(g.height-1.001,y));
  const x0=x|0,y0=y|0,fx=x-x0,fy=y-y0,i=y0*g.width+x0,d=g.data;
  return (d[i]*(1-fx)+d[i+1]*fx)*(1-fy)+(d[i+g.width]*(1-fx)+d[i+g.width+1]*fx)*fy;
}

/** 네 점 대응으로 투영 변환을 구한다. from[i] → to[i] */
export function homography(from,to){
  const m=[];
  for(let i=0;i<4;i++){
    const [x,y]=from[i],[u,v]=to[i];
    m.push([x,y,1,0,0,0,-u*x,-u*y,u],[0,0,0,x,y,1,-v*x,-v*y,v]);
  }
  for(let c=0;c<8;c++){
    let p=c;for(let r=c+1;r<8;r++)if(Math.abs(m[r][c])>Math.abs(m[p][c]))p=r;
    if(Math.abs(m[p][c])<1e-9)return null;
    [m[c],m[p]]=[m[p],m[c]];
    for(let r=0;r<8;r++)if(r!==c){const f=m[r][c]/m[c][c];for(let k=c;k<9;k++)m[r][k]-=f*m[c][k];}
  }
  const h=m.map((row,i)=>row[8]/row[i]);
  return (x,y)=>{const w=h[6]*x+h[7]*y+1;return [(h[0]*x+h[1]*y+h[2])/w,(h[3]*x+h[4]*y+h[5])/w];};
}

// 주변보다 어두운 덩어리 가운데 속이 찬 정사각형만 고른다. 그림자가 져도 주변 평균과 비교하므로 찾을 수 있다.
function squares(g){
  const {data,width:w,height:h}=g,long=Math.max(w,h),r=Math.round(long/14);
  const sum=new Float64Array((w+1)*(h+1));
  for(let y=0;y<h;y++){let row=0;for(let x=0;x<w;x++){row+=data[y*w+x];sum[(y+1)*(w+1)+x+1]=sum[y*(w+1)+x+1]+row;}}
  const dark=new Uint8Array(w*h);
  for(let y=0;y<h;y++){
    const y0=Math.max(0,y-r),y1=Math.min(h,y+r+1);
    for(let x=0;x<w;x++){
      const x0=Math.max(0,x-r),x1=Math.min(w,x+r+1);
      const mean=(sum[y1*(w+1)+x1]-sum[y0*(w+1)+x1]-sum[y1*(w+1)+x0]+sum[y0*(w+1)+x0])/((y1-y0)*(x1-x0));
      if(data[y*w+x]<mean*.7)dark[y*w+x]=1;
    }
  }
  const found=[],stack=new Int32Array(w*h),min=(long*.006)**2,max=(long*.045)**2;
  for(let s=0;s<dark.length;s++){
    if(!dark[s])continue;
    let top=0,n=0,sx=0,sy=0,xx=0,yy=0,xy=0;
    stack[top++]=s;dark[s]=0;
    while(top){
      const p=stack[--top],x=p%w,y=(p-x)/w;
      n++;sx+=x;sy+=y;xx+=x*x;yy+=y*y;xy+=x*y;
      if(x&&dark[p-1]){dark[p-1]=0;stack[top++]=p-1;}
      if(x<w-1&&dark[p+1]){dark[p+1]=0;stack[top++]=p+1;}
      if(y&&dark[p-w]){dark[p-w]=0;stack[top++]=p-w;}
      if(y<h-1&&dark[p+w]){dark[p+w]=0;stack[top++]=p+w;}
    }
    if(n<min||n>max)continue;
    const cx=sx/n,cy=sy/n,a=xx/n-cx*cx+1/12,b=yy/n-cy*cy+1/12,c=xy/n-cx*cy,mid=(a+b)/2,d=Math.hypot((a-b)/2,c);
    const fill=n/(12*Math.sqrt(Math.max(1e-6,a*b-c*c)));
    if((mid-d)/(mid+d)>.3&&fill>.84&&fill<1.1)found.push({x:cx+.5,y:cy+.5,n,fill});
  }
  return found;
}
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
// 네 점을 화면에서 시계 방향으로 늘어놓고, A4로 볼 수 있는 모양이면 돌려준다.
function quad(pts){
  const cx=pts.reduce((n,p)=>n+p[0],0)/4,cy=pts.reduce((n,p)=>n+p[1],0)/4;
  const q=[...pts].sort((a,b)=>Math.atan2(a[1]-cy,a[0]-cx)-Math.atan2(b[1]-cy,b[0]-cx));
  for(let i=0;i<4;i++)if(cross(q[i],q[(i+1)%4],q[(i+2)%4])<=0)return null;
  const [a,b,c,d]=q.map((p,i)=>dist(p,q[(i+1)%4]));
  if(Math.min(a,c)/Math.max(a,c)<.55||Math.min(b,d)/Math.max(b,d)<.55)return null;
  const ratio=(a+c)/(b+d),shape=Math.max(ratio,1/ratio);
  if(shape<1.05||shape>2.1)return null;
  let area=0;for(let i=0;i<4;i++)area+=q[i][0]*q[(i+1)%4][1]-q[(i+1)%4][0]*q[i][1];
  return {q,area:area/2};
}
// 가장자리 가운데 표시가 예상 자리에서 벗어난 만큼 종이가 휜 것으로 보고 안쪽 좌표를 옮긴다.
function bend(map,marks){
  const px=dist(map(100,148),map(110,148))/10,off=MIDS.map(([x,y])=>{
    const at=map(x,y),back=[map(x+1,y),map(x,y+1)];
    const near=marks.filter(m=>m.n>9*px*px*.8&&m.n<25*px*px*1.3&&dist([m.x,m.y],at)<6*px).sort((a,b)=>dist([a.x,a.y],at)-dist([b.x,b.y],at))[0];
    if(!near)return [0,0,0];
    const dx=near.x-at[0],dy=near.y-at[1],a=back[0][0]-at[0],b=back[1][0]-at[0],c=back[0][1]-at[1],d=back[1][1]-at[1],det=a*d-b*c;
    return [(dx*d-dy*b)/det,(dy*a-dx*c)/det,1];
  });
  const [T,R,B,L]=off;
  return {found:off.filter(o=>o[2]).length,map:(x,y)=>{
    const s=(x-7.5)/195,t=(y-7.5)/281,bx=4*s*(1-s),by=4*t*(1-t);
    return map(x+by*((1-s)*L[0]+s*R[0])+bx*((1-t)*T[0]+t*B[0]),y+by*((1-s)*L[1]+s*R[1])+bx*((1-t)*T[1]+t*B[1]));
  }};
}
function readCode(g,map){
  const at=(x,y)=>{let n=0;for(const dx of [-.6,0,.6])for(const dy of [-.6,0,.6])n+=sample(g,...map(x+dx,y+dy));return n/9;};
  const black=Math.min(...CORNERS.map(([x,y])=>at(x,y)));
  return Array.from({length:24},(_,i)=>{const x=codeX(i),white=Math.max(at(x,CODE_Y-3.6),at(x,CODE_Y+3.2));return at(x,CODE_Y)<(black+white)/2?1:0;});
}

/**
 * 사진에서 답안지를 찾는다. book={id,stage,questions}
 * → {status:'ok', page, map(mm→사진 px), ppm(1mm의 px)} | {status:'foreign'} | {status:'nocode', map, ppm} | {status:'none'}
 */
export function locateSheet(gray,book,pages){
  const {image,k}=shrinkGray(gray,1500),marks=squares(image);
  const pool=[...marks].sort((a,b)=>b.n-a.n).slice(0,26),quads=[];
  for(let a=0;a<pool.length;a++)for(let b=a+1;b<pool.length;b++)for(let c=b+1;c<pool.length;c++)for(let d=c+1;d<pool.length;d++){
    if(pool[d].n<pool[a].n*.28)break;
    const q=quad([pool[a],pool[b],pool[c],pool[d]].map(m=>[m.x,m.y]));
    if(q)quads.push({...q,size:pool[a].n+pool[b].n+pool[c].n+pool[d].n});
  }
  // 표시 크기와 표시 사이 거리의 비율이 답안지와 맞아야 한다(25mm² ×4 / 195×281mm²).
  const likely=quads.filter(q=>{const r=q.size/q.area/(100/(195*281));return r>.6&&r<1.5;}).sort((a,b)=>b.area-a.area).slice(0,60);
  const wanted=Array.from({length:pages},(_,i)=>sheetCode(book,i+1));
  let foreign=false,plain=null;
  for(const {q} of likely)for(let turn=0;turn<4;turn++){
    const corners=[0,1,2,3].map(i=>q[(i+turn)%4]),flat=homography(CORNERS,corners);
    if(!flat)continue;
    // 세로로 긴 종이이므로 위쪽 변이 옆변보다 확실히 길면 돌아간 것이다.
    if(dist(corners[0],corners[1])>dist(corners[1],corners[2])*1.15)continue;
    const curved=bend(flat,marks),code=readCode(image,curved.map);
    const scale=map=>(x,y)=>{const p=map(x,y);return [p[0]*k,p[1]*k];};
    const found={map:scale(curved.map),ppm:dist(flat(60,148),flat(150,148))/90*k,mids:curved.found};
    const page=wanted.findIndex(w=>w.reduce((n,b,i)=>n+(b!==code[i]),0)<=1);
    if(page>=0)return {status:'ok',page:page+1,...found};
    if(validCode(code)&&curved.found>=3)foreign=true;
    if(!plain&&curved.found>=3)plain=found;
  }
  return foreign?{status:'foreign'}:plain?{status:'nocode',...plain}:{status:'none'};
}

/** 종이 밝기 지도. 8mm 칸마다 밝은 쪽 값을 잡아 그림자와 조명 차이를 나눠 없앤다. */
function paper(gray,map){
  const nx=26,ny=37,white=new Float32Array(nx*ny);
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
    const v=[];for(let b=0;b<8;b++)for(let a=0;a<8;a++)v.push(sample(gray,...map(i*8+a+.5,j*8+b+.5)));
    white[j*nx+i]=v.sort((a,b)=>a-b)[54];
  }
  return {white,at(x,y){
    x=Math.max(0,Math.min(nx-1.001,x/8-.5));y=Math.max(0,Math.min(ny-1.001,y/8-.5));
    const i=x|0,j=y|0,fx=x-i,fy=y-j,k=j*nx+i;
    return (white[k]*(1-fx)+white[k+1]*fx)*(1-fy)+(white[k+nx]*(1-fx)+white[k+nx+1]*fx)*fy;
  }};
}
/** 모서리 표시의 경계가 번진 폭(mm). 글씨 획이 0.5mm 안팎이라 이 값이 크면 글씨도 뭉개진다. */
function edgeWidth(gray,map){
  const widths=[];
  for(const [cx,cy] of CORNERS){
    const list=[];
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]])for(const side of [-1,0,1]){
      const line=Array.from({length:41},(_,i)=>{const d=.9+i*.08;return sample(gray,...map(cx+dx*d+dy*side,cy+dy*d+dx*side));});
      const lo=Math.min(...line.slice(0,8)),hi=Math.max(...line.slice(-8));
      if(hi-lo<30)continue;
      const cross=t=>{const v=lo+(hi-lo)*t;return line.findIndex(p=>p>v);};
      const a=cross(.2),b=cross(.8);
      if(a>=0&&b>=a)list.push((b-a+1)*.08);
    }
    if(list.length)widths.push(list.sort((a,b)=>a-b)[list.length>>1]);
  }
  return widths.length?Math.max(...widths):9;
}
/** 다시 찍어야 하는 이유. 빈 배열이면 읽기에 충분하다. */
export function inspect(gray,found){
  const sheet=paper(gray,found.map),inner=[...sheet.white].filter((_,k)=>{const i=k%26,j=(k-i)/26;return i>1&&i<24&&j>1&&j<35;}).sort((a,b)=>a-b);
  const dark=inner[Math.floor(inner.length*.03)],bright=inner[Math.floor(inner.length*.9)],edge=edgeWidth(gray,found.map),problems=[];
  if(found.ppm<5)problems.push('far');
  if(edge>.8)problems.push('blur');
  if(bright<75)problems.push('dark');
  else if(dark<bright*.45)problems.push('shadow');
  return {problems,edge,ppm:found.ppm,shade:dark/bright,bright};
}

function render(gray,map,sheet,box,ppm){
  const width=Math.round(box.w*ppm),height=Math.round(box.h*ppm),data=new Uint8Array(width*height);
  // 투영은 좁은 구간에서 거의 직선이므로 2mm마다 정확히 계산하고 그 사이는 잇는다.
  const step=Math.max(4,Math.round(ppm*2));
  for(let y=0;y<height;y++){
    const my=box.y+(y+.5)/ppm;
    for(let x0=0;x0<width;x0+=step){
      const x1=Math.min(width,x0+step),ma=box.x+(x0+.5)/ppm,mb=box.x+(x1+.5)/ppm,a=map(ma,my),b=map(mb,my),wa=sheet.at(ma,my),wb=sheet.at(mb,my);
      for(let x=x0;x<x1;x++){
        const t=(x-x0)/(x1-x0),v=sample(gray,a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t)/Math.max(20,wa+(wb-wa)*t);
        data[y*width+x]=Math.min(255,v*245);
      }
    }
  }
  return {data,width,height};
}
/** 펴서 밝기를 고른 쪽 전체와, 확대한 칸별 그림. 글씨가 줄 밖으로 나가는 것을 생각해 칸보다 조금 넓게 자른다. */
export function flatten(gray,found,book,boxes=cellBoxes(book.questions)){
  const sheet=paper(gray,found.map),page=render(gray,found.map,sheet,{x:0,y:0,w:PAGE.w,h:PAGE.h},6.6);
  if(!found.page)return {page,cells:[]};
  const ppm=Math.max(10,Math.min(14,found.ppm*1.1));
  const cells=boxes.filter(b=>b.page===found.page).map(b=>({key:b.key,...render(gray,found.map,sheet,{x:b.x-2,y:b.y-1.2,w:b.w+5,h:b.h+3.4},ppm)}));
  return {page,cells};
}
