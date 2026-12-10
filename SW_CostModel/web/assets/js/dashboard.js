/* Dashboard (project_dashboard.aspx): the register as a deck of slides for a chosen set of projects.
   Choose a period (projects active in it, by their start and end dates), the review state, and any number of projects; every slide follows the choice.
   Data: api/estimator.ashx?action=projects&lite=1 (the entries without their saved estimates). Figures are the register's recorded values,
   the same as the Approval totals and the report. Charts are drawn here as inline SVG: no library, nothing from the internet.
   The deck opens with five visual slides (assets/js/dashboard-visual.js), worked out from the same projects. "Edit" lets the text and numbers
   of the slides be changed in place for a picture (not saved: the slides are drawn again from the register when the choice changes or on "Reset").
   Any slide downloads as a 1920 x 1080 picture for a presentation (html2canvas, loaded on the first download).
   v10: filters by financial year, department, project type, status and review state (kept in the address, so a view is a link);
   a click on any bar, column or listed project opens the projects behind it (drill-down); Trends and Capacity-and-pipeline slides;
   presenting with auto-advance; all slides as one PDF; a one-page summary for management (print or PDF). */
(function(){
'use strict';

var API='api/estimator.ashx';
var HOURS_PER_FTE=2740,HOURS_PER_DAY=8;   // 1 FTE = 2,740 hours a year (the department's figure); a person-day = 8 hours
var STORE='ca-dashboard.filters';
var TYPE={web:'Web application',desktop:'Desktop application',mobile:'Mobile app',interface:'Interface / integration',dash:'Dashboard / reporting',ai:'AI / vision system'};
var STAT={planned:'Planned',progress:'In progress',completed:'Completed'};
var WF={pending:'Awaiting verification',info:'Needs information',verified:'Verified'};
var ALL=[],F={from:'',to:'',undated:true,ids:[],q:'',fys:[],depts:[],types:[],stats:[],wfs:[]},SLIDE=0,ME={},CAPS=null;
/* the filters: each keeps the chosen values (as shown) of one field; none chosen = all */
var FACETS=[
  {k:'fys',q:'fy',label:'Financial year',of:function(p){return p.fy||'Not given';},show:function(v){return v==='Not given'?v:'FY '+v;},desc:true},
  {k:'depts',q:'dept',label:'Department',of:function(p){return p.dept||'Not given';}},
  {k:'types',q:'type',label:'Project type',of:function(p){return TYPE[p.type]||p.type||'Not given';}},
  {k:'stats',q:'st',label:'Status',of:function(p){return STAT[p.status]||'Not given';},order:['Planned','In progress','Completed']},
  {k:'wfs',q:'wf',label:'Review',of:function(p){return WF[p.wf]||p.wf||'Not given';},order:['Awaiting verification','Needs information','Verified']}
];
var FOPEN=null;   // the filter whose list is open
var V=window.CADashVisual,NV=V.TITLES.length;   // the visual slides come first
var CATS={},EDITING=false,EDITED=false,LPAGE=0,LASTX=null;   // ...; the page of the project list on screen; what the visual slides were drawn with
var LIST_ROWS=14;   // projects per page of the list slide: a page fits one 16:9 slide, picture or printed page   // value categories (names); the Edit mode, and whether anything was changed in it

function $(s){return document.querySelector(s);}
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function num(n,d){return Number(n||0).toLocaleString('en-IN',{maximumFractionDigits:d==null?0:d});}
function money(n){n=+n||0;var a=Math.abs(n);return (n<0?'-':'')+'₹'+(a>=1e7?(a/1e7).toFixed(2)+' Cr':(a>=1e5?(a/1e5).toFixed(1)+' L':num(a)));}
function short(n){n=+n||0;var a=Math.abs(n);return a>=1e7?(n/1e7).toFixed(1)+' Cr':(a>=1e5?(n/1e5).toFixed(1)+' L':num(n));}
function fte(pd){return pd*HOURS_PER_DAY/HOURS_PER_FTE;}
function pct(a,b){return b>0?Math.round((1-a/b)*100):0;}
/* the date as the person's calendar shows it (toISOString would give yesterday before 05:30 in India) */
function iso(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function fmtDate(s){if(!s)return '';var d=new Date(s+'T00:00:00Z');return d.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'});}
function say(text){var el=$('#dMsg');el.hidden=!text;el.textContent=text||'';}

/* ---------- data ---------- */
function getJson(action){
  return fetch(API+'?action='+action,{credentials:'same-origin',cache:'no-store',headers:{'X-Requested-With':'XMLHttpRequest'}}).then(function(r){
    return r.json().then(function(j){if(!r.ok||!j||j.error)throw new Error((j&&j.error&&j.error.message)||'Not available');return j;});
  });
}
function load(){
  return fetch(API+'?action=projects&lite=1',{credentials:'same-origin',cache:'no-store',headers:{'X-Requested-With':'XMLHttpRequest'}}).then(function(r){
    var login=document.body.dataset.loginUrl;
    if(r.status===401&&login){location.href=login+'?returnUrl='+encodeURIComponent(location.pathname+location.search);return new Promise(function(){});}
    return r.json().catch(function(){return null;}).then(function(j){
      if(!j||!r.ok||j.error)throw new Error((j&&j.error&&j.error.message)||'The register could not be read.');
      return j;
    });
  });
}
function shape(d){
  return {id:d._id,name:d.name||'',dept:d.department||'Not given',fy:d.fy||'',kind:d.kind,status:d.status,type:d.type||'',wf:d.wf||'pending',
    start:d.start||'',end:d.end||'',costed:d.costed!==false,
    a:+d.value||0,b:d.valueB!=null?+d.valueB:(+d.value||0),oneTime:+d.oneTime||0,yearly:+d.yearly||0,pd:+d.personDays||0,team:+d.team||0,
    valY:+d.valueYearly||0,valO:+d.valueOnce||0,note:d.note||'',benefits:Array.isArray(d.benefits)?d.benefits:[],
    at:d.at||'',updated:d.updated||'',verifiedAt:d.verifiedAt||''};
}

/* ---------- the choice ---------- */
function dated(p){return !!(p.start||p.end);}
/* active in the period: it started before the period ends, and it ended (or is still running) after the period starts */
function inPeriod(p){
  if(!F.from&&!F.to)return true;
  if(!dated(p))return F.undated;
  var s=p.start||p.end,e=p.end||(p.start?'9999-12-31':p.end);
  return (!F.to||s<=F.to)&&(!F.from||e>=F.from);
}
function facetOk(p,except){return FACETS.every(function(f){return f===except||!F[f.k].length||F[f.k].indexOf(f.of(p))>=0;});}
function anyFacet(){return FACETS.some(function(f){return F[f.k].length>0;});}
function base(){return ALL.filter(function(p){return facetOk(p)&&inPeriod(p);});}
function chosen(){var b=base();if(!F.ids.length)return b;var set={};F.ids.forEach(function(i){set[i]=1;});return b.filter(function(p){return set[p.id];});}

function saveChoice(){
  var q=new URLSearchParams();
  if(F.from)q.set('from',F.from);if(F.to)q.set('to',F.to);if(!F.undated)q.set('undated','0');
  FACETS.forEach(function(f){F[f.k].forEach(function(v){q.append(f.q,v);});});
  if(F.ids.length)q.set('p',F.ids.join(','));
  var qs=q.toString();
  try{history.replaceState(null,'',location.pathname+(qs?'?'+qs:''));}catch(e){}
  var keep={from:F.from,to:F.to,undated:F.undated,ids:F.ids};FACETS.forEach(function(f){keep[f.k]=F[f.k];});
  try{localStorage.setItem(STORE,JSON.stringify(keep));}catch(e){}
}
function readChoice(){
  var q=new URLSearchParams(location.search),o=null;
  if(['from','to','undated','ver','p'].concat(FACETS.map(function(f){return f.q;})).some(function(k){return q.has(k);})){
    o={from:q.get('from')||'',to:q.get('to')||'',undated:q.get('undated')!=='0',ver:q.get('ver')==='1',ids:(q.get('p')||'').split(',').filter(Boolean)};
    FACETS.forEach(function(f){o[f.k]=q.getAll(f.q);});
  }
  else{try{o=JSON.parse(localStorage.getItem(STORE)||'null');}catch(e){o=null;}}
  if(o){
    var okDate=function(v){return /^\d{4}-\d{2}-\d{2}$/.test(v||'')?v:'';};
    F.from=okDate(o.from);F.to=okDate(o.to);F.undated=o.undated!==false;
    FACETS.forEach(function(f){F[f.k]=(Array.isArray(o[f.k])?o[f.k]:[]).filter(function(v){return typeof v==='string'&&v.length&&v.length<=200;}).slice(0,100);});
    if(o.ver&&!F.wfs.length)F.wfs=['Verified'];   // a link or choice from before the filters
    var known={};ALL.forEach(function(p){known[p.id]=1;});
    F.ids=(Array.isArray(o.ids)?o.ids:[]).filter(function(i){return known[i];});
  }
}

/* ---------- filter bar ---------- */
function paintFilter(){
  $('#dFrom').value=F.from;$('#dTo').value=F.to;$('#dUndated').checked=F.undated;
  var nUnd=ALL.filter(function(p){return !dated(p)&&facetOk(p);}).length;
  $('#dUndatedLbl').textContent='Include projects without dates ('+nUnd+')';
  $('#dUndated').disabled=!F.from&&!F.to;
  var b=base(),c=chosen();
  $('#dPickBtn').textContent='Projects: '+(F.ids.length?c.length+' chosen':'all '+b.length)+' ▾';
  paintList();
  var names={};ALL.forEach(function(p){names[p.id]=p;});
  var inBase={};b.forEach(function(p){inBase[p.id]=1;});
  paintFacets();
  var fchips=FACETS.map(function(f){return F[f.k].map(function(v){
    return '<span class="dchip fchip"><small>'+esc(f.label)+'</small> '+esc(f.show?f.show(v):v)+'<button type="button" class="x" data-unf="'+f.k+'" data-v="'+esc(v)+'" aria-label="Remove '+esc(f.label+' '+v)+'">×</button></span>';}).join('');}).join('');
  $('#dChips').innerHTML=fchips+(anyFacet()?'<button type="button" class="lnk" id="dClearF">Clear the filters</button>':'')+
    (F.ids.length?F.ids.map(function(id){var p=names[id];if(!p)return '';
    return '<span class="dchip'+(inBase[id]?'':' out')+'" title="'+(inBase[id]?'':'Outside the period or filters chosen')+'">'+esc(p.name)+' <small>'+esc(p.fy)+'</small><button type="button" class="x" data-unpick="'+esc(id)+'" aria-label="Remove '+esc(p.name)+'">×</button></span>';}).join('')+
    '<button type="button" class="lnk" id="dNone2">Clear the project choice</button>':'');
}
/* one drop-down list per filter, with how many projects each value has among the others filters and the period */
function facetValues(f){
  var m={};ALL.forEach(function(p){if(facetOk(p,f)&&inPeriod(p)){var v=f.of(p);m[v]=(m[v]||0)+1;}});
  F[f.k].forEach(function(v){if(!(v in m))m[v]=0;});
  var vals=Object.keys(m);
  if(f.order)vals.sort(function(a,b){var x=f.order.indexOf(a),y=f.order.indexOf(b);return (x<0?99:x)-(y<0?99:y)||a.localeCompare(b);});
  else vals.sort(function(a,b){return f.desc?b.localeCompare(a):a.localeCompare(b);});
  return vals.map(function(v){return {v:v,n:m[v]};});
}
function paintFacets(){
  var box=$('#dFacets');if(!box)return;
  var keep={};$$('#dFacets .dflist').forEach(function(l){keep[l.dataset.flist]=l.scrollTop;});
  box.innerHTML=FACETS.map(function(f){
    var sel=F[f.k],txt=!sel.length?'all':(sel.length===1?(f.show?f.show(sel[0]):sel[0]):sel.length+' chosen'),open=FOPEN===f.k;
    return '<div class="dfacet"><button type="button" class="btn sm'+(sel.length?' on':'')+'" data-fbtn="'+f.k+'" aria-expanded="'+open+'">'+esc(f.label)+': '+esc(cut(txt,26))+' ▾</button>'+
      '<div class="dfpanel" data-fpanel="'+f.k+'"'+(open?'':' hidden')+'><div class="dpanel-act"><button type="button" class="lnk" data-fclear="'+f.k+'">All</button><span class="note">'+esc(f.label)+'</span></div>'+
      '<div class="dflist" data-flist="'+f.k+'">'+facetValues(f).map(function(x){
        return '<label class="ditem"><input type="checkbox" data-fval="'+f.k+'" value="'+esc(x.v)+'"'+(sel.indexOf(x.v)>=0?' checked':'')+'><span>'+esc(f.show?f.show(x.v):x.v)+' <small style="display:inline">('+x.n+')</small></span></label>';}).join('')+
      '</div></div></div>';
  }).join('');
  $$('#dFacets .dflist').forEach(function(l){if(keep[l.dataset.flist])l.scrollTop=keep[l.dataset.flist];});
}
function openFacet(k){FOPEN=k;$$('#dFacets [data-fpanel]').forEach(function(p){p.hidden=p.dataset.fpanel!==k;});
  $$('#dFacets [data-fbtn]').forEach(function(b){b.setAttribute('aria-expanded',String(b.dataset.fbtn===k));});}
/* the filters in words, for the slides' heading line */
function facetText(){
  return FACETS.filter(function(f){return F[f.k].length;}).map(function(f){var v=F[f.k];
    return f.label+': '+(v.length<=2?v.map(function(x){return f.show?f.show(x):x;}).join(', '):v.length+' chosen');}).join(' · ');
}
function paintList(){
  var q=F.q.trim().toLowerCase(),set={};F.ids.forEach(function(i){set[i]=1;});
  var rows=base().filter(function(p){return !q||(p.name+' '+p.dept+' '+p.fy).toLowerCase().indexOf(q)>=0;})
    .sort(function(a,b){return a.name.localeCompare(b.name)||String(b.fy).localeCompare(String(a.fy));});
  $('#dList').innerHTML=rows.length?rows.map(function(p){
    return '<label class="ditem"><input type="checkbox" data-pick="'+esc(p.id)+'"'+(set[p.id]?' checked':'')+'><span>'+esc(p.name)+
      '<small>'+esc([p.dept,'FY '+p.fy,STAT[p.status]||'',p.start?fmtDate(p.start)+(p.end?' to '+fmtDate(p.end):' onwards'):'no dates'].filter(Boolean).join(' · '))+'</small></span></label>';}).join('')
    :'<p class="note" style="padding:8px">No projects match.</p>';
  $('#dPickCount').textContent=rows.length+' shown';
}

/* ---------- charts (inline SVG) ---------- */
/* a chart row that opens its projects when clicked (or Enter): r.drill = what it groups by, r.key = the group */
function ddOpen(r){return r.drill?'<g class="dd" data-drill="'+esc(r.drill)+'" data-key="'+esc(r.key)+'" data-label="'+esc(r.label)+'" tabindex="0" role="button" aria-label="'+esc(r.label)+': show the projects">':'<g>';}
/* rows: [{label, values:[a, b?], drill?, key?}]; horizontal bars, one or two series */
function hbars(rows,opt){
  opt=opt||{};var two=rows.some(function(r){return r.values.length>1;});
  var W=opt.W||600,lab=opt.labelW||190,bh=two?11:16,gap=two?16:10,rowH=(two?2*bh+2:bh)+gap,H=Math.max(rowH*rows.length+6,30);
  var max=Math.max.apply(null,[1].concat(rows.map(function(r){return Math.max.apply(null,r.values);})));
  var span=W-lab-70,y=4,h='<svg viewBox="0 0 '+W+' '+H+'" class="dchart hb" role="img" aria-label="'+esc(opt.title||'chart')+'">';
  rows.forEach(function(r){
    h+=ddOpen(r)+(r.drill?'<rect x="0" y="'+(y-3)+'" width="'+W+'" height="'+(rowH-gap+6)+'" class="ddhit"/>':'');
    h+='<text x="'+(lab-8)+'" y="'+(y+(two?bh+4:bh-3))+'" text-anchor="end" class="cl">'+esc(r.label.length>30?r.label.slice(0,29)+'…':r.label)+'</text>';
    r.values.forEach(function(v,k){
      var w=Math.max(1,v/max*span),yy=y+k*(bh+2);
      h+='<rect x="'+lab+'" y="'+yy+'" width="'+w+'" height="'+bh+'" class="'+(k?'cb':'ca')+(opt.cls?' '+opt.cls:'')+'"/>';
      h+='<text x="'+(lab+w+5)+'" y="'+(yy+bh-2)+'" class="cv">'+esc((opt.fmt||short)(v))+'</text>';
    });
    h+='</g>';
    y+=rowH;
  });
  return h+'</svg>';
}
/* columns by group (financial years): two series side by side */
function cols(rows,opt){
  opt=opt||{};var W=600,H=230,base=190,top=22,n=rows.length||1,gw=W/n,bw=Math.min(46,gw/2.6);
  var max=Math.max.apply(null,[1].concat(rows.map(function(r){return Math.max.apply(null,r.values);})));
  var h='<svg viewBox="0 0 '+W+' '+H+'" class="dchart" role="img" aria-label="'+esc(opt.title||'chart')+'">';
  var nv=Math.max.apply(null,[1].concat(rows.map(function(r){return r.values.length;})));
  rows.forEach(function(r,i){
    var cx=gw*i+gw/2;
    h+=ddOpen(r)+(r.drill?'<rect x="'+(gw*i)+'" y="0" width="'+gw+'" height="'+H+'" class="ddhit"/>':'');
    r.values.forEach(function(v,k){
      var hh=v/max*(base-top),x=nv===1?cx-bw/2:cx+(k?3:-bw-3);
      h+='<rect x="'+x+'" y="'+(base-hh)+'" width="'+bw+'" height="'+Math.max(1,hh)+'" class="'+(opt.cls&&opt.cls[k]?opt.cls[k]:(k?'cb':'ca'))+'"/>';
      h+='<text x="'+(x+bw/2)+'" y="'+(base-hh-5)+'" text-anchor="middle" class="cv">'+esc((opt.fmt||short)(v))+'</text>';
    });
    h+='<text x="'+cx+'" y="'+(base+20)+'" text-anchor="middle" class="cl">'+esc(r.label)+'</text></g>';
  });
  return h+'<line x1="0" y1="'+base+'" x2="'+W+'" y2="'+base+'" class="cax"/></svg>';
}
function legend(){return '<div class="dlegend"><i class="ca"></i>In-house (Central Automation) <i class="cb"></i>Software company (benchmark)</div>';}
function group(list,key,fields){
  var m={};list.forEach(function(p){var k=key(p)||'Not given';var g=m[k]||(m[k]={label:k,n:0});g.n++;fields.forEach(function(f){g[f]=(g[f]||0)+p[f];});});
  return Object.keys(m).map(function(k){return m[k];});
}
function top(list,f,n){return list.slice().sort(function(a,b){return f(b)-f(a);}).filter(function(p){return f(p)>0;}).slice(0,n);}

/* ---------- slides ---------- */
var TITLES=['Summary','Money','Effort and FTE','Value','Trends','Capacity and pipeline','Projects'];
function periodText(){
  if(!F.from&&!F.to)return 'All dates';
  return (F.from?fmtDate(F.from):'the start')+' to '+(F.to?fmtDate(F.to):'today')+(F.undated?', with projects that have no dates':'');
}
function head(i,list,extra){
  return '<div class="shead"><span class="snum">'+(i+1+NV)+' / '+(TITLES.length+NV)+'</span><h2>'+esc(TITLES[i])+(extra?'<small class="spage">'+esc(extra)+'</small>':'')+'</h2>'+
    '<span class="ssel">'+esc(list.length+' project'+(list.length===1?'':'s')+(F.ids.length?' chosen':'')+' · '+periodText()+(anyFacet()?' · '+facetText():''))+'</span></div>';
}
function tile(label,big,sub,cls){return '<div class="tile'+(cls?' '+cls:'')+'"><span class="tl">'+esc(label)+'</span><b>'+esc(big)+'</b>'+(sub?'<span class="ts">'+esc(sub)+'</span>':'')+'</div>';}
function sum(list,f){return list.reduce(function(a,p){return a+(typeof f==='function'?f(p):p[f]);},0);}
function cut(t,n){t=String(t||'');return t.length>n?t.slice(0,n-1)+'…':t;}
/* the largest few: a short name on one line, department, year and figure on the next, so four always fit the panel */
function topList(rows,val,title){
  return '<div class="spanel"><h3>'+esc(title)+'</h3><ol class="dtop">'+(rows.length?rows.slice(0,4).map(function(p){return '<li title="'+esc(p.name)+'" class="dd" data-drill="id" data-key="'+esc(p.id)+'" data-label="'+esc(p.name)+'" tabindex="0" role="button"><span>'+esc(cut(p.name,44))+'</span><small>'+esc(cut(p.dept,22)+' · FY '+p.fy)+' · <b>'+esc(val(p))+'</b></small></li>';}).join(''):'<li class="note">None</li>')+'</ol></div>';
}

function slideSummary(L){
  var A=sum(L,'a'),B=sum(L,'b'),pd=sum(L,'pd'),vy=sum(L,'valY'),vo=sum(L,'valO');
  var live=L.filter(function(p){return p.status==='completed';}).length,prog=L.filter(function(p){return p.status==='progress';}).length,plan=L.length-live-prog;
  var notCosted=L.filter(function(p){return !p.costed;}).length;
  var bar=L.length?['completed','progress','planned'].map(function(s){var n=L.filter(function(p){return p.status===s;}).length;return n?'<span class="sb s-'+s+'" style="flex:'+n+'">'+esc(STAT[s]+' '+n)+'</span>':'';}).join(''):'';
  return head(0,L)+'<div class="tiles">'+
    tile('Projects',num(L.length),live+' completed · '+prog+' in progress'+(plan?' · '+plan+' planned':''))+
    tile('In-house cost',money(A),'Central Automation, as recorded'+(notCosted?' ('+notCosted+' not costed yet)':''))+
    tile('Software company price',money(B),'benchmark for the same work')+
    tile('Cost avoided',money(B-A),pct(A,B)+'% below the benchmark','good')+
    tile('Effort',num(pd)+' person-days','= '+num(fte(pd),1)+' FTE-years (1 FTE = '+num(HOURS_PER_FTE)+' h)')+
    tile('Value created',money(vy)+' a year',vo?'and '+money(vo)+' one-time':'as recorded with the estimates','good')+
    '</div><div class="sbar">'+bar+'</div>';
}
function slideMoney(L){
  var byFy=group(L,function(p){return p.fy;},['a','b']).sort(function(x,y){return x.label.localeCompare(y.label);});
  var byType=group(L,function(p){return TYPE[p.type]||p.type;},['a','b']).sort(function(x,y){return y.a-x.a;});
  var byDept=group(L,function(p){return p.dept;},['a','b']).sort(function(x,y){return y.a-x.a;}).slice(0,6);
  return head(1,L)+'<div class="sgrid">'+
    '<div class="spanel"><h3>By financial year, ₹</h3>'+cols(byFy.map(function(g){return {label:'FY '+g.label,values:[g.a,g.b],drill:'fy',key:g.label};}),{title:'Cost by financial year'})+legend()+'</div>'+
    '<div class="spanel"><h3>By project type, ₹</h3>'+hbars(byType.map(function(g){return {label:g.label+' ('+g.n+')',values:[g.a,g.b],drill:'type',key:g.label};}),{title:'Cost by type'})+'</div>'+
    '<div class="spanel"><h3>By department (largest 6), ₹</h3>'+hbars(byDept.map(function(g){return {label:g.label+' ('+g.n+')',values:[g.a,g.b],drill:'dept',key:g.label};}),{title:'Cost by department'})+'</div>'+
    topList(top(L,function(p){return p.b-p.a;},5),function(p){return money(p.b-p.a);},'Largest cost avoided')+
    '</div>';
}
function slideEffort(L){
  var pd=sum(L,'pd'),staffed=L.filter(function(p){return p.team>0;});
  var byType=group(L,function(p){return TYPE[p.type]||p.type;},['pd']).sort(function(x,y){return y.pd-x.pd;});
  var byDept=group(L,function(p){return p.dept;},['pd']).sort(function(x,y){return y.pd-x.pd;}).slice(0,6);
  var f1=function(v){return num(v)+' pd';};
  return head(2,L)+'<div class="tiles t3">'+
    tile('Person-days',num(pd),'in-house effort of the chosen projects')+
    tile('FTE-years',num(fte(pd),1),num(HOURS_PER_FTE)+' hours per FTE, 8 hours a day')+
    tile('Average team',staffed.length?(function(a){return num(a,1)+(Math.round(a*10)===10?' person':' people');})(sum(staffed,'team')/staffed.length):'-','per project with a team')+
    '</div><div class="sgrid g3">'+
    '<div class="spanel"><h3>Person-days by project type</h3>'+hbars(byType.map(function(g){return {label:g.label+' ('+g.n+')',values:[g.pd],drill:'type',key:g.label};}),{fmt:f1,cls:'ce',title:'Effort by type',W:420,labelW:170})+'</div>'+
    '<div class="spanel"><h3>Person-days by department (largest 6)</h3>'+hbars(byDept.map(function(g){return {label:g.label+' ('+g.n+')',values:[g.pd],drill:'dept',key:g.label};}),{fmt:f1,cls:'ce',title:'Effort by department',W:420,labelW:170})+'</div>'+
    topList(top(L,function(p){return p.pd;},5),function(p){return num(p.pd)+' pd = '+num(fte(p.pd),2)+' FTE-yr';},'Largest efforts')+
    '</div>';
}
function slideValue(L){
  var A=sum(L,'a'),vy=sum(L,'valY'),vo=sum(L,'valO');
  var byType=group(L,function(p){return TYPE[p.type]||p.type;},['valY']).filter(function(g){return g.valY>0;}).sort(function(x,y){return y.valY-x.valY;});
  var payback=vy>0?Math.max(0,(A-vo)/vy):null;
  return head(3,L)+'<div class="tiles t4">'+
    tile('Value a year',money(vy),'recorded benefits of the chosen projects','good')+
    tile('One-time value',money(vo),'')+
    tile('Value a year ÷ in-house cost',A>0?num(vy/A*100)+'%':'-','')+
    tile('Simple payback',payback==null?'no yearly value':(payback<1?num(payback*12)+' months':num(payback,1)+' years'),'in-house cost less one-time value, over value a year')+
    '</div><div class="sgrid">'+
    '<div class="spanel"><h3>Value a year by project type, ₹</h3>'+(byType.length?hbars(byType.map(function(g){return {label:g.label+' ('+g.n+')',values:[g.valY],drill:'type',key:g.label};}),{cls:'cg',title:'Value by type'}):'<p class="note">No value recorded for these projects.</p>')+'</div>'+
    topList(top(L,function(p){return p.valY;},5),function(p){return money(p.valY)+' a year';},'Largest value a year')+
    '</div><p class="note">'+esc(L.filter(function(p){return !p.valY&&!p.valO;}).length+' of '+L.length+' chosen projects have no value recorded with their estimate.')+'</p>';
}
/* the project list in pages of LIST_ROWS: one section per page, so each page is a whole slide (screen, picture, print) */
function listPages(L){
  var rows=L.slice().sort(function(a,b){return String(b.fy).localeCompare(String(a.fy))||a.name.localeCompare(b.name);}),pages=[];
  for(var k=0;k<rows.length;k+=LIST_ROWS)pages.push(rows.slice(k,k+LIST_ROWS));
  return pages.length?pages:[[]];
}
function slideList(L,page,nPages,first){
  var rows=page;
  return head(TITLES.length-1,L,nPages>1?' · page '+(first/LIST_ROWS+1)+' of '+nPages+' (projects '+(first+1)+'–'+(first+rows.length)+')':'')+'<div class="slist"><table class="rep"><thead><tr><th>Project</th><th>FY</th><th>Department</th><th>Dates</th><th>Status</th><th>Review</th><th class="num">In-house</th><th class="num">Benchmark</th><th class="num">Value a year</th><th>Estimate</th></tr></thead><tbody>'+
    rows.map(function(p){
      return '<tr><td class="c-title" data-label="Project" title="'+esc(p.name)+'">'+esc(cut(p.name,58))+'</td><td data-label="FY">'+esc(p.fy)+'</td><td data-label="Department">'+esc(cut(p.dept,24))+'</td>'+
        '<td data-label="Dates">'+esc(p.start?fmtDate(p.start)+' to '+(p.end?fmtDate(p.end):'running'):(p.end?'to '+fmtDate(p.end):'not given'))+'</td>'+
        '<td data-label="Status">'+esc(STAT[p.status]||'')+'</td><td data-label="Review"><span class="tag'+(p.wf==='verified'?' ok':(p.wf==='info'?' warn':' wait'))+'">'+esc(WF[p.wf]||p.wf)+'</span></td>'+
        '<td class="num" data-label="In-house">'+esc(money(p.a))+'</td><td class="num" data-label="Benchmark">'+esc(money(p.b))+'</td><td class="num" data-label="Value a year">'+esc(money(p.valY))+'</td>'+
        '<td class="c-act" data-label="Estimate"><button type="button" class="btn sm" data-pdf="'+esc(p.id)+'">PDF</button></td></tr>';
    }).join('')+'</tbody></table></div>';
}

/* ---------- financial years ---------- */
function fyStart(fy){var m=/^(\d{4})/.exec(fy||'');return m?+m[1]:null;}
function fyName(y){return y+'-'+String((y+1)%100).padStart(2,'0');}
function todayFY(){var n=new Date(),y=n.getMonth()>=3?n.getFullYear():n.getFullYear()-1;return fyName(y);}
/* the year the trends compare: this financial year when the choice has projects in it, else the latest year it has */
function trendYears(L){
  var fys=[];L.forEach(function(p){if(fyStart(p.fy)!=null&&fys.indexOf(p.fy)<0)fys.push(p.fy);});
  fys.sort();
  var cur=fys.indexOf(todayFY())>=0?todayFY():fys[fys.length-1];
  return {all:fys,cur:cur||null,prev:cur?fyName(fyStart(cur)-1):null};
}
function kpis(list){return {n:list.length,av:sum(list,function(p){return p.b-p.a;}),pd:sum(list,'pd'),vy:sum(list,'valY')};}
/* the change against the previous year, in words: "▲ 12% on FY 2025-26" */
function change(c,p,prev){
  if(!p)return c?'new: nothing in FY '+prev:'';
  var r=Math.round((c-p)/Math.abs(p)*100);
  return (r>0?'▲ ':(r<0?'▼ ':''))+Math.abs(r)+'% on FY '+prev;
}
function changeCls(c,p){return p&&c<p?' down':(p&&c>p?' up':'');}
function ktile(label,big,c,p,prev){return '<div class="tile'+changeCls(c,p)+'"><span class="tl">'+esc(label)+'</span><b>'+esc(big)+'</b><span class="ts kchg">'+esc(change(c,p,prev)||' ')+'</span></div>';}

/* columns for each year with a line for the running total (both against the running total's scale) */
function colsLine(rows,opt){
  var W=420,H=300,base=262,top=30,n=rows.length||1,gw=W/n,bw=Math.min(54,gw/2);
  var max=Math.max.apply(null,[1].concat(rows.map(function(r){return Math.max(r.v,r.cum);})));
  var h='<svg viewBox="0 0 '+W+' '+H+'" class="dchart" role="img" aria-label="'+esc(opt.title)+'">',pts=[];
  rows.forEach(function(r,i){
    var cx=gw*i+gw/2,hh=Math.max(0,r.v)/max*(base-top);
    h+=ddOpen(r)+'<rect x="'+(gw*i)+'" y="0" width="'+gw+'" height="'+H+'" class="ddhit"/>'+
      '<rect x="'+(cx-bw/2)+'" y="'+(base-hh)+'" width="'+bw+'" height="'+Math.max(1,hh)+'" class="cg"/>'+
      '<text x="'+cx+'" y="'+(base-hh-5)+'" text-anchor="middle" class="cv">'+esc(short(r.v))+'</text>'+
      '<text x="'+cx+'" y="'+(base+20)+'" text-anchor="middle" class="cl">'+esc(r.label)+'</text></g>';
    pts.push([cx,base-Math.max(0,r.cum)/max*(base-top)]);
  });
  if(pts.length>1)h+='<polyline points="'+pts.map(function(q){return q[0].toFixed(1)+','+q[1].toFixed(1);}).join(' ')+'" class="cline"/>';
  pts.forEach(function(q,i){h+='<circle cx="'+q[0]+'" cy="'+q[1]+'" r="4" class="cdot"/>';});
  if(pts.length){var last=pts[pts.length-1];h+='<text x="'+Math.min(W-4,last[0]+8)+'" y="'+Math.max(12,last[1]-8)+'" text-anchor="'+(last[0]+70>W?'end':'start')+'" class="cv">'+esc('total '+short(rows[rows.length-1].cum))+'</text>';}
  return h+'<line x1="0" y1="'+base+'" x2="'+W+'" y2="'+base+'" class="cax"/></svg>';
}

function slideTrends(L){
  var Y=trendYears(L),i=TITLES.indexOf('Trends');
  if(!Y.cur)return head(i,L)+'<p class="empty">These projects have no financial year to compare.</p>';
  var c=kpis(L.filter(function(p){return p.fy===Y.cur;})),p=kpis(L.filter(function(q){return q.fy===Y.prev;}));
  var run=0,byFy=Y.all.map(function(fy){var k=kpis(L.filter(function(q){return q.fy===fy;}));run+=k.av;return {label:'FY '+fy,v:k.av,cum:run,drill:'fy',key:fy};});
  var ratio=Y.all.map(function(fy){var l=L.filter(function(q){return q.fy===fy;}),A=sum(l,'a'),B=sum(l,'b');return {label:'FY '+fy,values:[B>0?A/B*100:0],drill:'fy',key:fy};}).filter(function(r){return r.values[0]>0;});
  var top10=top(L,function(q){return q.b-q.a;},10).map(function(q){return {label:q.name,values:[q.b-q.a],drill:'id',key:q.id};});
  return head(i,L,' · FY '+Y.cur+' against FY '+Y.prev)+'<div class="tiles t4">'+
    ktile('Projects, FY '+Y.cur,num(c.n),c.n,p.n,Y.prev)+
    ktile('Cost avoided, FY '+Y.cur,money(c.av),c.av,p.av,Y.prev)+
    ktile('Person-days, FY '+Y.cur,num(c.pd),c.pd,p.pd,Y.prev)+
    ktile('Value a year, FY '+Y.cur,money(c.vy),c.vy,p.vy,Y.prev)+
    '</div><div class="sgrid g3">'+
    '<div class="spanel"><h3>Cost avoided each year and in total, ₹</h3>'+colsLine(byFy,{title:'Cost avoided by financial year'})+'</div>'+
    '<div class="spanel"><h3>In-house cost as % of the benchmark</h3>'+(ratio.length?hbars(ratio,{fmt:function(v){return num(v)+'%';},title:'In-house as a share of the benchmark',W:420,labelW:110}):'<p class="note">No costs recorded.</p>')+
      '<p class="note">Lower is better: the share of the software-company price that the work costs in-house.</p></div>'+
    '<div class="spanel"><h3>Top 10 by cost avoided, ₹</h3>'+(top10.length?hbars(top10,{cls:'cg',title:'Top 10 projects by cost avoided',W:420,labelW:190}):'<p class="note">None.</p>')+'</div>'+
    '</div>';
}

/* ---------- capacity and pipeline ---------- */
function ym(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');}
var MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function monthName(k){var y=+k.slice(0,4),m=+k.slice(5,7);return MON[m-1]+' '+String(y%100).padStart(2,'0');}
function runsIn(p,k){if(!dated(p))return false;var s=p.start||p.end,e=p.end||'9999-12-31';return s<=k+'-31'&&e>=k+'-01';}
function startsIn(p,k){return (p.start||'').slice(0,7)===k;}
function ageDays(p){var t=Date.parse(p.at);return isNaN(t)?null:Math.max(0,Math.floor((Date.now()-t)/864e5));}
var AGES=[['week','Under a week'],['month','1 to 4 weeks'],['older','Over 4 weeks'],['unknown','Date not known']];
function ageBucket(p){var d=ageDays(p);return d==null?'unknown':(d<7?'week':(d<=30?'month':'older'));}
/* hours booked against hours available, one bar a year (all registered work, from the capacity check) */
function capChart(periods,current){
  var W=600,rowH=34,H=Math.max(rowH*periods.length+8,40),lab=150,span=W-lab-200;
  var max=Math.max.apply(null,[1].concat(periods.map(function(q){return Math.max(+q.capacity||0,+q.booked||0);})));
  var h='<svg viewBox="0 0 '+W+' '+H+'" class="dchart hb" role="img" aria-label="Team capacity by year">',y=6;
  periods.forEach(function(q){
    var cap=+q.capacity||0,bk=+q.booked||0,over=cap>0&&bk>cap,pc=cap>0?Math.round(bk/cap*100):null;
    h+='<text x="'+(lab-8)+'" y="'+(y+15)+'" text-anchor="end" class="cl'+(q.key===current?' cur':'')+'">'+esc(q.label+(q.key===current?' (now)':''))+'</text>';
    if(cap>0)h+='<rect x="'+lab+'" y="'+(y+3)+'" width="'+(cap/max*span)+'" height="16" class="ccap"/>';
    h+='<rect x="'+lab+'" y="'+(y+3)+'" width="'+Math.max(1,bk/max*span)+'" height="16" class="'+(over?'cover':'ca')+'"/>';
    h+='<text x="'+(lab+Math.max(cap,bk)/max*span+6)+'" y="'+(y+16)+'" class="cv'+(over?' over':'')+'">'+esc(num(bk)+(cap>0?' of '+num(cap)+' h · '+pc+'%':' h'))+'</text>';
    y+=rowH;
  });
  return h+'</svg>';
}
function capPeriods(){
  if(!CAPS||!Array.isArray(CAPS.periods))return [];
  var ps=CAPS.periods.slice().sort(function(a,b){return String(a.key).localeCompare(String(b.key));}),i=-1;
  ps.forEach(function(q,k){if(q.key===CAPS.current)i=k;});
  if(i<0)return ps.slice(-5);
  return ps.slice(Math.max(0,i-2),i+3);
}
function capPanel(){
  if(!CAPS)return '<div class="spanel"><h3>Team capacity by year</h3><p class="note">The capacity could not be read.</p></div>';
  var ps=capPeriods(),cur=null;ps.forEach(function(q){if(q.key===CAPS.current)cur=q;});
  var free=cur&&cur.capacity>0?cur.capacity-cur.booked:null;
  return '<div class="spanel"><h3>Team capacity by year, hours</h3>'+(ps.length?capChart(ps,CAPS.current):'<p class="note">No registered work yet.</p>')+
    '<p class="note">'+esc(!CAPS.on?'The capacity check is off: an admin enters the number of employees in Masters > Manpower > Team capacity. Booked hours are shown.':
      (free==null?'All registered work, whatever the filters.':(free>=0?'Free this year: '+num(free)+' h ≈ '+num(free/HOURS_PER_DAY)+' person-days.':'Over this year by '+num(-free)+' h.')+' All registered work, whatever the filters.'))+'</p></div>';
}
function slideCapacity(L){
  var i=TITLES.indexOf('Capacity and pipeline'),now=new Date(),months=[];
  for(var k=0;k<12;k++)months.push(ym(new Date(now.getFullYear(),now.getMonth()+k,1)));
  var pipe=months.map(function(m){return {label:monthName(m),values:[L.filter(function(p){return runsIn(p,m);}).length,L.filter(function(p){return startsIn(p,m);}).length],drill:'month',key:m};});
  var open=L.filter(function(p){return p.wf!=='verified';}),wait=open.filter(function(p){return p.wf==='pending';}).length,info=open.length-wait;
  var ages=AGES.map(function(a){return {label:a[1],values:[open.filter(function(p){return ageBucket(p)===a[0];}).length],drill:'age',key:a[0]};}).filter(function(r){return r.values[0]>0||r.key!=='unknown';});
  var oldest=open.filter(function(p){return ageDays(p)!=null;}).sort(function(a,b){return ageDays(b)-ageDays(a);}).slice(0,2);
  var t0=iso(now),t90=iso(new Date(now.getTime()+90*864e5));
  var ending=L.filter(function(p){return p.end&&p.end>=t0&&p.end<=t90;}).sort(function(a,b){return a.end.localeCompare(b.end);});
  var cnt=function(v){return num(v);};
  return head(i,L)+'<div class="sgrid">'+capPanel()+
    '<div class="spanel"><h3>Next 12 months: projects running and starting</h3>'+cols(pipe,{fmt:cnt,cls:['ca','cg'],title:'Projects by month'})+
      '<div class="dlegend"><i class="ca"></i>Running <i class="cg"></i>Starting</div></div>'+
    '<div class="spanel"><h3>Review queue: '+num(wait)+' awaiting verification, '+num(info)+' needing information</h3>'+
      (open.length?hbars(ages,{fmt:cnt,cls:'ce',title:'Waiting time of entries not yet verified',W:600,labelW:150}):'<p class="note">Every chosen entry is verified.</p>')+
      (oldest.length?'<ol class="dtop">'+oldest.map(function(p){return '<li class="dd" data-drill="id" data-key="'+esc(p.id)+'" data-label="'+esc(p.name)+'" tabindex="0" role="button"><span>'+esc(cut(p.name,44))+'</span><small>'+esc(WF[p.wf]+' · '+cut(p.dept,22))+' · <b>'+esc(num(ageDays(p))+' days')+'</b></small></li>';}).join('')+'</ol>':'')+'</div>'+
    '<div class="spanel"><h3>Ending in the next 90 days ('+num(ending.length)+')</h3>'+(ending.length?'<ol class="dtop">'+ending.slice(0,4).map(function(p){return '<li class="dd" data-drill="id" data-key="'+esc(p.id)+'" data-label="'+esc(p.name)+'" tabindex="0" role="button"><span>'+esc(cut(p.name,44))+'</span><small>'+esc(cut(p.dept,22)+' · '+(STAT[p.status]||''))+' · <b>'+esc(fmtDate(p.end))+'</b></small></li>';}).join('')+'</ol>'+(ending.length>4?'<p class="note">and '+(ending.length-4)+' more: click a month above to see them all.</p>':''):'<p class="note">None of the chosen projects ends in the next 90 days.</p>')+'</div>'+
    '</div>';
}

/* ---------- drill-down: the projects behind a bar, column or line ---------- */
var DRILL={
  fy:function(p,k){return (p.fy||'Not given')===k;},
  type:function(p,k){return (TYPE[p.type]||p.type||'Not given')===k;},
  dept:function(p,k){return (p.dept||'Not given')===k;},
  id:function(p,k){return p.id===k;},
  month:function(p,k){return runsIn(p,k);},
  age:function(p,k){return p.wf!=='verified'&&ageBucket(p)===k;}
};
var DRILL_NAME={fy:'Financial year',type:'Project type',dept:'Department',id:'Project',month:'Running in',age:'Waiting'};
var DD={rows:[],sort:'av',dir:-1,title:''};
var DCOLS=[['name','Project',0],['dept','Department',0],['fy','FY',0],['a','In-house',1],['b','Benchmark',1],['av','Cost avoided',1],['pd','Person-days',1],['status','Status',0],['wf','Review',0]];
function openDrill(dim,key,label){
  var f=DRILL[dim];if(!f)return;
  DD.rows=chosen().filter(function(p){return f(p,key);});
  DD.title=(DRILL_NAME[dim]||'')+': '+(dim==='fy'?'FY '+key:(dim==='month'?monthName(key):(dim==='dept'||dim==='type'?key:label||key)));
  paintDrill();var d=$('#dDrawer');d.hidden=false;var c=$('#ddClose');if(c)c.focus();
}
function closeDrill(){var d=$('#dDrawer');if(d)d.hidden=true;}
function paintDrill(){
  var v=function(p,k){return k==='av'?p.b-p.a:(k==='status'?STAT[p.status]||'':(k==='wf'?WF[p.wf]||'':p[k]));};
  var rows=DD.rows.slice().sort(function(x,y){var a=v(x,DD.sort),b=v(y,DD.sort);return (typeof a==='number'?a-b:String(a).localeCompare(String(b)))*DD.dir;});
  $('#ddTitle').textContent=DD.title;
  var A=sum(rows,'a'),B=sum(rows,'b');
  $('#ddSum').textContent=rows.length+' project'+(rows.length===1?'':'s')+' · in-house '+money(A)+' · benchmark '+money(B)+' · cost avoided '+money(B-A)+' · '+num(sum(rows,'pd'))+' person-days';
  $('#ddOnly').disabled=!rows.length;
  $('#ddBody').innerHTML=rows.length?'<table class="rep"><thead><tr>'+DCOLS.map(function(c){return '<th'+(c[2]?' class="num"':'')+'><button type="button" class="lnk" data-dsort="'+c[0]+'">'+esc(c[1])+(DD.sort===c[0]?(DD.dir>0?' ▲':' ▼'):'')+'</button></th>';}).join('')+'<th>Estimate</th></tr></thead><tbody>'+
    rows.map(function(p){return '<tr><td title="'+esc(p.name)+'">'+esc(cut(p.name,50))+'</td><td>'+esc(cut(p.dept,22))+'</td><td>'+esc(p.fy)+'</td><td class="num">'+esc(money(p.a))+'</td><td class="num">'+esc(money(p.b))+'</td><td class="num">'+esc(money(p.b-p.a))+'</td><td class="num">'+esc(num(p.pd))+'</td><td>'+esc(STAT[p.status]||'')+'</td><td>'+esc(WF[p.wf]||'')+'</td>'+
      '<td><button type="button" class="btn sm" data-pdf="'+esc(p.id)+'">PDF</button></td></tr>';}).join('')+'</tbody></table>':'<p class="note">No projects.</p>';
}

/* ---------- one-page summary for management (A4, print or PDF) ---------- */
function onePageHTML(){
  var L=chosen(),A=sum(L,'a'),B=sum(L,'b'),pd=sum(L,'pd'),vy=sum(L,'valY'),Y=trendYears(L);
  var c=Y.cur?kpis(L.filter(function(p){return p.fy===Y.cur;})):null,pv=Y.cur?kpis(L.filter(function(p){return p.fy===Y.prev;})):null;
  var byFy=group(L,function(p){return p.fy;},['a','b']).sort(function(x,y){return x.label.localeCompare(y.label);});
  var open=L.filter(function(p){return p.wf!=='verified';}),old=open.filter(function(p){return ageBucket(p)==='older';}).length;
  var t5=top(L,function(p){return p.b-p.a;},5);
  var ps=capPeriods(),cur=null;ps.forEach(function(q){if(CAPS&&q.key===CAPS.current)cur=q;});
  var t=function(l,b,s2){return '<div class="otile"><span>'+esc(l)+'</span><b>'+esc(b)+'</b>'+(s2?'<small>'+esc(s2)+'</small>':'')+'</div>';};
  return '<header class="ohead"><div><span class="oeyebrow">Central Automation – Level 2</span><h1>Project portfolio: summary for management</h1>'+
      '<p>'+esc(L.length+' projects · '+periodText()+(anyFacet()?' · '+facetText():'')+(F.ids.length?' · projects chosen':''))+'</p></div><div class="odate">'+esc(fmtDate(iso(new Date())))+'</div></header>'+
    '<div class="otiles">'+t('Projects',num(L.length),L.filter(function(p){return p.status==='completed';}).length+' completed')+t('In-house cost',money(A),'Central Automation, as recorded')+
      t('Software company price',money(B),'benchmark for the same work')+t('Cost avoided',money(B-A),pct(A,B)+'% below the benchmark')+
      t('Effort',num(pd)+' person-days',num(fte(pd),1)+' FTE-years')+t('Value created',money(vy)+' a year','recorded benefits')+'</div>'+
    (c?'<p class="otrend"><b>FY '+esc(Y.cur)+'</b> against FY '+esc(Y.prev)+': projects '+esc(num(c.n)+' ('+(change(c.n,pv.n,Y.prev)||'same')+')')+
      ' · cost avoided '+esc(money(c.av)+' ('+(change(c.av,pv.av,Y.prev)||'same')+')')+' · person-days '+esc(num(c.pd)+' ('+(change(c.pd,pv.pd,Y.prev)||'same')+')')+'</p>':'')+
    '<div class="ogrid"><section><h2>Cost by financial year, ₹</h2>'+cols(byFy.map(function(g){return {label:'FY '+g.label,values:[g.a,g.b]};}),{title:'Cost by financial year'})+legend()+'</section>'+
      '<section><h2>Team capacity</h2>'+(ps.length?capChart(ps,CAPS.current):'<p class="note">Not available.</p>')+
      '<p class="note">'+esc(cur&&cur.capacity>0?'This year: '+num(cur.booked)+' of '+num(cur.capacity)+' hours booked ('+Math.round(cur.booked/cur.capacity*100)+'%).':(CAPS&&!CAPS.on?'The capacity check is off.':''))+'</p></section></div>'+
    '<section><h2>Largest cost avoided</h2><table class="otab"><thead><tr><th>Project</th><th>Department</th><th>FY</th><th class="num">In-house</th><th class="num">Benchmark</th><th class="num">Cost avoided</th></tr></thead><tbody>'+
      (t5.length?t5.map(function(p){return '<tr><td>'+esc(cut(p.name,48))+'</td><td>'+esc(cut(p.dept,22))+'</td><td>'+esc(p.fy)+'</td><td class="num">'+esc(money(p.a))+'</td><td class="num">'+esc(money(p.b))+'</td><td class="num">'+esc(money(p.b-p.a))+'</td></tr>';}).join(''):'<tr><td colspan="6">None</td></tr>')+'</tbody></table></section>'+
    '<p class="oqueue"><b>Review queue:</b> '+esc(num(open.filter(function(p){return p.wf==='pending';}).length)+' awaiting verification, '+num(open.filter(function(p){return p.wf==='info';}).length)+' needing information'+(old?', '+old+' waiting over 4 weeks':''))+'.</p>'+
    '<footer class="ofoot">Figures are the register\'s recorded values. Benchmark: what a software company would charge for the same work. 1 FTE = '+num(HOURS_PER_FTE)+' hours a year.</footer>';
}
function openOnePage(show){
  var box=$('#dOneBox');box.hidden=!show;
  if(show){$('#dOne').innerHTML=onePageHTML();$('#doClose').focus();}
}

function allTitles(){return V.TITLES.concat(TITLES);}
function paintDeck(){
  var L=chosen(),makers=[slideSummary,slideMoney,slideEffort,slideValue,slideTrends,slideCapacity,slideList],T=allTitles();
  var x=LASTX={esc:esc,num:num,L:L,cats:CATS,photo:photoOf,heading:headingOf,period:F.from||F.to?periodText():'All dates',
    choiceNote:[F.ids.length?'projects chosen':'',facetText()].filter(Boolean).join(' · ')};
  var vis=V.TITLES.map(function(t,i){
    var html;try{html=V.make(i,x);}catch(err){html='<p class="empty">This slide could not be drawn: '+esc(err.message)+'</p>';}
    return '<section class="slide vs" data-idx="'+i+'" aria-label="Slide '+(i+1)+': '+esc(t)+'">'+html+'</section>';});
  var data=makers.map(function(m,i){
    var sec=function(html,pg){return '<section class="slide" data-idx="'+(i+NV)+'"'+(pg!=null?' data-page="'+pg+'"':'')+' aria-label="Slide '+(i+1+NV)+': '+esc(TITLES[i])+(pg?' page '+(pg+1):'')+'">'+html+'</section>';};
    if(!L.length&&i>0&&m!==slideCapacity)return sec(head(i,L)+'<p class="empty">No projects in this choice.</p>');
    if(m===slideList){var P=listPages(L);return P.map(function(rows,k){return sec(slideList(L,rows,P.length,k*LIST_ROWS),k);}).join('');}
    return sec(m(L));});
  $('#dDeck').innerHTML=vis.concat(data).join('');
  LPAGE=Math.min(LPAGE,listCount()-1);
  EDITED=false;setEditing(EDITING);
  if(!L.length)$$('#dDeck .slide')[NV].insertAdjacentHTML('beforeend','<p class="empty">No projects match: widen the period, include projects without dates, or clear the project choice.</p>');
  paintPos();
}
function listCount(){return Math.max(1,$$('#dDeck .slide[data-page]').length);}
function sectionOf(i,pg){return $('#dDeck .slide[data-idx="'+i+'"]'+(i===allTitles().length-1&&$('#dDeck .slide[data-page]')?'[data-page="'+(pg||0)+'"]':''));}
function paintPos(){
  var T=allTitles(),onList=SLIDE===T.length-1,n=listCount();
  $$('.slide').forEach(function(s){s.classList.toggle('on',+s.dataset.idx===SLIDE&&(s.dataset.page==null||+s.dataset.page===LPAGE));});
  $('#dPos').textContent=(SLIDE+1)+' / '+T.length+' · '+T[SLIDE]+(onList&&n>1?' · page '+(LPAGE+1)+' of '+n:'');
  $('#dPager').hidden=!(onList&&n>1);$('#dPgPrev').disabled=LPAGE===0;$('#dPgNext').disabled=LPAGE>=n-1;
  $('#dStrip').innerHTML=T.map(function(t,i){return '<button type="button" data-slide="'+i+'"'+(i===SLIDE?' aria-current="true"':'')+(i===NV?' class="dsep"':'')+'><span>'+(i+1)+'</span>'+esc(t)+'</button>';}).join('');
  $('#dPrev').disabled=SLIDE===0;$('#dNext').disabled=SLIDE===T.length-1;
  paintPres();
}
function $$(s){return Array.prototype.slice.call(document.querySelectorAll(s));}
function go(i){SLIDE=Math.max(0,Math.min(allTitles().length-1,i));paintPos();paintPhotos();paintHeadings();paintPres();armAuto();}
function changed(){saveChoice();paintFilter();paintDeck();}

/* ---------- Edit: change the words and numbers of the slides in place, for a picture; nothing is saved ---------- */
function setEditing(on){
  EDITING=on;
  $$('#dDeck .slide').forEach(function(sl){if(on)sl.setAttribute('contenteditable','true');else sl.removeAttribute('contenteditable');sl.setAttribute('spellcheck','false');});
  $('#dDeck').classList.toggle('editing',on);
  var b=$('#dEdit');b.setAttribute('aria-pressed',String(on));b.textContent=on?'Done editing':'Edit';
  $('#dReset').hidden=!on&&!EDITED;
  $('#dEditNote').hidden=!on;
}
/* ---------- Photos: the header picture of each visual slide, from the library (assets/img) or uploaded in this browser ---------- */
/* The choice ('lib:<file>' or 'up:<id>' per slide) and the uploads are kept in this browser only; nothing is sent to the server. */
var PH_KEY='ca-dashboard.photos',UP_KEY='ca-dashboard.uploads',MAX_UPLOADS=12;
var PH={choice:[],uploads:[]};
function readPhotos(){
  try{var c=JSON.parse(localStorage.getItem(PH_KEY)||'[]');PH.choice=Array.isArray(c)?c:[];}catch(e){PH.choice=[];}
  try{var u=JSON.parse(localStorage.getItem(UP_KEY)||'[]');PH.uploads=Array.isArray(u)?u.filter(function(x){return x&&x.id&&/^data:image\/(jpeg|png|webp);base64,/.test(x.data||'');}):[];}catch(e){PH.uploads=[];}
}
function savePhotos(){try{localStorage.setItem(PH_KEY,JSON.stringify(PH.choice));}catch(e){}}
function srcOf(ref){
  if(!ref)return null;
  if(ref.indexOf('lib:')===0){var f=ref.slice(4);return V.LIBRARY.indexOf(f)>=0?'assets/img/'+f:null;}
  if(ref.indexOf('up:')===0){var u=PH.uploads.filter(function(x){return 'up:'+x.id===ref;})[0];return u?u.data:null;}
  return null;
}
function photoOf(i){return srcOf(PH.choice[i])||'assets/img/'+V.PHOTO[i];}
/* change a slide's photo in place, so words changed with Edit stay */
function setPhoto(i,ref){
  PH.choice[i]=ref;savePhotos();
  var el=sectionOf(i);el=el&&el.querySelector('.vphoto');if(el)el.setAttribute('style',V.photoStyle(photoOf(i)));
  paintPhotos();
}
function phTarget(){return SLIDE<NV?SLIDE:0;}
function paintPhotos(){
  var box=$('#phPanel');if(!box||box.hidden)return;
  var i=phTarget(),cur=PH.choice[i]||'lib:'+V.PHOTO[i];
  $('#phFor').textContent='Photo for slide '+(i+1)+': '+V.TITLES[i]+(SLIDE>=NV?' (the data slides have no photo)':'');
  var tile=function(ref,src,label,removable){return '<button type="button" class="phtile'+(ref===cur?' on':'')+'" data-photo="'+esc(ref)+'" title="'+esc(label)+'" aria-pressed="'+(ref===cur)+'">'+
    '<img src="'+esc(src)+'" alt="'+esc(label)+'" loading="lazy">'+(removable?'<span class="phx" data-unphoto="'+esc(ref)+'" role="button" aria-label="Remove '+esc(label)+'">×</span>':'')+'</button>';};
  $('#phUp').innerHTML=PH.uploads.length?PH.uploads.map(function(u){return tile('up:'+u.id,u.data,u.name||'Uploaded photo',true);}).join(''):'<p class="note">No photos uploaded in this browser yet.</p>';
  $('#phLib').innerHTML=V.LIBRARY.map(function(f){return tile('lib:'+f,'assets/img/'+f,f,false);}).join('');
}
function openPhotos(show){var p=$('#phPanel');p.hidden=!show;$('#dPhotos').setAttribute('aria-expanded',String(show));if(show)paintPhotos();}
function shufflePhotos(){
  var pool=V.LIBRARY.map(function(f){return 'lib:'+f;}).concat(PH.uploads.map(function(u){return 'up:'+u.id;}));
  for(var k=pool.length-1;k>0;k--){var r=Math.floor(Math.random()*(k+1)),t=pool[k];pool[k]=pool[r];pool[r]=t;}
  for(var i=0;i<NV;i++)setPhoto(i,pool[i%pool.length]);
}
/* an uploaded picture is made smaller (at most 1600 px wide, JPEG) so that several fit in the browser's storage */
function uploadPhotos(files){
  var msg=$('#phMsg');msg.textContent='';
  var list=Array.prototype.slice.call(files||[]).filter(function(f){return /^image\//.test(f.type);});
  if(!list.length){msg.textContent='Choose picture files (JPEG, PNG or WebP).';return;}
  var done=list.reduce(function(p,f){return p.then(function(){return new Promise(function(ok){
    var img=new Image(),rd=new FileReader();   // read as data: (the site's Content-Security-Policy allows data: pictures, not blob:)
    img.onload=function(){
      var w=Math.min(1600,img.naturalWidth),h=Math.round(img.naturalHeight*w/img.naturalWidth),c=document.createElement('canvas');c.width=w;c.height=h;
      c.getContext('2d').drawImage(img,0,0,w,h);
      var item={id:Date.now().toString(36)+Math.random().toString(36).slice(2,6),name:f.name.slice(0,80),data:c.toDataURL('image/jpeg',0.82)};
      var next=PH.uploads.concat([item]).slice(-MAX_UPLOADS);
      try{localStorage.setItem(UP_KEY,JSON.stringify(next));PH.uploads=next;setPhoto(phTarget(),'up:'+item.id);}
      catch(e){msg.textContent='"'+f.name+'" could not be kept: the browser storage is full. Remove an uploaded photo and try again.';}
      ok();
    };
    img.onerror=rd.onerror=function(){msg.textContent='"'+f.name+'" is not a picture this browser can read.';ok();};
    rd.onload=function(){img.src=rd.result;};rd.readAsDataURL(f);
  });});},Promise.resolve());
  done.then(function(){$('#phFile').value='';paintPhotos();});
}
function removeUpload(ref){
  PH.uploads=PH.uploads.filter(function(u){return 'up:'+u.id!==ref;});
  try{localStorage.setItem(UP_KEY,JSON.stringify(PH.uploads));}catch(e){}
  for(var i=0;i<NV;i++)if(PH.choice[i]===ref)setPhoto(i,null);
  paintPhotos();
}

/* ---------- Headings: choose each visual slide's heading and subheading, or write your own; kept in this browser ---------- */
/* Saved per slide as {t: option or -1 (own), title, em, s: option or -1 (own), sub}. {words} in braces fill in from the register. */
var HD_KEY='ca-dashboard.headings',HD={};
function readHeadings(){try{var h=JSON.parse(localStorage.getItem(HD_KEY)||'{}');HD=h&&typeof h==='object'?h:{};}catch(e){HD={};}}
function headingOf(i){return HD[i]||null;}
function setHeading(i,h){
  if(h)HD[i]=h;else delete HD[i];
  try{localStorage.setItem(HD_KEY,JSON.stringify(HD));}catch(e){}
  var sec=sectionOf(i),el=sec&&sec.querySelector('.vhead');if(el&&LASTX)el.innerHTML=V.headInner(i,LASTX);   // only the heading changes: Edit changes elsewhere stay
}
function hdTarget(){return SLIDE<NV?SLIDE:0;}
function paintHeadings(){
  var box=$('#hdPanel');if(!box||box.hidden||!LASTX)return;
  var i=hdTarget(),h=HD[i]||{},o=V.options(i,LASTX),ti=h.t==null?0:+h.t,si=h.none?-2:(h.s==null?0:+h.s);
  $('#hdFor').textContent='Heading for slide '+(i+1)+': '+V.TITLES[i]+(SLIDE>=NV?' (the data slides keep their own titles)':'');
  $('#hdTitles').innerHTML=o.titles.map(function(t,k){return '<label class="hdopt"><input type="radio" name="hdT" value="'+k+'"'+(ti===k?' checked':'')+'><span><b>'+esc(t[0])+'</b> <em>'+esc(t[1])+'</em></span></label>';}).join('')+
    '<label class="hdopt own"><input type="radio" name="hdT" value="-1"'+(ti<0?' checked':'')+'><span>Your own: <input type="text" id="hdTitle" placeholder="Heading" value="'+esc(h.title||'')+'" maxlength="80">'+
    '<input type="text" id="hdEm" placeholder="Coloured part (optional)" value="'+esc(h.em||'')+'" maxlength="100"></span></label>';
  $('#hdSubs').innerHTML=o.subs.map(function(t,k){return '<label class="hdopt"><input type="radio" name="hdS" value="'+k+'"'+(si===k?' checked':'')+'><span>'+esc(t)+'</span></label>';}).join('')+
    '<label class="hdopt own"><input type="radio" name="hdS" value="-1"'+(si<0?' checked':'')+'><span>Your own: <input type="text" id="hdSub" placeholder="Subheading" value="'+esc(h.sub||'')+'" maxlength="200"></span></label>'+
    '<label class="hdopt"><input type="radio" name="hdS" value="-2"'+(si===-2?' checked':'')+'><span>No subheading</span></label>';
  $('#hdTokens').innerHTML='Fill in from the register: '+V.TOKENS.map(function(k){return '<button type="button" class="lnk" data-token="{'+k+'}">{'+k+'}</button>';}).join(' ');
}
/* read the panel into the slide's choice */
function hdApply(){
  var i=hdTarget(),t=$('input[name="hdT"]:checked'),s2=$('input[name="hdS"]:checked');
  var h={t:t?+t.value:0,title:$('#hdTitle').value.trim(),em:$('#hdEm').value.trim(),s:s2?+s2.value:0,sub:$('#hdSub').value.trim()};
  if(h.s===-2){h.s=-1;h.sub='';h.none=1;}
  setHeading(i,h.t===0&&h.s===0&&!h.title&&!h.em&&!h.sub?null:h);
}
function openHeadings(show){var p=$('#hdPanel');p.hidden=!show;$('#dHeads').setAttribute('aria-expanded',String(show));if(show){openPhotos(false);paintHeadings();}}
var HD_FOCUS=null;   // the text box a {word} button goes into

/* ---------- download a slide as a picture (1920 x 1080 PNG) ---------- */
var h2cPromise=null;
function h2c(){
  if(window.html2canvas)return Promise.resolve(window.html2canvas);
  if(!h2cPromise)h2cPromise=new Promise(function(ok,fail){var s=document.createElement('script');s.src='assets/js/vendor/html2canvas.min.js';
    s.onload=function(){ok(window.html2canvas);};s.onerror=function(){h2cPromise=null;fail(new Error('The picture library could not be loaded.'));};document.head.appendChild(s);});
  return h2cPromise;
}
/* SVG is drawn from its own markup, without the page's styles: copy the computed colours and fonts onto each element first */
function inlineSvg(root){
  Array.prototype.forEach.call(root.querySelectorAll('svg'),function(svg){
    [svg].concat(Array.prototype.slice.call(svg.querySelectorAll('*'))).forEach(function(el){
      var cs=getComputedStyle(el),st=['fill','stroke','stroke-width','opacity','font-size','font-weight','font-family','color','stop-color','stop-opacity'].map(function(k){return k+':'+cs.getPropertyValue(k);}).join(';');
      el.setAttribute('style',st+';'+(el.getAttribute('style')||''));
    });
    var r=svg.getBoundingClientRect();svg.setAttribute('width',r.width);svg.setAttribute('height',r.height);
  });
}
/* a copy of the element drawn off screen: a slide at 1920 x 1080, or (page) the one-page summary at A4 width */
function captureCanvas(src,page){
  return h2c().then(function(html2canvas){
    var host=document.createElement('div'),c=src.cloneNode(true);
    host.className='pngHost';if(page)host.style.width='794px';
    if(!page)c.classList.add('on','cap');c.removeAttribute('aria-label');c.removeAttribute('contenteditable');c.removeAttribute('id');host.appendChild(c);document.body.appendChild(host);
    return (document.fonts&&document.fonts.ready?document.fonts.ready:Promise.resolve()).then(function(){
      inlineSvg(c);
      var bg=getComputedStyle(c).backgroundColor;bg=bg&&bg!=='rgba(0, 0, 0, 0)'?bg:'#ffffff';
      return page?html2canvas(c,{scale:2,width:794,windowWidth:794,backgroundColor:bg,logging:false})
        :html2canvas(c,{scale:1,width:1920,height:1080,windowWidth:1920,backgroundColor:bg,logging:false});
    }).then(function(canvas){host.remove();return canvas;},function(err){host.remove();throw err;});
  });
}
function capture(src){return captureCanvas(src).then(function(canvas){return new Promise(function(ok){canvas.toBlob(ok,'image/png');});});}
/* jsPDF, from this site, loaded on first use */
var pdfLib=null;
function jspdf(){
  if(window.jspdf&&window.jspdf.jsPDF)return Promise.resolve(window.jspdf.jsPDF);
  if(!pdfLib)pdfLib=new Promise(function(ok,fail){var s2=document.createElement('script');s2.src='assets/js/vendor/jspdf.umd.min.js';
    s2.onload=function(){ok(window.jspdf.jsPDF);};s2.onerror=function(){pdfLib=null;fail(new Error('The PDF library could not be loaded.'));};document.head.appendChild(s2);});
  return pdfLib;
}
/* every slide (and every page of the project list) as one 16:9 page of a PDF */
function downloadPdf(){
  var list=$$('#dDeck .slide'),bs=[$('#dPng'),$('#dPngAll'),$('#dPdfAll')];bs.forEach(function(b){if(b)b.disabled=true;});
  jspdf().then(function(JsPDF){
    var pdf=new JsPDF({unit:'mm',format:[338.67,190.5],orientation:'landscape',compress:true}),n=0;
    return list.reduce(function(p,sec){return p.then(function(){pngMsg('Making the PDF: slide '+(++n)+' of '+list.length+'…');
      return captureCanvas(sec).then(function(canvas){if(n>1)pdf.addPage([338.67,190.5],'landscape');pdf.addImage(canvas.toDataURL('image/jpeg',0.9),'JPEG',0,0,338.67,190.5);});});},Promise.resolve())
      .then(function(){pdf.save('CA-dashboard-'+iso(new Date())+'.pdf');pngMsg('PDF downloaded: '+list.length+' pages.');setTimeout(function(){pngMsg('');},5000);});
  }).catch(function(err){pngMsg('The PDF could not be made: '+err.message);}).then(function(){bs.forEach(function(b){if(b)b.disabled=false;});});
}
function onePagePdf(){
  var b=$('#doPdf');b.disabled=true;
  Promise.all([jspdf(),Promise.resolve()]).then(function(r){
    return captureCanvas($('#dOne'),true).then(function(canvas){
      var pdf=new r[0]({unit:'mm',format:'a4',orientation:'portrait',compress:true}),w=210,h=Math.min(297,canvas.height*w/canvas.width);
      pdf.addImage(canvas.toDataURL('image/jpeg',0.92),'JPEG',0,0,w,h);pdf.save('CA-portfolio-summary-'+iso(new Date())+'.pdf');
    });
  }).catch(function(err){alert('The PDF could not be made: '+err.message);}).then(function(){b.disabled=false;});
}

/* ---------- present: full screen, auto-advance ---------- */
var AUTO=0,AUTO_T=null,PAUSED=false,BAR_T=null;
function presenting(){var st=$('#dStage');return !!st&&document.fullscreenElement===st;}
function present(){var st=$('#dStage');if(document.fullscreenElement)document.exitFullscreen();else if(st.requestFullscreen)st.requestFullscreen().catch(function(){});}
function armAuto(){clearTimeout(AUTO_T);AUTO_T=null;if(AUTO>0&&!PAUSED&&presenting())AUTO_T=setTimeout(advance,AUTO*1000);}
function advance(){
  var T=allTitles();
  if(SLIDE===T.length-1&&LPAGE<listCount()-1){LPAGE++;paintPos();armAuto();}
  else if(SLIDE<T.length-1)go(SLIDE+1);
  else{LPAGE=0;go(0);}   // round again
}
function showBar(){var st=$('#dStage');st.classList.add('showbar');clearTimeout(BAR_T);BAR_T=setTimeout(function(){st.classList.remove('showbar');},2500);}
function paintPres(){
  var T=allTitles(),pos=$('#dpPos');if(!pos)return;
  pos.textContent=(SLIDE+1)+' / '+T.length+' · '+T[SLIDE];
  $('#dpDots').innerHTML=T.map(function(t,i){return '<button type="button" data-slide="'+i+'" class="dot'+(i===SLIDE?' on':'')+'" aria-label="Slide '+(i+1)+': '+esc(t)+'"></button>';}).join('');
  $('#dpPause').textContent=PAUSED?'Resume':'Pause';$('#dpPause').disabled=!AUTO;
}
function pngName(sec){
  var i=+sec.dataset.idx,t=allTitles()[i].toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''),pg=sec.dataset.page;
  return 'CA-dashboard-'+(i<9?'0':'')+(i+1)+'-'+t+(pg!=null&&listCount()>1?'-page-'+(+pg+1):'')+'-'+iso(new Date())+'.png';
}
function saveBlob(blob,name){var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();
  setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},2000);}
function pngMsg(t){var el=$('#pdfMsg');el.hidden=!t;el.textContent=t||'';}
/* list: the slide sections to save, each as its own picture (the project list gives one per page) */
function downloadPng(list){
  var bs=[$('#dPng'),$('#dPngAll')];bs.forEach(function(b){b.disabled=true;});
  var n=0,run=list.reduce(function(p,sec){return p.then(function(){pngMsg('Making the picture of slide '+(+sec.dataset.idx+1)+(list.length>1?' ('+(++n)+' of '+list.length+')':'')+'…');
    return capture(sec).then(function(blob){saveBlob(blob,pngName(sec));});});},Promise.resolve());
  run.then(function(){pngMsg(list.length>1?list.length+' pictures downloaded (1920 x 1080).':'Picture downloaded (1920 x 1080): paste it into a slide.');setTimeout(function(){pngMsg('');},5000);},
    function(err){pngMsg('The picture could not be made: '+err.message);}).then(function(){bs.forEach(function(b){b.disabled=false;});});
}

/* ---------- events ---------- */
document.addEventListener('click',function(e){
  var dd=e.target.closest&&e.target.closest('[data-drill]');
  if(dd&&!EDITING&&!e.target.closest('button')){openDrill(dd.dataset.drill,dd.dataset.key,dd.dataset.label);return;}
  var t=e.target.closest&&e.target.closest('button,input');if(!t)return;
  if(t.id==='ddClose'){closeDrill();return;}
  if(t.id==='ddOnly'){F.ids=DD.rows.map(function(p){return p.id;});closeDrill();changed();return;}
  if(t.dataset.dsort){var k=t.dataset.dsort;if(DD.sort===k)DD.dir=-DD.dir;else{DD.sort=k;DD.dir=['a','b','av','pd'].indexOf(k)>=0?-1:1;}paintDrill();return;}
  if(t.dataset.fbtn){openFacet(FOPEN===t.dataset.fbtn?null:t.dataset.fbtn);return;}
  if(t.dataset.fclear){F[t.dataset.fclear]=[];changed();return;}
  if(t.dataset.unf){F[t.dataset.unf]=F[t.dataset.unf].filter(function(v){return v!==t.dataset.v;});changed();return;}
  if(t.id==='dClearF'){FACETS.forEach(function(f){F[f.k]=[];});FOPEN=null;changed();return;}
  if(t.id==='dPdfAll'){downloadPdf();return;}
  if(t.id==='dOnePage'){openOnePage(true);return;}
  if(t.id==='doClose'){openOnePage(false);return;}
  if(t.id==='doPrint'){printOnePage(true);window.print();return;}
  if(t.id==='doPdf'){onePagePdf();return;}
  if(t.id==='dpPrev'){go(SLIDE-1);return;}
  if(t.id==='dpNext'){advance();return;}
  if(t.id==='dpPause'){PAUSED=!PAUSED;paintPres();armAuto();return;}
  if(t.id==='dpExit'){if(document.fullscreenElement)document.exitFullscreen();return;}
  if(t.dataset.slide!=null){go(+t.dataset.slide);return;}
  if(t.id==='dPrev'){go(SLIDE-1);return;}
  if(t.id==='dNext'){go(SLIDE+1);return;}
  if(t.id==='dPgPrev'||t.id==='dPgNext'){LPAGE=Math.max(0,Math.min(listCount()-1,LPAGE+(t.id==='dPgNext'?1:-1)));paintPos();return;}
  if(t.id==='dPresent'){present();return;}
  if(t.id==='dPrint'){window.print();return;}
  if(t.id==='dPng'){downloadPng([sectionOf(SLIDE,LPAGE)]);return;}
  if(t.id==='dPngAll'){downloadPng($$('#dDeck .slide'));return;}
  if(t.id==='dEdit'){setEditing(!EDITING);if(EDITING){var on=$('#dDeck .slide.on');if(on)on.focus();}return;}
  if(t.id==='dReset'){paintDeck();return;}
  if(t.id==='dPhotos'){openPhotos($('#phPanel').hidden);if(!$('#phPanel').hidden)openHeadings(false);return;}
  if(t.id==='dHeads'){openHeadings($('#hdPanel').hidden);return;}
  if(t.id==='hdClose'){openHeadings(false);return;}
  if(t.id==='hdDefault'){setHeading(hdTarget(),null);paintHeadings();return;}
  if(t.id==='hdAllDefault'){for(var q=0;q<NV;q++)setHeading(q,null);paintHeadings();return;}
  if(t.dataset.token){var box=HD_FOCUS||$('#hdTitle'),at=box.selectionStart==null?box.value.length:box.selectionStart;
    box.value=box.value.slice(0,at)+t.dataset.token+box.value.slice(box.selectionEnd==null?at:box.selectionEnd);box.focus();
    var own=box.closest('.hdopt').querySelector('input[type=radio]');own.checked=true;hdApply();return;}
  if(t.id==='phClose'){openPhotos(false);return;}
  if(t.id==='phShuffle'){shufflePhotos();return;}
  if(t.id==='phDefault'){for(var k=0;k<NV;k++)setPhoto(k,null);return;}
  if(t.id==='phUpload'){$('#phFile').click();return;}
  if(e.target.dataset&&e.target.dataset.unphoto){removeUpload(e.target.dataset.unphoto);return;}
  if(t.dataset.photo){setPhoto(phTarget(),t.dataset.photo);return;}
  if(t.closest('#dDeck')&&EDITING)return;   // a click while editing places the cursor, nothing else
  if(t.id==='dPickBtn'){var p=$('#dPanel'),open=p.hidden;p.hidden=!open;t.setAttribute('aria-expanded',String(open));if(open)$('#dSearch').focus();return;}
  if(t.id==='dAll'){var have={};F.ids.forEach(function(i){have[i]=1;});$$('#dList [data-pick]').forEach(function(c){if(!have[c.dataset.pick]){F.ids.push(c.dataset.pick);have[c.dataset.pick]=1;}});changed();return;}
  if(t.id==='dNone'||t.id==='dNone2'){F.ids=[];changed();return;}
  if(t.dataset.unpick){F.ids=F.ids.filter(function(i){return i!==t.dataset.unpick;});changed();return;}
  if(t.dataset.preset){
    var now=new Date(),y=now.getUTCMonth()>=3?now.getUTCFullYear():now.getUTCFullYear()-1;
    if(t.dataset.preset==='fy'){F.from=y+'-04-01';F.to=(y+1)+'-03-31';}
    else if(t.dataset.preset==='12m'){var a=new Date(now);a.setFullYear(a.getFullYear()-1);F.from=iso(a);F.to=iso(now);}
    else{F.from='';F.to='';}
    changed();return;
  }
});
document.addEventListener('change',function(e){
  var t=e.target;
  if(t.dataset&&t.dataset.pick){
    if(t.checked){if(F.ids.indexOf(t.dataset.pick)<0)F.ids.push(t.dataset.pick);}else F.ids=F.ids.filter(function(i){return i!==t.dataset.pick;});
    saveChoice();var keep=$('#dList').scrollTop;paintFilter();$('#dList').scrollTop=keep;paintDeck();return;
  }
  if(t.id==='dFrom'||t.id==='dTo'){
    F[t.id==='dFrom'?'from':'to']=t.value||'';
    if(F.from&&F.to&&F.to<F.from){var x=F.from;F.from=F.to;F.to=x;}
    changed();return;
  }
  if(t.id==='dUndated'){F.undated=t.checked;changed();return;}
  if(t.id==='phFile'){uploadPhotos(t.files);return;}
  if(t.name==='hdT'||t.name==='hdS'){hdApply();return;}
  if(t.dataset&&t.dataset.fval){var fk=t.dataset.fval,lst=F[fk];
    if(t.checked){if(lst.indexOf(t.value)<0)lst.push(t.value);}else F[fk]=lst.filter(function(v){return v!==t.value;});
    saveChoice();paintFilter();paintDeck();return;}
  if(t.id==='dpAuto'){AUTO=+t.value||0;PAUSED=false;paintPres();armAuto();return;}
});
document.addEventListener('input',function(e){
  if(e.target.id==='dSearch'){F.q=e.target.value;paintList();return;}
  if(EDITING&&e.target.closest&&e.target.closest('#dDeck')){EDITED=true;$('#dReset').hidden=false;}
  if(e.target.closest&&e.target.closest('#hdPanel')&&e.target.type==='text'){var own=e.target.closest('.hdopt').querySelector('input[type=radio]');own.checked=true;hdApply();}
});
document.addEventListener('keydown',function(e){
  if(e.key==='Escape'){
    if(!$('#dOneBox').hidden){openOnePage(false);return;}
    if(!$('#dDrawer').hidden){closeDrill();return;}
    if(FOPEN){openFacet(null);return;}
  }
  var tag=(e.target.tagName||'').toLowerCase();if(tag==='input'||tag==='select'||tag==='textarea'||e.target.isContentEditable)return;
  if((e.key==='Enter'||e.key===' ')&&e.target.dataset&&e.target.dataset.drill&&!EDITING){openDrill(e.target.dataset.drill,e.target.dataset.key,e.target.dataset.label);e.preventDefault();return;}
  if(!$('#dDrawer').hidden||!$('#dOneBox').hidden)return;
  if((e.key==='p'||e.key==='P')&&presenting()&&AUTO){PAUSED=!PAUSED;paintPres();armAuto();showBar();return;}
  var onList=SLIDE===allTitles().length-1;
  if(e.key==='ArrowRight'||e.key==='PageDown'){if(onList&&LPAGE<listCount()-1){LPAGE++;paintPos();armAuto();}else go(SLIDE+1);e.preventDefault();}
  else if(e.key==='ArrowLeft'||e.key==='PageUp'){if(onList&&LPAGE>0){LPAGE--;paintPos();}else go(SLIDE-1);e.preventDefault();}
  else if(e.key==='Home'){go(0);}else if(e.key==='End'){go(allTitles().length-1);}
  else if(e.key==='Escape'){var p=$('#dPanel');if(p&&!p.hidden){p.hidden=true;$('#dPickBtn').setAttribute('aria-expanded','false');}}
});
/* a click outside the project list closes it */
document.addEventListener('mousedown',function(e){var pk=$('.dpick'),p=$('#dPanel');if(p&&!p.hidden&&pk&&!pk.contains(e.target)){p.hidden=true;$('#dPickBtn').setAttribute('aria-expanded','false');}
  if(FOPEN&&!(e.target.closest&&e.target.closest('.dfacet')))openFacet(null);});
/* presenting: the bar shows while the mouse moves, and a move puts off the next automatic slide */
document.addEventListener('fullscreenchange',function(){var st=$('#dStage');if(!st)return;var on=presenting();st.classList.toggle('presenting',on);
  if(on){showBar();paintPres();armAuto();}else{clearTimeout(AUTO_T);AUTO_T=null;}});
document.addEventListener('mousemove',function(){if(presenting()){showBar();armAuto();}});
/* the summary prints alone on one portrait A4 page (the slides print landscape) */
function printOnePage(on){
  document.body.classList.toggle('print-one',on);
  var st=document.getElementById('onePageCss');
  if(on&&!st){st=document.createElement('style');st.id='onePageCss';st.textContent='@media print{@page{size:A4 portrait;margin:0}}';document.head.appendChild(st);}
  if(!on&&st)st.remove();
}
window.addEventListener('afterprint',function(){printOnePage(false);});

/* ---------- theme (same stored choice as the other pages) ---------- */
(function(){
  var KEY='ca-estimator.theme';
  function setTheme(t){
    document.documentElement.setAttribute('data-theme',t);
    $$('[data-theme-set]').forEach(function(b){b.setAttribute('aria-pressed',String(b.getAttribute('data-theme-set')===t));});
    try{localStorage.setItem(KEY,t);}catch(e){}
  }
  var seg=document.querySelector('.seg');
  if(seg)seg.addEventListener('click',function(e){var b=e.target.closest('[data-theme-set]');if(b)setTheme(b.getAttribute('data-theme-set'));});
  var t0='light';try{t0=localStorage.getItem(KEY)||'light';}catch(e){}
  setTheme(t0);
})();

/* ---------- start ---------- */
say('Loading the register…');
load().then(function(j){
  ME=j.me||{};
  if(ME.isAdmin===false){say('Only admins see the Dashboard: it shows the costs of every project.');return;}
  ALL=((j.projects)||[]).map(shape);
  CATS=j.valueCats||{};
  readPhotos();readHeadings();
  document.addEventListener('focusin',function(e){if(e.target.closest&&e.target.closest('#hdPanel')&&e.target.type==='text')HD_FOCUS=e.target;});
  readChoice();
  say('');$('#dApp').hidden=false;
  paintFilter();paintDeck();
  getJson('capacity').then(function(c){CAPS=c;paintDeck();},function(){CAPS=null;});
}).catch(function(e){say((e&&e.message)||'The register could not be read.');});
})();
