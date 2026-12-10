const { chromium } = require('playwright');
// Run against the static copy of the site (aspx turned into html) on port 8791, as a normal user with sample entries.
const BASE = 'http://localhost:8791/SW_CostModel/web/';
const st = JSON.stringify({ name: 'Conveyor tracking app', reg: { fy: '2026-27', kind: 'new' } });
const mk = (id, name, wf, at) => ({ _id: id, name, fy: '2026-27', kind: 'new', wf, by: 'usr', at, personDays: 120, valueYearly: 50000, state: st, costed: false, log: [] });
const mine = [Object.assign(mk('e1','Conveyor tracking app','info','2026-11-20T10:00:00Z'),{log:[{t:'info',by:'adm',text:'Please add the department'}]}), mk('e2','Shift report automation','pending','2026-12-02T10:00:00Z'), Object.assign(mk('e3','Energy dashboard','verified','2026-10-01T10:00:00Z'),{verifiedBy:'adm',verifiedAt:'2026-10-15T10:00:00Z'})];
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 2 })).newPage();
  p.on('pageerror', e => console.log('ERR', e.message));
  await p.route('**/api/estimator.ashx*', r => {
    const a = new URL(r.request().url()).searchParams.get('action'); const j = o => r.fulfill({ contentType: 'application/json', body: JSON.stringify(o) });
    if (a === 'capacity') return j({ on: false, periods: [] });
    if (a === 'projects') return j({ projects: mine, names: { usr: { name: 'You' }, adm: { name: 'Admin' } }, sig: 's' });
    return j({ me: { id: 'usr', name: 'You', isAdmin: false, selfVerify: false }, masters: {}, register: { projects: mine, names: { usr: { name: 'You' }, adm: { name: 'Admin' } }, sig: 's' } });
  });
  await p.goto(BASE + 'project_registry.html'); await p.waitForTimeout(1500);
  await p.locator('#mineHost table').screenshot({ path: (process.argv[2]||__dirname) + '/mine.png' });
  await p.fill('[data-path="name"]', 'Conveyor tracking app');
  await p.evaluate(()=>{document.getElementById('mineHost').hidden=true;var x=document.getElementById('strip');if(x)x.style.display='none';document.querySelectorAll('[data-panel=basics]>h2,[data-panel=basics]>p.lead').forEach(function(e){e.style.display='none';});});
  await p.waitForTimeout(200);
  const a = await p.locator('.steps, #steps, [class*=step]').first().boundingBox();
  const c = await p.locator('[data-path="reg.end"]').boundingBox();
  console.log(JSON.stringify(a), JSON.stringify(c));
  await p.screenshot({ path: (process.argv[2]||__dirname) + '/basics.png', clip: { x: a.x, y: a.y, width: 1140, height: c.y + c.height + 6 - a.y } });
  await p.screenshot({ path: (process.argv[2]||__dirname) + '/reg-full.png', fullPage: true });
  await b.close();
})();
