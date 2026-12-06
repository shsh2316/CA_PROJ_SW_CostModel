/* ==================================================================
   Builds the 5-slide PowerPoint for the costing team: the three ways Central Automation shows what a project
   built in-house would have cost from outside, and how the estimator's benchmark was built and cross-checked.
     1 The challenge and the three ways   2 Ways 1 and 2: savings backed by a quotation   3 Way 3: the Project Cost Estimator
     4 How the benchmark was built (the industry's cost build-up)   5 Role by role: our rates against the market

   Usage (Node 18+; needs pptxgenjs:  npm install pptxgenjs):
     node build_cost_methods_deck.js <CA_Projects_..._data.json> <output.pptx> ["December 2026"]

   Slide 3's portfolio totals come from the data JSON written by derive_ca_projects_deck.js. Slides 4 and 5 carry the public reference figures
   gathered in December 2026 (docs/Benchmark_Costing_Comparison_Dec2026.pdf; salary platforms Glassdoor, AmbitionBox, PayScale, Levels.fyi):
   update them in this file when they are checked again. Ways 1 and 2 show formulas and a blank worked layout, no invented example numbers.
   Each slide carries speaker notes.
   ================================================================== */
'use strict';
const pptxgen = require('pptxgenjs');
const fs = require('fs');

const [dataPath, outPptx, dateText] = process.argv.slice(2);
if (!dataPath || !outPptx) { console.error('Usage: node build_cost_methods_deck.js <data.json> <output.pptx> [date text]'); process.exit(2); }
const D = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
const WHEN = dateText || new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

const C = { navy: '0B1F4D', blue: '1E40AF', teal: '0F766E', tealSoft: 'E6F4F1', orange: 'C2410C', orangeSoft: 'FFF1E6', navySoft: 'E8EDF7',
  ink: '0F172A', mut: '475569', line: 'D5DCE4', soft: 'F1F5F9', white: 'FFFFFF', green: '047857', greenSoft: 'E7F6EF' };
const FONT = 'Calibri';
const fCr = (n) => '₹' + (n / 1e7).toFixed(1) + ' Cr';
const T = D.total, avoided = T.tcoB - T.tco, pctLower = Math.round((1 - T.tco / T.tcoB) * 100);

const pres = new pptxgen();
pres.layout = 'LAYOUT_WIDE';   // 13.33 x 7.5 in
pres.author = 'Central Automation';
pres.title = 'How Central Automation shows the cost of in-house development';

/* ---------- shared pieces ---------- */
function frame(s, n, title, sub) {
  s.background = { color: C.white };
  s.addText('CENTRAL AUTOMATION  ·  LEVEL 2', { x: 0.55, y: 0.32, w: 8, h: 0.3, fontFace: FONT, fontSize: 10, color: C.mut, charSpacing: 4 });
  s.addText(title, { x: 0.55, y: 0.6, w: 12.2, h: 0.75, fontFace: FONT, fontSize: 30, bold: true, color: C.navy, margin: 0 });
  if (sub) s.addText(sub, { x: 0.55, y: 1.33, w: 12.2, h: 0.4, fontFace: FONT, fontSize: 14, color: C.mut, margin: 0 });
  s.addShape(pres.ShapeType.line, { x: 0.55, y: 7.02, w: 12.23, h: 0, line: { color: C.line, width: 0.75 } });
  s.addText('Central Automation  ·  How we show the cost of in-house development  ·  ' + WHEN, { x: 0.55, y: 7.06, w: 10, h: 0.3, fontFace: FONT, fontSize: 9, color: C.mut, margin: 0 });
  s.addText(n + ' / 5', { x: 11.78, y: 7.06, w: 1, h: 0.3, fontFace: FONT, fontSize: 9, color: C.mut, align: 'right', margin: 0 });
}
function badge(s, x, y, d, num, color) {
  s.addShape(pres.ShapeType.ellipse, { x, y, w: d, h: d, fill: { color }, line: { color: C.white, width: 2 } });
  s.addText(String(num), { x, y, w: d, h: d, fontFace: FONT, fontSize: d * 26, bold: true, color: C.white, align: 'center', valign: 'middle', margin: 0 });
}
function card(s, x, y, w, h, fill, line) {
  s.addShape(pres.ShapeType.roundRect, { x, y, w, h, fill: { color: fill || C.white }, line: { color: line || C.line, width: 1 }, rectRadius: 0.08,
    shadow: { type: 'outer', blur: 4, offset: 1.5, angle: 90, color: '000000', opacity: 0.12 } });
}
function header(s, x, y, w, color, num, title, sub) {
  s.addShape(pres.ShapeType.rect, { x, y, w, h: 0.78, fill: { color }, line: { color } });
  badge(s, x + 0.14, y + 0.12, 0.54, num, color);
  s.addText([{ text: title, options: { bold: true, fontSize: 16, color: C.white, breakLine: true } }, { text: sub, options: { fontSize: 11, color: 'E2E8F0' } }],
    { x: x + 0.78, y: y + 0.04, w: w - 0.9, h: 0.7, fontFace: FONT, valign: 'middle', margin: 0 });
}
function strength(s, x, y, level, label, color) {   // three bars, `level` of them filled
  for (let i = 0; i < 3; i++) s.addShape(pres.ShapeType.rect, { x: x + i * 0.26, y: y + (2 - i) * 0.07, w: 0.2, h: 0.18 + i * 0.07, fill: { color: i < level ? color : C.line }, line: { color: i < level ? color : C.line } });
  s.addText(label, { x: x + 0.85, y: y - 0.02, w: 2.6, h: 0.36, fontFace: FONT, fontSize: 11, bold: true, color, valign: 'middle', margin: 0 });
}
const bullets = (items, opt) => items.map((t, i) => ({ text: t, options: Object.assign({ bullet: { code: '25AA', indent: 13 }, breakLine: i < items.length - 1, paraSpaceAfter: 4 }, opt || {}) }));

