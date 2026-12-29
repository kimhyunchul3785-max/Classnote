import test from 'node:test';
import assert from 'node:assert/strict';
import {library} from '../server/workbooks/index.mjs';
import {publicBook} from '../lib/workbook.mjs';
import {CORNERS,MIDS,CODE_Y,codeX,sheetCode,validCode,cellBoxes,PAGE} from '../lib/sheet.mjs';
import {homography,locateSheet,inspect,flatten} from '../lib/photo.mjs';

const book=publicBook(library.week1,{workbook:{stage:'main'}}),K=6;
// 답안지 한 쪽을 그린다. 칸마다 고유한 자리에 점을 찍어, 잘라 낸 그림에 그 칸이 들어 있는지 확인한다.
function sheet(page,of=book){
  const width=PAGE.w*K,height=PAGE.h*K,data=new Uint8Array(width*height).fill(235);
  const rect=(x,y,w,h,v=15)=>{for(let b=Math.round(y*K);b<Math.round((y+h)*K);b++)data.fill(v,b*width+Math.round(x*K),b*width+Math.round((x+w)*K));};
  for(const [x,y] of CORNERS)rect(x-2.5,y-2.5,5,5);
  for(const [x,y] of MIDS)rect(x-2,y-2,4,4);
  sheetCode(of,page).forEach((on,i)=>on&&rect(codeX(i)-1.5,CODE_Y-1.5,3,3));
  for(const b of cellBoxes(of.questions).filter(b=>b.page===page)){rect(b.x,b.y+b.h-.2,b.w,.2,120);rect(b.x+10,b.y+b.h/2-1.3,30,1.2,40);}
  return {data,width,height};
}
/** corners: 종이 네 귀퉁이가 찍히는 자리(왼쪽 위부터 시계 방향). light(x,y)는 밝기 배율. */
function photo(img,corners,{width=1500,height=2000,light=()=>1,blur=0}={}){
  const inv=homography(corners,[[0,0],[PAGE.w,0],[PAGE.w,PAGE.h],[0,PAGE.h]]);
  let data=new Uint8Array(width*height);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const [u,v]=inv(x,y),on=u>=0&&v>=0&&u<PAGE.w&&v<PAGE.h;
    data[y*width+x]=(on?img.data[Math.floor(v*K)*img.width+Math.floor(u*K)]:90)*light(x/width,y/height);
  }
  for(let n=0;n<blur;n++){const old=data;data=old.slice();for(let y=4;y<height-4;y++)for(let x=4;x<width-4;x++){const i=y*width+x;data[i]=(old[i]+old[i-4]+old[i+4]+old[i-4*width]+old[i+4*width])/5;}}
  return {data,width,height};
}
const tilted=[[130,150],[1390,90],[1430,1900],[70,1850]],turned=[[1900,130],[1960,1400],[110,1430],[80,90]];

test('the printed code names the page and the sheet',()=>{
  const codes=[sheetCode(book,1),sheetCode(book,2),sheetCode({...book,stage:'extra'},1),sheetCode({...book,questions:book.questions.slice(1)},1)];
  assert.equal(new Set(codes.map(String)).size,4);
  for(const c of codes){assert.equal(c.length,24);assert.ok(validCode(c));}
  assert.ok(!validCode(Array(24).fill(0)));
});
test('a tilted or sideways photo is straightened and every cell lands in its own crop',()=>{
  for(const [page,corners,size] of [[1,tilted,{}],[2,turned,{width:2000,height:1500}]]){
    const gray=photo(sheet(page),corners,size),found=locateSheet(gray,book,2);
    assert.deepEqual([found.status,found.page],['ok',page]);assert.deepEqual(inspect(gray,found).problems,[]);
    const truth=homography([[0,0],[PAGE.w,0],[PAGE.w,PAGE.h],[0,PAGE.h]],corners),{cells}=flatten(gray,found,book),boxes=cellBoxes(book.questions).filter(b=>b.page===page);
    assert.deepEqual(cells.map(c=>c.key),boxes.map(b=>b.key));
    for(const [i,b] of boxes.entries()){
      const a=found.map(b.x,b.y),e=truth(b.x,b.y);assert.ok(Math.hypot(a[0]-e[0],a[1]-e[1])/found.ppm<.8,b.key);
      const c=cells[i],k=c.width/(b.w+5),at=(x,y)=>c.data[Math.round(y*k)*c.width+Math.round(x*k)];
      assert.ok(Math.min(...[-.4,0,.4].map(d=>at(27,1.2+b.h/2-.7+d)))<120,b.key);assert.ok(at(60,1.2+b.h/2)>200,b.key);
    }
  }
});
test('blur, heavy shadow, darkness and distance ask for a retake',()=>{
  const img=sheet(1),problems=(corners,o)=>{const gray=photo(img,corners,o),f=locateSheet(gray,book,2);assert.equal(f.status,'ok');return inspect(gray,f).problems;};
  assert.deepEqual(problems(tilted,{blur:4}),['blur']);
  assert.deepEqual(problems(tilted,{light:x=>x>.55?.3:1}),['shadow']);
  assert.deepEqual(problems(tilted,{light:()=>.25}),['dark']);
  assert.ok(problems([[400,500],[1100,500],[1100,1487],[400,1487]]).includes('far'));
});
test('a covered corner, a blank photo and another sheet are not read as this sheet',()=>{
  const half=[[130,150],[1390,90],[1430,2300],[70,2250]];
  assert.equal(locateSheet(photo(sheet(1),half),book,2).status,'none');
  assert.equal(locateSheet({data:new Uint8Array(600*800).fill(200),width:600,height:800},book,2).status,'none');
  const other={...book,stage:'extra',questions:book.questions.slice(0,20)};
  assert.equal(locateSheet(photo(sheet(1,other),tilted),book,2).status,'foreign');
});
