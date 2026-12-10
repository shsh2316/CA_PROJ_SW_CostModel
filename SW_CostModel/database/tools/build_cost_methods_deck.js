/* ==================================================================
   Builds the 3-slide PowerPoint for the costing team on the methodology of deriving an estimate (no savings figures):
     1 The challenge and the three ways (direct vendor quotation, reference quotation, estimator)
     2 Way 3: how the estimator derives the estimate (the industry's price build-up, in-house and benchmark side by side)
     3 Role by role: our rates against the market

   Usage (Node 18+; needs pptxgenjs:  npm install pptxgenjs):
     node build_cost_methods_deck.js <output.pptx> ["December 2026"]

   The in-house and benchmark figures are the estimator's seed Masters (database/03_seed_master_data.sql). Slides 2 and 3 carry the public
   reference figures gathered in December 2026 (docs/Benchmark_Costing_Comparison_Dec2026.pdf; salary platforms Glassdoor, AmbitionBox,
   PayScale, Levels.fyi): update them in this file when they are checked again.
   Each slide carries speaker notes.
   ================================================================== */
'use strict';
const pptxgen = require('pptxgenjs');

const [outPptx, dateText] = process.argv.slice(2);
if (!outPptx) { console.error('Usage: node build_cost_methods_deck.js <output.pptx> [date text]'); process.exit(2); }
const WHEN = dateText || new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

const C = { navy: '0B1F4D', blue: '1E40AF', teal: '0F766E', tealSoft: 'E6F4F1', orange: 'C2410C', orangeSoft: 'FFF1E6', navySoft: 'E8EDF7',
  ink: '0F172A', mut: '475569', line: 'D5DCE4', soft: 'F1F5F9', white: 'FFFFFF', green: '047857', greenSoft: 'E7F6EF' };
const FONT = 'Calibri';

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
  s.addText(n + ' / 3', { x: 11.78, y: 7.06, w: 1, h: 0.3, fontFace: FONT, fontSize: 9, color: C.mut, align: 'right', margin: 0 });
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