/* ---------- slide 1: the challenge and the three ways ---------- */
{
  const s = pres.addSlide();
  frame(s, 1, 'Showing the value of in-house development', 'Three ways Central Automation shows what a project would have cost from outside');
  // who we are / the challenge
  card(s, 0.55, 1.95, 3.55, 4.25, C.soft, C.soft);
  s.addText([
    { text: 'Who we are', options: { bold: true, fontSize: 15, color: C.navy, breakLine: true } },
    { text: 'Level 2 process automation for the steel business, and the applications, interfaces, web portals and their maintenance that go with it, for plants across India within the company.', options: { fontSize: 12, color: C.ink, breakLine: true, paraSpaceAfter: 10 } },
    { text: 'The challenge', options: { bold: true, fontSize: 15, color: C.navy, breakLine: true } },
    { text: 'Work done in-house has no invoice. To show its value we show what the same work would cost from outside, and keep the evidence that supports it.', options: { fontSize: 12, color: C.ink } },
  ], { x: 0.75, y: 2.1, w: 3.15, h: 3.95, fontFace: FONT, valign: 'top', margin: 0, paraSpaceAfter: 4 });
  // the three ways
  const ways = [
    { n: 1, color: C.orange, soft: C.orangeSoft, title: 'Direct cost saving', when: 'A vendor quoted for this application; we built it in-house.', formula: 'Vendor quotation − in-house cost', evid: 'The vendor’s quotation and our cost sheet', lvl: 3, lab: 'Strongest evidence' },
    { n: 2, color: C.teal, soft: C.tealSoft, title: 'Reference quotation', when: 'We built it; a quotation exists for a similar application.', formula: 'Reference quotation, adjusted for scope − in-house cost', evid: 'The reference quotation and a scope comparison', lvl: 2, lab: 'Strong, with scope shown' },
    { n: 3, color: C.navy, soft: C.navySoft, title: 'Project Cost Estimator', when: 'No quotation exists for this or a similar application.', formula: 'Software-company benchmark − in-house cost, from the same scope', evid: 'The estimate, its rates and its verification history', lvl: 1, lab: 'Standard rates, controlled' },
  ];
  ways.forEach((w, i) => {
    const x = 4.35 + i * 2.85, y = 1.95, cw = 2.68;
    card(s, x, y, cw, 4.25);
    s.addShape(pres.ShapeType.rect, { x, y, w: cw, h: 0.09, fill: { color: w.color }, line: { color: w.color } });
    badge(s, x + 0.18, y + 0.28, 0.55, w.n, w.color);
    s.addText(w.title, { x: x + 0.82, y: y + 0.25, w: cw - 0.92, h: 0.62, fontFace: FONT, fontSize: 15, bold: true, color: w.color, valign: 'middle', margin: 0 });
    s.addText([{ text: 'When', options: { bold: true, color: C.mut, fontSize: 10, breakLine: true } }, { text: w.when, options: { color: C.ink, fontSize: 12 } }],
      { x: x + 0.18, y: y + 1.0, w: cw - 0.36, h: 0.85, fontFace: FONT, valign: 'top', margin: 0 });
    s.addShape(pres.ShapeType.roundRect, { x: x + 0.18, y: y + 1.9, w: cw - 0.36, h: 0.95, fill: { color: w.soft }, line: { color: w.soft }, rectRadius: 0.06 });
    s.addText([{ text: 'Saving =', options: { bold: true, color: w.color, fontSize: 11, breakLine: true } }, { text: w.formula, options: { bold: true, color: C.ink, fontSize: 12 } }],
      { x: x + 0.28, y: y + 1.95, w: cw - 0.56, h: 0.85, fontFace: FONT, valign: 'middle', margin: 0 });
    s.addText([{ text: 'Evidence kept', options: { bold: true, color: C.mut, fontSize: 10, breakLine: true } }, { text: w.evid, options: { color: C.ink, fontSize: 12 } }],
      { x: x + 0.18, y: y + 2.98, w: cw - 0.36, h: 0.7, fontFace: FONT, valign: 'top', margin: 0 });
    strength(s, x + 0.18, y + 3.78, w.lvl, w.lab, w.color);
  });
  // decision strip
  s.addShape(pres.ShapeType.roundRect, { x: 0.55, y: 6.35, w: 12.23, h: 0.52, fill: { color: C.navy }, line: { color: C.navy }, rectRadius: 0.06 });
  s.addText([
    { text: 'Which way?   ', options: { bold: true } },
    { text: 'A vendor quotation for this application → Way 1     ·     No, but one for a similar application → Way 2     ·     Neither → Way 3' },
  ], { x: 0.75, y: 6.35, w: 11.9, h: 0.52, fontFace: FONT, fontSize: 13, color: C.white, valign: 'middle', margin: 0 });
  s.addNotes([
    'Central Automation is the Level 2 process automation team for the steel business. Alongside Level 2 we build applications, interfaces and web portals, and maintain them, for plants across India within the company.',
    'Our challenge: when we build something in-house there is no invoice, so its value is invisible unless we show what the same work would have cost from outside.',
    'We show that in one of three ways, and we always use the strongest one available.',
    'Way 1, direct cost saving: a vendor actually quoted for this application and we built it ourselves. The saving is the quotation minus our in-house cost.',
    'Way 2, reference quotation: there is no quotation for this exact application, but there is one for a similar application, from another plant, a vendor offer or an earlier tender. We adjust it for the difference in scope and compare.',
    'Way 3, the Project Cost Estimator: when there is no quotation at all, the estimator costs the same scope twice, once at our in-house rates and once at a software company’s rates.',
  ].join('\n\n'));
}

