// 표 몇 장을 담은 .xlsx 파일을 만든다. 외부 라이브러리 없이 압축하지 않은 ZIP과 최소한의 XML만 쓴다.
// 글자는 모두 inlineStr로 넣어서 학생이 '='로 시작하는 답을 써도 수식으로 실행되지 않는다.
const text=new TextEncoder();
const TABLE=Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=TABLE[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
const xml=v=>String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
export function columnName(n){let s='';for(n++;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;}

function zip(files){
  const parts=[],index=[];let offset=0;
  const push=(list,size,...fields)=>{const out=new Uint8Array(size),view=new DataView(out.buffer);let at=0;for(const [bytes,value] of fields){if(bytes===2)view.setUint16(at,value,true);else view.setUint32(at,value,true);at+=bytes;}list.push(out);return size;};
  for(const [name,body] of files){
    const path=text.encode(name),data=text.encode(body),crc=crc32(data),start=offset;
    // 2048 = UTF-8 이름, 33 = 1980-01-01(날짜 없음)
    offset+=push(parts,30,[4,0x04034b50],[2,20],[2,2048],[2,0],[2,0],[2,33],[4,crc],[4,data.length],[4,data.length],[2,path.length],[2,0])+path.length+data.length;
    parts.push(path,data);
    push(index,46,[4,0x02014b50],[2,20],[2,20],[2,2048],[2,0],[2,0],[2,33],[4,crc],[4,data.length],[4,data.length],[2,path.length],[2,0],[2,0],[2,0],[2,0],[4,0],[4,start]);
    index.push(path);
  }
  const size=index.reduce((n,b)=>n+b.length,0),end=[];
  push(end,22,[4,0x06054b50],[2,0],[2,0],[2,files.length],[2,files.length],[4,size],[4,offset],[2,0]);
  const all=[...parts,...index,...end],out=new Uint8Array(all.reduce((n,b)=>n+b.length,0));
  let at=0;for(const b of all){out.set(b,at);at+=b.length;}
  return out;
}
function sheetXML({rows,widths=[]}){
  const cell=(v,r,c)=>{
    if(v===null||v===undefined||v==='')return '';
    const at=' r="'+columnName(c)+(r+1)+'"'+(r?'':' s="1"');
    return typeof v==='number'?'<c'+at+'><v>'+v+'</v></c>':'<c'+at+' t="inlineStr"><is><t xml:space="preserve">'+xml(String(v).slice(0,32000))+'</t></is></c>';
  };
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>'+
    (widths.length?'<cols>'+widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('')+'</cols>':'')+
    '<sheetData>'+rows.map((row,r)=>'<row r="'+(r+1)+'">'+row.map((v,c)=>cell(v,r,c)).join('')+'</row>').join('')+'</sheetData></worksheet>';
}
/** sheets = [{name, rows:[[값]], widths}]. 첫 줄은 제목 줄로 굵게 하고 고정한다. → Uint8Array */
export function makeXlsx(sheets){
  const main='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships',head='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const type=name=>'application/vnd.openxmlformats-officedocument.spreadsheetml.'+name+'+xml';
  return zip([
    ['[Content_Types].xml',head+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="'+type('sheet.main')+'"/><Override PartName="/xl/styles.xml" ContentType="'+type('styles')+'"/>'+sheets.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="'+type('worksheet')+'"/>').join('')+'</Types>'],
    ['_rels/.rels',head+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml',head+'<workbook xmlns="'+main+'" xmlns:r="'+rel+'"><sheets>'+sheets.map((s,i)=>'<sheet name="'+xml(s.name.replace(/[\\/?*[\]:]/g,' ').slice(0,31))+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels',head+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+sheets.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'<Relationship Id="rId'+(sheets.length+1)+'" Type="'+rel+'/styles" Target="styles.xml"/></Relationships>'],
    ['xl/styles.xml',head+'<styleSheet xmlns="'+main+'"><fonts count="2"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
    ...sheets.map((s,i)=>['xl/worksheets/sheet'+(i+1)+'.xml',sheetXML(s)]),
  ]);
}