/* ---------- slide 2: way 3, how the estimator derives the estimate ---------- */
{
  const s = pres.addSlide();
  frame(s, 2, 'Way 3: how the estimator derives the estimate', 'The same scope priced twice: at our in-house rates, and the way a software company builds its price');
  // flow of the method
  const steps = ['Scope', 'Effort by role', 'Rate card by level', 'Add-ons: contingency, overheads, margin', 'Licences, hardware, support', 'In-house and benchmark estimate'];
  const sw = 12.23 / steps.length;
  steps.forEach((t, i) => {
    const last = i === steps.length - 1;
    s.addShape(i === 0 ? pres.ShapeType.homePlate : pres.ShapeType.chevron, { x: 0.55 + i * sw, y: 1.88, w: sw + 0.12, h: 0.5,
      fill: { color: last ? C.teal : (i % 2 ? C.blue : C.navy) }, line: { color: C.white, width: 1.5 } });
    s.addText(t, { x: 0.55 + i * sw + (i ? 0.25 : 0.1), y: 1.88, w: sw - 0.3, h: 0.5, fontFace: FONT, fontSize: 10.5, bold: true, color: C.white, align: 'center', valign: 'middle', margin: 0 });
  });
  const head = (t) => ({ text: t, options: { bold: true, color: C.white, fill: { color: C.navy }, fontSize: 11 } });
  const step = (t) => ({ text: t, options: { bold: true, color: C.navy } });
  const inh = (t) => ({ text: t, options: { color: C.teal, bold: true } });
  const bch = (t) => ({ text: t, options: { color: C.navy, bold: true } });
  const ref = (t) => ({ text: t, options: { color: C.mut, fontSize: 10 } });
  const rows = [
    [head('Step'), head('How the industry prices it'), head('In-house (Central Automation)'), head('Benchmark (software company)'), head('Published reference, checked Dec 2026')],
    [step('1  Effort'), 'Person-days by role, from the scope (screens, reports, integrations) and its complexity', inh('Same person-days on both sides'), bch('Same person-days'), ref('Effort-based estimating, as used for fixed-price bids')],
    [step('2  Rate card'), 'Day rate per level: junior, mid, senior, lead, architect', inh('₹3,500 – ₹18,000 a day'), bch('₹6,000 – ₹32,000 a day'), ref('Salaries at TCS, Infosys, Accenture, KPMG and agency rate cards: next slide')],
    [step('3  Contingency + overheads'), 'Allowance for risk, plus management and facilities', inh('10% + 8% of labour'), bch('15% + 15% of labour'), ref('No single standard; set per firm and project')],
    [step('4  Margin'), 'Profit on top of cost', inh('None'), bch('20% mark-up'), ref('Infosys FY25 operating margin 21.1%; TCS 24.3%')],
    [step('5  Licences'), 'Publisher list prices, per core or per processor', inh('Our purchase price'), bch('15% above ours'), ref('Microsoft SQL Server Std $3,945 / 2 cores; Windows Server $1,176 / 16 cores; Oracle SE2 $17,500 / processor')],
    [step('6  Hardware, cloud'), 'Per core, per GB, per vCPU-month', inh('Our purchase price'), bch('20% above ours'), ref('AWS Mumbai on-demand rates; Indian server and GPU prices')],
    [step('7  Support (AMC)'), 'Yearly percentage of the price', inh('15% a year'), bch('20% a year'), ref('“20% or more” of licence fees (US GSA); Oracle support 22%')],
    [step('8  GST'), 'Added on the invoice', inh('18%, shown separately'), bch('18%, shown separately'), ref('Government rate')],
  ];
  s.addTable(rows, { x: 0.55, y: 2.55, w: 12.23, colW: [2.05, 3.0, 2.0, 2.0, 3.18], fontFace: FONT, fontSize: 10.5, color: C.ink, valign: 'middle',
    border: { type: 'solid', pt: 0.75, color: C.line }, fill: { color: C.white }, margin: [2, 5, 2, 5], rowH: [0.32, 0.44, 0.4, 0.36, 0.32, 0.5, 0.36, 0.4, 0.32] });
  s.addShape(pres.ShapeType.roundRect, { x: 0.55, y: 6.32, w: 12.23, h: 0.58, fill: { color: C.navy }, line: { color: C.navy }, rectRadius: 0.06 });
  s.addText([
    { text: 'Controls:  ', options: { bold: true } },
    { text: 'all rates held in one place (Masters), every change recorded  ·  each estimate verified by an admin, history kept  ·  estimates recalculated when rates change' },
  ], { x: 0.75, y: 6.32, w: 11.9, h: 0.58, fontFace: FONT, fontSize: 12, color: C.white, valign: 'middle', margin: 0 });
  s.addNotes([
    'When there is no quotation, the Project Cost Estimator derives the outside price itself. I built it by looking at how outside firms price this kind of work: consulting firms such as KPMG, IT services firms such as TCS and Infosys, and software publishers such as Microsoft and Oracle.',
    'They all build a price the same way. First the effort: person-days by role, worked out from the scope and its complexity. Then a rate card, a day rate for each level from junior developer to architect. On top come contingency and overheads, then their margin. Licences are priced per core or per processor at the publisher’s list price, hardware and cloud per core and per month, then yearly support as a percentage, and GST on the invoice.',
    'The estimator follows exactly these steps, twice, on the same scope and the same person-days: once with our in-house rates and loadings, and once with a software company’s rates, loadings and margin. The difference between the two is the value of doing it in-house.',
    'Each benchmark figure was checked against a published reference in December 2026. For example, our benchmark margin is a 20% mark-up, against Infosys’s operating margin of 21%; support is 20% a year, where publishers charge 20% or more.',
    'The controls: the rates are held in one place and every change is recorded, every estimate is verified by an admin with its history kept, and estimates are recalculated when rates change.',
  ].join('\n\n'));
}

/* ---------- slide 3: role by role, our rates against the market ---------- */
{
  const s = pres.addSlide();
  frame(s, 3, 'Role by role: our rates against the market', 'Day rates. Market salaries at TCS, Infosys, Accenture and KPMG, and Indian agency rate cards');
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
  keyBox(6.73, 6.05, C.navy, C.navySoft, 'Benchmark below every agency rate card.', 'What a software company would charge, set at the conservative end.');
  s.addText('Salary a day = salary ÷ 240 working days. Agency rates (Wisemonk, Sep 2026) in $ an hour × ₹96 × 8 hours. Salaries are self-reported averages and ranges from Glassdoor, AmbitionBox, PayScale and Levels.fyi, viewed Dec 2026.',
    { x: 0.55, y: 6.5, w: 12.23, h: 0.45, fontFace: FONT, fontSize: 9, color: C.mut, valign: 'middle', margin: 0 });
  s.addNotes([
    'This is the rate card, role by role, against the market.',
    'For each role I compared three things: what these people are paid at TCS, Infosys, Accenture and KPMG, from salary platforms such as Glassdoor and AmbitionBox; our in-house day rate; and what Indian software agencies charge per day on their rate cards.',
    'Our in-house rate is about one and a half to three times the salary, because it covers the person plus overheads, facilities and non-billable time. For example, an architect earns about ₹19 to 24 lakh a year, about ₹8,000 to ₹10,000 a day, and our in-house rate is ₹18,000.',
    'Our benchmark, what a software company would charge, sits above our cost but below every agency rate card: an architect at ₹32,000 a day against ₹38,000 to ₹77,000 on agency rate cards.',
    'So the benchmark is deliberately at the low end of what the market charges: an estimate built with it does not overstate the outside price.',
  ].join('\n\n'));
}

pres.writeFile({ fileName: outPptx }).then((f) => console.log('Wrote ' + f));
