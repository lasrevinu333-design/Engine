'use strict';
importScripts('./vendor/xlsx-0.20.3.full.min.js');

const MAX_MEMBER = 4 * 1024 * 1024;
const MAX_EXPANDED = 12 * 1024 * 1024;

// SheetJS inflates the complete package before it reports sheet visibility.
// Validate all entries, including hidden reference data, before giving it bytes.
async function checkWorkbookArchive(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = pos => view.getUint16(pos, true);
  const u32 = pos => view.getUint32(pos, true);
  const invalid = () => new Error('Unsupported workbook archive. Save a standard XLSX file or use CSV.');
  const tooLarge = () => new Error('Workbook exceeds the local expansion limit. Remove large reference sheets or use CSV.');
  let end = bytes.length - 22;
  const earliest = Math.max(0, end - 65535);
  while (end >= earliest && !(u32(end) === 0x06054b50 && end + 22 + u16(end + 20) === bytes.length)) end--;
  if (end < earliest || u16(end+4) || u16(end+6)) throw invalid();
  const count = u16(end+10), directory = u32(end+16);
  if (!count || count > 512 || count !== u16(end+8) || directory + u32(end+12) !== end) throw invalid();
  const entries = [];
  let pos = directory, total = 0;
  for (let i=0; i<count; i++) {
    if (pos+46>end || u32(pos)!==0x02014b50) throw invalid();
    const flags=u16(pos+8), method=u16(pos+10), packed=u32(pos+20), expanded=u32(pos+24);
    const nameLength=u16(pos+28), local=u32(pos+42);
    if ((flags & ~0x080e) || ![0,8].includes(method) || u16(pos+34) || local+30>directory || u32(local)!==0x04034b50) throw invalid();
    if (expanded>MAX_MEMBER || (total+=expanded)>MAX_EXPANDED) throw tooLarge();
    if (flags!==u16(local+6) || method!==u16(local+8) || nameLength!==u16(local+26) || (method===0 && expanded!==packed)) throw invalid();
    if (!(flags&8) && (u32(local+18)!==packed || u32(local+22)!==expanded)) throw invalid();
    const from=local+30+nameLength+u16(local+28), to=from+packed;
    if (to>directory || pos+46+nameLength>end) throw invalid();
    for(let n=0;n<nameLength;n++) if(bytes[pos+46+n]!==bytes[local+30+n]) throw invalid();
    let next=to;
    if(flags&8){
      if(next+4<=directory && u32(next)===0x08074b50)next+=4;
      if(next+12>directory || u32(next)!==u32(pos+16) || u32(next+4)!==packed || u32(next+8)!==expanded)throw invalid();
      next+=12;
    }
    entries.push({local,from,to,next,method,expanded});
    pos+=46+nameLength+u16(pos+30)+u16(pos+32);
  }
  if(pos!==end)throw invalid();
  entries.sort((a,b)=>a.local-b.local);
  let next=0;
  for(const entry of entries){
    if(entry.local!==next)throw invalid();
    next=entry.next;
    if(entry.method!==8)continue;
    const reader=new Blob([bytes.subarray(entry.from,entry.to)]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    let actual=0;
    try {
      for(;;){
        const {value,done}=await reader.read();
        if(done)break;
        actual+=value.byteLength;
        if(actual>entry.expanded){await reader.cancel();throw tooLarge();}
      }
    } finally {reader.releaseLock();}
    if(actual!==entry.expanded)throw invalid();
  }
  if(next!==directory)throw invalid();
}

async function readImportRows(file) {
  if(file.size>10*1024*1024)throw new Error('Choose a spreadsheet smaller than 10 MiB.');
  if (file.name.toLowerCase().endsWith('.csv')) {
    if(file.size>MAX_MEMBER)throw new Error('CSV exceeds the local import size limit.');
    return parseCsvRows(await file.text());
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const zipped = bytes[0]===0x50 && bytes[1]===0x4b && bytes[2]===0x03 && bytes[3]===0x04;
  const binaryXls = [0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1].every((byte,index)=>bytes[index]===byte);
  if (!zipped && !binaryXls) throw new Error('Save this file as an Excel workbook or CSV. Visibility cannot be verified in this format.');
  if (zipped) await checkWorkbookArchive(bytes);
  else if (bytes.length>MAX_MEMBER)throw new Error('Excel file exceeds the local import size limit.');
  const workbook = XLSX.read(bytes, { type: 'array', cellNF:true, cellStyles:true });
  if ((zipped && workbook.bookType!=='xlsx') || !Array.isArray(workbook.Workbook?.Sheets)) {
    throw new Error('Save this file as an Excel workbook or CSV. Worksheet visibility is unavailable.');
  }
  const date1904 = Boolean(workbook.Workbook?.WBProps?.date1904 || workbook.opts?.Date1904);
  const rows = [];let scannedCells=0;
  const sheetMetadata = new Map((workbook.Workbook?.Sheets || []).map(entry => [entry.name, entry]));
  for (const sheetName of workbook.SheetNames) {
    const metadata=sheetMetadata.get(sheetName);
    if (!metadata || ![0,1,2].includes(metadata.Hidden)) throw new Error('Worksheet visibility is unavailable.');
    if (metadata.Hidden !== 0) continue;
    const sheet = workbook.Sheets[sheetName];
    if(!sheet['!ref']){
      if(Object.keys(sheet).some(key=>key[0]!=='!'))throw new Error(`Used range does not cover the data in ${sheetName}. Re-save the workbook before importing.`);
      continue;
    }
    const range=XLSX.utils.decode_range(sheet['!ref']);
    const cells=(range.e.r-range.s.r+1)*(range.e.c-range.s.c+1);
    if(!Number.isSafeInteger(cells)||cells<1||cells>40000-scannedCells)throw new Error('Spreadsheet used range is too large. Remove unused rows and columns or import smaller sections.');
    for (const address in sheet) {
      if (address[0]==='!') continue;
      const position=XLSX.utils.decode_cell(address);
      if (position.r<range.s.r || position.c<range.s.c || position.r>range.e.r || position.c>range.e.c) {
        throw new Error(`Used range does not cover cell ${address} in ${sheetName}. Re-save the workbook before importing.`);
      }
    }
    scannedCells+=cells;
    const cellAt=(r,c)=>sheet[XLSX.utils.encode_cell({r,c})];
    if (sheet['!rows']?.[range.s.r]?.hidden) continue;
    const columns=[];
    for(let c=range.s.c;c<=range.e.c;c++){
      if(sheet['!cols']?.[c]?.hidden)continue;
      const header=eventImportField(cellAt(range.s.r,c)?.v);
      if(header)columns.push({column:c,header});
    }
    if(new Set(columns.map(({header})=>header.toLowerCase())).size!==columns.length)throw new Error(`Duplicate event fields in ${sheetName}.`);
    if(!columns.length)continue;
    for(let r=range.s.r+1;r<=range.e.r;r++){
      if(sheet['!rows']?.[r]?.hidden)continue;
      const row={};
      for(const {column,header} of columns){
        const cell=cellAt(r,column);
        if (cell?.f && (!['n','s','d'].includes(cell.t) || cell.v==null || cell.v==='')) {
          throw new Error(`Recalculate and save the formula in ${sheetName}, cell ${XLSX.utils.encode_cell({r,c:column})}, before importing.`);
        }
        let value=cell?.t==='z'?'':cell?.v??'';
        if(cell?.t==='n'&&XLSX.SSF.is_date(cell.z||'')){
          const parts=XLSX.SSF.parse_date_code(value,{date1904});
          const timeField=/time|^ends$/i.test(header);
          if(!parts || (!timeField && (parts.y<1 || parts.d<1 || (parts.y===1900&&parts.m===2&&parts.d===29)))) {
            throw new Error(`Invalid Excel date at ${sheetName} row ${r+1}.`);
          }
          const pad=n=>String(n).padStart(2,'0');
          if(timeField)value=`${pad(parts.H)}:${pad(parts.M)}:${pad(parts.S)}`;
          else if(/date/i.test(header))value=`${parts.y}-${pad(parts.m)}-${pad(parts.d)}`;
          else value=XLSX.utils.format_cell(cell);
        }else if(cell?.t==='e')throw new Error(`Spreadsheet error at ${sheetName} row ${r+1}.`);
        row[header]=value;
      }
      const source=spreadsheetRowText(row);
      if(source.text){if(rows.length>=200)throw new Error('Import at most 200 event rows at a time.');rows.push({...source,source_row:r+1,sheet_name:sheetName});}
    }
  }
  return rows;
}
function parseCsvRows(text) {
  const records=[];let cells=[],value='',quoted=false,closed=false,line=1,startLine=1;
  const input=String(text??'').replace(/^\uFEFF/,'');
  let scannedCells=0;
  const finishCell=()=>{if(++scannedCells>40000)throw new Error('CSV has too many cells.');cells.push(value);value='';closed=false;};
  const finishRecord=()=>{finishCell();if(cells.some(v=>v.trim())){if(records.length>=201)throw new Error('Import at most 200 event rows at a time.');records.push({cells,line:startLine});}cells=[];startLine=line+1;};
  for(let i=0;i<input.length;i++){
    const ch=input[i];
    if(quoted){
      if(ch==='"'){if(input[i+1]==='"'){value+='"';i++;}else{quoted=false;closed=true;}}
      else{value+=ch;if(ch==='\n')line++;}
      continue;
    }
    if(ch==='"'){if(value||closed)throw new Error(`Invalid CSV quote at line ${line}.`);quoted=true;continue;}
    if(ch===','){finishCell();continue;}
    if(ch==='\r'||ch==='\n'){if(ch==='\r'&&input[i+1]==='\n')i++;finishRecord();line++;continue;}
    if(closed)throw new Error(`Unexpected text after CSV quote at line ${line}.`);
    value+=ch;
  }
  if(quoted)throw new Error('CSV contains an unclosed quoted field.');
  if(value||closed||cells.length)finishRecord();
  if(!records.length)return[];
  const headers=records.shift().cells.map(eventImportField);
  const named=headers.filter(Boolean);
  if(new Set(named.map(header=>header.toLowerCase())).size!==named.length)throw new Error('CSV contains duplicate event fields.');
  return records.map(({cells,line})=>{
    if(cells.length!==headers.length)throw new Error(`CSV column count differs at line ${line}.`);
    const row=Object.fromEntries(headers.flatMap((header,i)=>header?[[header,cells[i]]]:[]));
    return {...spreadsheetRowText(row),source_row:line,sheet_name:'CSV'};
  }).filter(row=>row.text);
}
function eventImportField(value) {
  const label=String(value??'').trim().replace(/\s+/g,' ');
  const fields=/^(?:event name|event|title|event title|name|event area|location group|area|location|venue|event date|start date|date|event end date|end date|start time|time|begin time|end time|ends|guest count|projected attendance|expected attendance|estimated attendance|attendance count|attendees|attendance|projected|guests|people|count|notes|details|comments|comment|needs)$/i;
  return fields.test(label)?label:null;
}

function spreadsheetRowText(row = {}) {
  const fields=Object.entries(row)
    .map(([key,value]) => [eventImportField(key),String(value??'').trim()])
    .filter(([key,value]) => key&&value);
  return {fields:fields.map(([key])=>key),text:fields.map(([key,value])=>`${key}: ${value}`).join(' | ')};
}


self.onmessage = async ({data:file}) => {
  try { self.postMessage({rows:await readImportRows(file)}); }
  catch (error) { self.postMessage({error:error.message || 'Unable to read this workbook.'}); }
};