/* ---------- slide 2: ways 1 and 2 ---------- */
{
  const s = pres.addSlide();
  frame(s, 2, 'Ways 1 and 2: savings backed by a quotation', 'A real price from outside, compared with what the same work cost us');
  const ways = [
    { n: 1, color: C.orange, soft: C.orangeSoft, title: 'Direct cost saving', sub: 'A vendor quoted for this application',
      when: 'A vendor quotation was received for this application, and the work was done by Central Automation instead.',
      rows: [['Vendor quotation (same scope)', '₹ A'], ['In-house cost: people, hardware, licences, support', '₹ B'], ['Saving', '₹ A − B'], ['Saving as % of the quotation', '(A − B) ÷ A']],
      evid: ['The vendor’s quotation: date, scope, validity', 'Our cost sheet for the same scope (from the estimator’s in-house rates)'],
      lvl: 3, lab: 'Strongest: a real price for the same work' },
    { n: 2, color: C.teal, soft: C.tealSoft, title: 'Reference quotation', sub: 'A quotation exists for a similar application',
      when: 'We built the application; no quotation exists for it, but one does for a similar application (another plant, a vendor offer, an earlier tender).',
      rows: [['Reference quotation (similar application)', '₹ R'], ['Scope adjustment: what is more, what is less', '± ₹ X'], ['Adjusted reference', '₹ R ± X'], ['In-house cost', '₹ B'], ['Saving', '₹ (R ± X) − B']],
      evid: ['The reference quotation', 'A scope comparison: what is the same, what differs, how it was adjusted'],
      lvl: 2, lab: 'Strong, when the adjustment is shown' },
  ];
  ways.forEach((w, i) => {
    const x = 0.55 + i * 6.2, y = 1.95, cw = 6.03, ch = 4.33;
    card(s, x, y, cw, ch);
    header(s, x, y, cw, w.color, w.n, w.title, w.sub);
    s.addText([{ text: 'When  ', options: { bold: true, color: w.color } }, { text: w.when, options: { color: C.ink } }],
      { x: x + 0.22, y: y + 0.9, w: cw - 0.44, h: 0.62, fontFace: FONT, fontSize: 12, valign: 'top', margin: 0 });
    const rows = w.rows.map((r, k) => {
      const last = k === w.rows.length - 1 || /^Saving$/.test(r[0]);
      return [{ text: r[0], options: { bold: last, color: last ? w.color : C.ink } }, { text: r[1], options: { bold: true, align: 'right', color: last ? w.color : C.ink } }];
    });
    s.addTable(rows, { x: x + 0.22, y: y + 1.55, w: cw - 0.44, colW: [cw - 0.44 - 1.45, 1.45], fontFace: FONT, fontSize: 12, rowH: 0.28,
      border: { type: 'solid', pt: 0.75, color: C.line }, fill: { color: w.soft }, margin: [2, 6, 2, 6] });
    const ey = y + 1.6 + w.rows.length * 0.28 + 0.1;
    s.addText([{ text: 'Evidence kept', options: { bold: true, color: C.mut, fontSize: 10, breakLine: true } }].concat(bullets(w.evid, { fontSize: 11.5, color: C.ink })),
      { x: x + 0.22, y: ey, w: cw - 0.44, h: 0.75, fontFace: FONT, valign: 'top', margin: 0 });
    strength(s, x + 0.22, y + ch - 0.4, w.lvl, w.lab, w.color);
  });
  // rules for both
  s.addShape(pres.ShapeType.roundRect, { x: 0.55, y: 6.38, w: 12.23, h: 0.52, fill: { color: C.navySoft }, line: { color: C.navySoft }, rectRadius: 0.06 });
  s.addText([
    { text: 'Rules for both:  ', options: { bold: true, color: C.navy } },
    { text: 'same scope  ·  same years of ownership, with support / AMC  ·  GST treated the same on both sides  ·  in-house cost always from the estimator’s in-house rates, so all three ways use one in-house figure', options: { color: C.ink } },
  ], { x: 0.75, y: 6.38, w: 11.9, h: 0.52, fontFace: FONT, fontSize: 12, valign: 'middle', margin: 0 });
  s.addNotes([
    'These two ways rest on a real price from outside, so they are the strongest evidence we can give.',
    'Way 1: we have a vendor’s quotation for this exact application. The saving is the quotation minus our in-house cost. We keep the quotation with its date and scope, and our cost sheet for the same scope.',
    'Way 2: we built the application and there is no quotation for it, but there is one for a similar application, for example from another plant, a vendor’s offer, or an earlier tender. We note what is the same and what differs, adjust the reference for that, and then compare.',
    'For both, we compare like with like: the same scope, the same years of ownership including support, and GST treated the same. Our in-house cost always comes from the estimator’s in-house rates, so a saving shown in Way 1, 2 or 3 uses the same in-house figure.',
  ].join('\n\n'));
}

