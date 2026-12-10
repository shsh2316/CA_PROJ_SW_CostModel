// Builds docs/CA_Registration_SOP.pdf from registration_sop.html (one A4 page).
// Usage: node build_sop.js   (basics.png and mine.png next to the HTML; see shots in the README of this folder)
const { chromium } = require('playwright'), path = require('path');
(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  await p.goto('file://' + path.join(__dirname, 'registration_sop.html'));
  await p.waitForLoadState('networkidle');
  const over = await p.$eval('.page', e => e.scrollHeight - e.clientHeight);
  if (over > 0) console.log('WARNING: content is ' + over + 'px taller than the page');
  const out = path.join(__dirname, '..', '..', '..', 'docs', 'CA_Registration_SOP.pdf');
  await p.pdf({ path: out, format: 'A4', printBackground: true, preferCSSPageSize: true });
  console.log('Wrote ' + out); await b.close();
})();
