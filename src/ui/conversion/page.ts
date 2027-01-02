const markdown = { md2docx: 'Markdown → Word', md2html: 'Markdown → HTML' };
const word = { docx2md: 'Word → Markdown', 'book-import': '导入为 Markdown 书' };
const books = { 'book-html': '生成 HTML 书', 'book-docx': '生成合订 Word', 'book-check': '检查书籍清单' };
const diagram = { drawio: '源码 → Drawio' };

export function availableActions(path: string, directory: boolean): Record<string, string> {
	if (directory) { return { ...markdown, ...word, ...books, ...diagram }; }
	if (/\.(md|markdown)$/i.test(path)) { return { ...markdown, verify: '校验 Word 往返转换' }; }
	if (/\.docx$/i.test(path)) { return { ...word, 'learn-profile': '提取 Word 样式模板' }; }
	if (/\.doc$/i.test(path)) { return { docx2md: word.docx2md }; }
	if (/(^|[\\/])book\.ya?ml$/i.test(path)) { return books; }
	if (/\.(c|cpp|cc|h|hpp|hh|cs)$/i.test(path)) { return diagram; }
	return {};
}

export function conversionPage(path: string, directory: boolean, nonce: string): string {
	const actions = Object.entries(availableActions(path, directory));
	const name = path.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
	return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'self'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'">
<title>转换与生成 · Wispkit</title><style nonce="${nonce}">
:root{color-scheme:light dark;--surface:#fff;--bg:#f4f6fa;--border:#d4dce5;--ink:#1d2c40;--dim:#52657c;--accent:#08685e;--err:#ae3531}
@media(prefers-color-scheme:dark){:root{--surface:#1f252d;--bg:#15191f;--border:#414b57;--ink:#e8edf3;--dim:#b2bece;--accent:#08786c;--err:#ff9994}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.6 system-ui,sans-serif}main{margin:clamp(16px,7vh,64px) auto;max-width:660px;padding:0 16px}h1{font-size:22px;margin:0 0 8px}p,small{color:var(--dim);overflow-wrap:anywhere;margin:0}form{padding:clamp(16px,4vw,28px);background:var(--surface);border:1px solid var(--border);border-radius:12px;margin-top:20px}label{display:block;font-weight:600;margin:0 0 18px}label[hidden]{display:none}select,input,button{font:inherit;border:1px solid var(--border);border-radius:6px;padding:10px 12px}input,select{display:block;width:100%;margin:6px 0;background:var(--surface);color:inherit;font-weight:400}small{display:block;font-weight:400;font-size:13px}button{cursor:pointer;background:var(--accent);color:white;font-weight:600;min-width:112px;border:0}button:disabled{opacity:.65;cursor:wait}#stop{background:transparent;color:var(--ink)}output{display:block;white-space:pre-wrap;overflow-wrap:anywhere}output:not(:empty){border-top:1px solid var(--border);margin-top:20px;padding-top:16px}output.error{color:var(--err)}progress{width:100%}
</style></head><body><main><h1>转换与生成</h1><p>${name}</p>
<form id="task"><label>选择操作<select id="action">${actions.map(([id, label]) => `<option value="${id}">${label}</option>`).join('')}</select><small id="hint"></small></label>
<label id="destination">输出路径<input id="out" placeholder="留空使用默认路径"><small id="pathHint"></small></label>
<label id="style">样式配置<input id="profile" placeholder="可选 · 工作区内的 YAML 文件"></label>
<button id="run" type="submit">开始转换</button><button id="stop" type="button" hidden>取消</button><progress hidden></progress><output role="status"></output></form></main>
<script nonce="${nonce}">
const $=id=>document.getElementById(id), action=$('action'), result=document.querySelector('output'), progress=document.querySelector('progress');
let controller;
window.addEventListener('pagehide',event=>{if(!event.persisted)navigator.sendBeacon('./_release');});
function update(){
 const op=action.value, check=['verify','book-check'].includes(op), batch=${directory}&&['md2docx','md2html','docx2md'].includes(op);
 $('style').hidden=!['md2docx','docx2md','book-docx','verify'].includes(op);
 $('destination').hidden=check;
 $('hint').textContent=check?'仅检查，不覆盖原文件。':batch?'逐个文件批量转换，保留源文件。':op==='book-docx'?'按章节合并为一份 Word 文档。':op==='book-import'?'按章节生成 Markdown 和清单。':'生成独立文件，保留源文件。';
 $('pathHint').textContent=(batch||op==='book-import'?'指定新目录':'指定目标文件')+'，相对路径从工作区根目录解析。';
 $('run').textContent=check?'开始检查':'开始生成';
 if(!op){$('run').disabled=true;$('hint').textContent='当前文件没有可用操作。'}
}
action.onchange=update;update();
$('stop').onclick=()=>controller?.abort();
$('task').onsubmit=async event=>{
 event.preventDefault();if(controller)return;
 window.__wispkitBusy=true;controller=new AbortController();$('run').disabled=action.disabled=true;$('stop').hidden=progress.hidden=false;result.className='';result.textContent='正在处理…';
 try{
  const response=await fetch('convert',{method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,body:JSON.stringify({action:action.value,output:$('destination').hidden?'':$('out').value.trim(),profile:$('style').hidden?'':$('profile').value.trim()})});
  const data=await response.json();if(!response.ok)throw Error(data.error||'操作失败');
  result.textContent=['已完成',...data.outputs,...data.warnings.map(w=>'提示：'+w)].join('\\n');
  if(data.outputs.length&&window.parent!==window)window.parent.postMessage({source:'wispkit-dsh',type:'filesChanged'},location.origin);
 }catch(error){result.className='error';result.textContent=error.name==='AbortError'?'已请求取消，请检查是否存在已生成的文件。':error.message;}
 finally{window.__wispkitBusy=false;controller=null;$('run').disabled=action.disabled=false;$('stop').hidden=progress.hidden=true;}
};
</script></body></html>`;
}