/* ---------- slide 3: the estimator ---------- */
{
  const s = pres.addSlide();
  frame(s, 3, 'Way 3: the Project Cost Estimator', 'When no quotation exists: the same scope costed on two rate cards');
  // flow: inputs -> two rate cards -> outputs
  const fy = 1.95, fh = 1.7;
  const flow = [
    { x: 0.55, w: 3.75, title: 'What goes in', color: C.blue, items: ['Scope: screens, reports, integrations', 'Team, levels and effort', 'Hardware or cloud, environments', 'Licences and years of support'] },
    { x: 4.75, w: 3.85, title: 'Costed twice', color: C.navy, items: ['Central Automation: our in-house rates', 'Software company: market benchmark rates', 'Same scope, same years, same method'] },
    { x: 9.05, w: 3.73, title: 'What comes out', color: C.teal, items: ['One-time and yearly cost', 'Cost over the years of ownership', 'Saving against the benchmark', 'Quotation PDF, register, report, dashboard'] },
  ];
  flow.forEach((f, i) => {
    card(s, f.x, fy, f.w, fh);
    s.addShape(pres.ShapeType.rect, { x: f.x, y: fy, w: f.w, h: 0.42, fill: { color: f.color }, line: { color: f.color } });
    s.addText(f.title, { x: f.x + 0.18, y: fy, w: f.w - 0.3, h: 0.42, fontFace: FONT, fontSize: 14, bold: true, color: C.white, valign: 'middle', margin: 0 });
    s.addText(bullets(f.items, { fontSize: 12, color: C.ink }), { x: f.x + 0.18, y: fy + 0.52, w: f.w - 0.32, h: fh - 0.6, fontFace: FONT, valign: 'top', margin: 0 });
    if (i < 2) s.addShape(pres.ShapeType.rightArrow, { x: f.x + f.w + 0.07, y: fy + fh / 2 - 0.17, w: 0.32, h: 0.34, fill: { color: '94A3B8' }, line: { color: '94A3B8' } });
  });
  // controls
  const cy = 3.9, ch = 2.35;
  card(s, 0.55, cy, 6.95, ch, C.soft, C.soft);
  s.addText('Controls the costing team can check', { x: 0.75, y: cy + 0.1, w: 6.6, h: 0.36, fontFace: FONT, fontSize: 14, bold: true, color: C.navy, margin: 0 });
  s.addText(bullets([
    'Rates kept in one place (Masters); every change is recorded',
    'Each estimate verified by an admin; its history is kept',
    'Estimates can be recalculated when the rates change',
    'Benchmark checked against public prices (Dec 2026): day rates and Microsoft licences are below market, so the saving shown is conservative; cloud and GPU prices are above and should be lowered (slides 4 and 5)',
  ], { fontSize: 12, color: C.ink }), { x: 0.75, y: cy + 0.5, w: 6.6, h: ch - 0.58, fontFace: FONT, valign: 'top', margin: 0 });
  // result
  card(s, 7.72, cy, 5.06, ch, C.greenSoft, C.greenSoft);
  s.addText(T.n + ' projects costed with the estimator', { x: 7.92, y: cy + 0.1, w: 4.7, h: 0.34, fontFace: FONT, fontSize: 13, bold: true, color: C.green, margin: 0 });
  s.addText([{ text: fCr(avoided), options: { fontSize: 36, bold: true, color: C.green } }, { text: '  avoided', options: { fontSize: 18, bold: true, color: C.ink } }],
    { x: 7.92, y: cy + 0.45, w: 4.7, h: 0.7, fontFace: FONT, valign: 'middle', margin: 0 });
  s.addText([
    { text: fCr(T.tco) + ' in-house against ' + fCr(T.tcoB) + ' from a software company: ' + pctLower + '% lower.', options: { fontSize: 12, color: C.ink, breakLine: true } },
    { text: 'Cost over the years of ownership; derived with the estimator’s standard rates.', options: { fontSize: 10, color: C.mut } },
  ], { x: 7.92, y: cy + 1.18, w: 4.7, h: 0.8, fontFace: FONT, valign: 'top', margin: 0 });
  // closing
  s.addShape(pres.ShapeType.roundRect, { x: 0.55, y: 6.4, w: 12.23, h: 0.5, fill: { color: C.navy }, line: { color: C.navy }, rectRadius: 0.06 });
  s.addText('Use the strongest evidence available:  Way 1 (vendor quotation)  →  Way 2 (reference quotation)  →  Way 3 (estimator)',
    { x: 0.75, y: 6.4, w: 11.9, h: 0.5, fontFace: FONT, fontSize: 13, bold: true, color: C.white, valign: 'middle', margin: 0 });
  s.addNotes([
    'Most of our work has no quotation at all, so we built the Project Cost Estimator.',
    'It takes the scope (screens, reports, integrations), the team and effort, the hardware or cloud, licences and years of support, and costs the same work twice: once at Central Automation’s in-house rates, and once at the rates a software company would charge.',
    'It gives the one-time and yearly cost, the cost over the years of ownership and the saving, and produces a quotation PDF; every estimate goes into a register with a report and a dashboard.',
    'Controls: the rates are kept in one place and every change is recorded; each estimate is verified by an admin with its history kept; and when rates change, estimates can be recalculated.',
    'We checked the benchmark rates against public prices in December 2026. Day rates and Microsoft licences are below market, so the savings we show are on the conservative side; cloud and GPU prices were above market and should be lowered. The next two slides show how the benchmark was built and checked.',
    'Across ' + T.n + ' projects, the estimator gives ' + fCr(T.tco) + ' in-house against ' + fCr(T.tcoB) + ' from a software company: ' + fCr(avoided) + ' avoided, ' + pctLower + '% lower.',
    'In short: we use a vendor quotation when we have one, a reference quotation when we have a similar one, and the estimator otherwise.',
  ].join('\n\n'));
}

