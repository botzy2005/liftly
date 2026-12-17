// Next-set numbers never change by accident: the weight, reps, change, headroom, lower-bound, band and steps that
// nextSetRecommendation returns over a 5,040,000-case grid must match the fingerprint taken from the approved version
// (commit 9de7429). The reason text is not part of the fingerprint. If a rule change is ever approved, update EXPECTED.
const vm = require('vm'), fs = require('fs'), crypto = require('crypto');
function fingerprint(file) {
  const ctx = { window: {}, console }; vm.createContext(ctx); vm.runInContext(fs.readFileSync(file, 'utf8'), ctx);
  const R = ctx.window.LiftlyResearch, h = crypto.createHash('sha256'); let n = 0;
  const weights = [0, 2.5, 5, 10, 12.5, 15, 20, 22.5, 30, 40, 42.5, 50, 52.5, 57.5, 60, 62.5, 80, 100, 102.5, 140, 200];
  const ranges = [[10, 14], [8, 10], [6, 8], [8, 12], [10, 12], [12, 15], [5, 5], [3, 5], [10, 10], [15, 20]];
  for (const w of weights) for (let reps = 1; reps <= 20; reps++) for (const rir of [0, 0.5, 1, 1.5, 2, 3, 4, 5]) for (const tReps of [0, 1, 5, 8, 10, 12]) for (const tRir of [0, 1, 2, 3, 4]) for (const range of ranges) for (const step of [0, 1, 2.5, 5, 10]) {
    const r = R.nextSetRecommendation({ weight: w, reps, rir, rirPlus: rir >= 5, targetReps: tReps, targetRir: tRir, range, step }); n++;
    h.update(r ? [r.weight, r.reps, r.change, r.headroom, r.lowerBound, r.band.join('-'), r.steps == null ? '' : r.steps].join('|') + ';' : 'null;');
  }
  return { cases: n, sha256: h.digest('hex') };
}
const EXPECTED = '8a67d9757c6dfb48e00cf8a4ea23b18afc18df7f7a930f11c4817e01e0c7537f';
const got = fingerprint(require('path').join(__dirname, '..', 'liftly-research.js'));
const ok = got.cases === 5040000 && got.sha256 === EXPECTED;
console.log((ok ? 'PASS' : 'FAIL') + ' next-set numbers identical to the approved version over ' + got.cases + ' cases' + (ok ? '' : ' (' + got.sha256 + ')'));
console.log((ok ? 1 : 0) + ' passed, ' + (ok ? 0 : 1) + ' failed');
process.exitCode = ok ? 0 : 1;