/* ---------- slide 4: how the benchmark was built (the industry's cost build-up) ---------- */
{
  const s = pres.addSlide();
  frame(s, 4, 'How the benchmark was built', 'Priced the way IT services firms build a price, each step cross-checked against published figures');
  const head = (t) => ({ text: t, options: { bold: true, color: C.white, fill: { color: C.navy }, fontSize: 11.5 } });
  const step = (n, t, color) => ({ text: n + '  ' + t, options: { bold: true, color: color || C.navy } });
  const ref = (t) => ({ text: t, options: { color: C.mut, fontSize: 10.5 } });
  const rows = [
    [head('Step in the price'), head('How the industry prices it'), head('Estimator benchmark'), head('Published reference (checked Dec 2026)')],
    [step('1', 'Effort'), 'Person-days by role, from the scope (screens, reports, integrations) and its complexity', 'Same scope and effort as the in-house estimate', ref('Standard effort-based estimating used for fixed-price bids')],
    [step('2', 'Rate card by role level'), 'Day or hourly rate per level: junior, mid, senior, lead, architect', 'Junior ₹6,000 → Architect ₹32,000 a day', ref('Indian agency rate cards $15–100 an hour by seniority (Wisemonk); salaries at TCS, Infosys, Accenture, KPMG (next slide)')],
    [step('3', 'Contingency and overheads'), 'Allowance for risk, plus management and facilities', '15% + 15% of labour', ref('No single standard; set by each firm per project')],
    [step('4', 'Margin'), 'Profit on top of cost', '20% mark-up on cost', ref('Infosys FY25 operating margin 21.1%; TCS 24.3%')],
    [step('5', 'Licences'), 'Publisher list prices, per core or per processor', 'SQL Server, Windows Server, Oracle per core / server', ref('Microsoft: SQL Server Standard $3,945 per 2 cores; Windows Server $1,176 per 16 cores. Oracle SE2 $17,500 per processor')],
    [step('6', 'Hardware and cloud'), 'Server and cloud prices per core, GB and month', 'Per core, per GB, per vCPU-month', ref('AWS Mumbai on-demand rates; Indian GPU and server prices')],
    [step('7', 'Support (AMC)'), 'Yearly percentage of the price', '20% a year', ref('“20% or more” of licence fees (US GSA); Oracle support 22%')],
    [step('8', 'GST'), 'Added on the invoice', '18%, shown separately', ref('Government rate')],
  ];
  s.addTable(rows, { x: 0.55, y: 1.9, w: 12.23, colW: [2.55, 3.35, 2.65, 3.68], fontFace: FONT, fontSize: 11.5, color: C.ink, valign: 'middle',
    border: { type: 'solid', pt: 0.75, color: C.line }, fill: { color: C.white }, margin: [3, 6, 3, 6], rowH: [0.36, 0.5, 0.56, 0.42, 0.42, 0.56, 0.42, 0.42, 0.36] });
  s.addShape(pres.ShapeType.roundRect, { x: 0.55, y: 6.32, w: 12.23, h: 0.58, fill: { color: C.navy }, line: { color: C.navy }, rectRadius: 0.06 });
  s.addText([
    { text: 'Result:  ', options: { bold: true } },
    { text: 'the benchmark is a software company’s price for the same work, built step by step. Labour, Microsoft licences and margin are at or below the published figures, so the saving shown is conservative.' },
  ], { x: 0.75, y: 6.32, w: 11.9, h: 0.58, fontFace: FONT, fontSize: 12.5, color: C.white, valign: 'middle', margin: 0 });
  s.addNotes([
    'When I built the estimator, I looked at how outside firms price this kind of work: consulting firms such as KPMG, IT services firms such as TCS and Infosys, and software publishers such as Microsoft and Oracle.',
    'They all build a price the same way. First the effort: person-days by role, worked out from the scope. Then a rate card: a day rate for each level, from junior developer to architect. On top come contingency and overheads, and then their margin.',
    'Licences are priced at the publisher’s list prices, per core or per processor, hardware and cloud per core and per month, then yearly support as a percentage, and GST on the invoice.',
    'The estimator’s benchmark follows exactly these steps, so it gives the price a software company would quote for the same scope.',
    'Each step was checked against published figures in December 2026. For example, Infosys’s operating margin is 21% and ours is a 20% mark-up; Microsoft’s list price for SQL Server Standard is about ₹1.9 lakh a core and our benchmark uses about half of that. So on the big items we are at or below the market, and the saving we show is conservative.',
    'The full comparison, with links and screenshots of each source, is in the report “Benchmark costing: comparison with public prices”.',
  ].join('\n\n'));
}

/* ---------- slide 5: role by role, our rates against the market ---------- */
{
  const s = pres.addSlide();
  frame(s, 5, 'Role by role: our rates against the market', 'Day rates. Market salaries at TCS, Infosys, Accenture and KPMG, and Indian agency rate cards');
  const h = (t) => ({ text: t, options: { bold: true, color: C.white, fill: { color: C.navy }, fontSize: 11, align: 'center' } });
  const hl = (t) => ({ text: t, options: { bold: true, color: C.white, fill: { color: C.navy }, fontSize: 11 } });
  const ours = (t) => ({ text: t, options: { bold: true, align: 'center', color: C.teal } });
  const bench = (t) => ({ text: t, options: { bold: true, align: 'center', color: C.navy } });
  const c = (t) => ({ text: t, options: { align: 'center' } });
  const role = (t, lvl) => [{ text: t, options: { bold: true, breakLine: true } }, { text: lvl, options: { fontSize: 9.5, color: C.mut } }];
  const rows = [
    [hl('Role (estimator level)'), h('Our in-house\n₹ a day'), h('Our benchmark\n₹ a day'), h('Market salary, ₹ lakh a year\n(≈ ₹ a day)'), h('Agency rate card\n₹ a day'), hl('Salary sources')],
    [{ text: role('Software testing', 'Junior') }, ours('3,500'), bench('6,000'), c('4.1 – 6.3  (≈ 1,700 – 2,600)'), c('9,200 – 23,000'), { text: 'Accenture, Infosys, market median 4.8 (Glassdoor)', options: { fontSize: 10, color: C.mut } }],
    [{ text: role('Web developer', 'Mid') }, ours('6,000'), bench('10,000'), c('4.9 – 5.5  (≈ 2,000 – 2,300)'), c('11,500 – 30,700'), { text: 'TCS, Infosys, Accenture (AmbitionBox, PayScale)', options: { fontSize: 10, color: C.mut } }],
    [{ text: role('Full stack developer', 'Mid – Senior') }, ours('6,000 – 9,500'), bench('10,000 – 16,000'), c('4.6 – 13.8  (≈ 1,900 – 5,800)'), c('19,200 – 38,400'), { text: 'TCS, Infosys, Accenture; KPMG 13.8 (Glassdoor, PayScale, Levels.fyi)', options: { fontSize: 10, color: C.mut } }],
    [{ text: role('Senior database administrator', 'Senior') }, ours('9,500'), bench('16,000'), c('11.9 – 18  (≈ 5,000 – 7,500)'), c('30,700 – 53,800'), { text: 'Market 11.9; Accenture 18 (Glassdoor)', options: { fontSize: 10, color: C.mut } }],
    [{ text: role('Software consultant', 'Senior') }, ours('9,500'), bench('16,000'), c('10 – 20  (≈ 4,200 – 8,300)'), c('30,700 – 53,800'), { text: 'KPMG, Accenture (Glassdoor)', options: { fontSize: 10, color: C.mut } }],
    [{ text: role('Project lead', 'Lead') }, ours('13,000'), bench('22,000'), c('16.6 – 22.3  (≈ 6,900 – 9,300)'), c('38,400 – 76,800'), { text: 'TCS, Infosys, Accenture (AmbitionBox, Glassdoor)', options: { fontSize: 10, color: C.mut } }],
    [{ text: role('Architect', 'Architect') }, ours('18,000'), bench('32,000'), c('19 – 24.3  (≈ 7,900 – 10,100)'), c('38,400 – 76,800'), { text: 'Infosys, Accenture (Glassdoor)', options: { fontSize: 10, color: C.mut } }],
  ];
  s.addTable(rows, { x: 0.55, y: 1.85, w: 12.23, colW: [2.45, 1.45, 1.6, 2.6, 1.75, 2.38], fontFace: FONT, fontSize: 11.5, color: C.ink, valign: 'middle',
    border: { type: 'solid', pt: 0.75, color: C.line }, fill: { color: C.white }, margin: [3, 6, 3, 6], rowH: [0.55, 0.47, 0.47, 0.47, 0.47, 0.47, 0.47, 0.47] });
  // how to read it
  const ky = 5.83;
  const keyBox = (x, w, color, soft, title, text) => {
    s.addShape(pres.ShapeType.roundRect, { x, y: ky, w, h: 0.62, fill: { color: soft }, line: { color: soft }, rectRadius: 0.06 });
    s.addText([{ text: title + '  ', options: { bold: true, color } }, { text, options: { color: C.ink } }], { x: x + 0.15, y: ky, w: w - 0.3, h: 0.62, fontFace: FONT, fontSize: 11, valign: 'middle', margin: 0 });
  };
  keyBox(0.55, 6.05, C.teal, C.tealSoft, 'In-house ≈ 1.5–3 × salary.', 'Our rate covers the person plus overheads, facilities and non-billable time.');
  keyBox(6.73, 6.05, C.navy, C.navySoft, 'Benchmark below every agency rate card.', 'What a software company would charge: the saving shown is conservative.');
  s.addText('Salary a day = salary ÷ 240 working days. Agency rates (Wisemonk, Sep 2026) in $ an hour × ₹96 × 8 hours. Salaries are self-reported averages and ranges from Glassdoor, AmbitionBox, PayScale and Levels.fyi, viewed Dec 2026.',
    { x: 0.55, y: 6.5, w: 12.23, h: 0.45, fontFace: FONT, fontSize: 9, color: C.mut, valign: 'middle', margin: 0 });
  s.addNotes([
    'This is the rate card, role by role, against the market.',
    'For each role I compared three things: what these people are paid at TCS, Infosys, Accenture and KPMG, from salary platforms such as Glassdoor and AmbitionBox; our in-house day rate; and what Indian software agencies charge per day on their rate cards.',
    'Our in-house rate is about one and a half to three times the salary, because it covers the person plus overheads, facilities and non-billable time. For example, an architect earns about ₹19 to 24 lakh a year, about ₹8,000 to ₹10,000 a day, and our in-house rate is ₹18,000.',
    'Our benchmark, what a software company would charge, sits above our cost but below every agency rate card: an architect at ₹32,000 a day against ₹38,000 to ₹77,000 on agency rate cards.',
    'So when the estimator shows a saving, it is the gap between our cost and a deliberately low outside price. The real saving is, if anything, larger.',
  ].join('\n\n'));
}

pres.writeFile({ fileName: outPptx }).then((f) => console.log('Wrote ' + f + ' (avoided ' + fCr(avoided) + ', ' + pctLower + '% lower, ' + T.n + ' projects)'));
