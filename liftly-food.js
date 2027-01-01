/* Liftly food engine. Pure functions only: no DOM, no storage, no network.
   What it does: turns "2 chapatis, 1 bowl pappu, 1 tsp ghee" into entries; matches each against the person's own saved
   recipes, then Liftly's starter dishes; and computes calories and macros from ingredient-level reference data
   (LiftlyResearch.findIngredient), never from a number someone typed in for a whole dish.
   The starter dishes are Liftly's own typical home-recipe estimates (grams per serving as eaten), written for this app.
   They are starting points, shown as estimates, and meant to be corrected and saved as the person's own versions. */
(function () {
  'use strict';
  var R = window.LiftlyResearch || {};
  function norm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9 \/.]+/g, ' ').replace(/\s+/g, ' ').trim(); }
  function r1(v) { return Math.round(v * 10) / 10; }
  function num(v) { v = Number(v); return isFinite(v) ? v : 0; }

  /* ---------- Starter dishes ----------
     ings: [ingredient name in Liftly's table, grams in ONE serving as eaten]; fat: cooking oil or ghee for one serving.
     units: grams for common home measures of this dish. spread: how far calories can swing with a different recipe (used to
     decide when to ask a question). */
  function D(id, name, aliases, serving, units, ings, fat, extra) {
    var d = { id: id, name: name, aliases: aliases, serving: serving, units: units || {}, ings: ings, fat: fat };
    if (extra) Object.keys(extra).forEach(function (k) { d[k] = extra[k]; });
    return d;
  }
  var OIL = 'vegetable oil', GHEE = 'ghee';
  var DISHES = [
    D('pappu', 'Pappu (toor dal)', ['pappu', 'dal', 'daal', 'dal tadka', 'toor dal curry', 'kandi pappu', 'tomato pappu', 'sambar dal', 'paruppu', 'tuvar dal', 'arhar dal', 'dal fry'],
      { grams: 200, label: '1 bowl' }, { bowl: 200, katori: 150, cup: 180, serving: 200, ladle: 80 },
      [['toor dal, cooked', 150], ['tomato', 30], ['onion', 15]], { name: OIL, grams: 5, label: 'tempering oil or ghee' },
      { variants: [{ id: 'palakura', label: 'Palakura pappu (with spinach)', aliases: ['palakura pappu', 'palak dal', 'spinach dal'], ings: [['toor dal, cooked', 120], ['spinach', 70], ['onion', 15], ['tomato', 15]] },
                   { id: 'gongura', label: 'Gongura pappu (with sorrel leaves)', aliases: ['gongura pappu'], ings: [['toor dal, cooked', 120], ['sorrel leaves (gongura)', 60], ['onion', 15]] },
                   { id: 'mudda', label: 'Mudda pappu (plain, with ghee)', aliases: ['mudda pappu'], ings: [['toor dal, cooked', 180]], fat: { name: GHEE, grams: 8, label: 'ghee' } }] }),
    D('sambar', 'Sambar', ['sambar', 'sambhar', 'sambaar'], { grams: 200, label: '1 bowl' }, { bowl: 200, katori: 150, cup: 180, serving: 200, ladle: 80 },
      [['toor dal, cooked', 60], ['mixed vegetables', 70], ['tomato', 25], ['onion', 15], ['tamarind', 4]], { name: OIL, grams: 5, label: 'tempering oil' }),
    D('rasam', 'Rasam', ['rasam', 'charu', 'saaru', 'chaaru', 'pepper rasam', 'tomato rasam'], { grams: 180, label: '1 bowl' }, { bowl: 180, katori: 150, cup: 180, glass: 200, serving: 180 },
      [['tomato', 40], ['toor dal, cooked', 20], ['tamarind', 3]], { name: GHEE, grams: 3, label: 'tempering ghee' }),
    D('vankaya', 'Brinjal curry (vankaya kura)', ['vankaya kura', 'vankaya curry', 'brinjal curry', 'baingan curry', 'kathirikai kuzhambu', 'badanekai palya', 'eggplant curry'],
      { grams: 150, label: '1 serving' }, { serving: 150, bowl: 180, katori: 130, cup: 150 },
      [['brinjal', 120], ['onion', 20], ['tomato', 20]], { name: OIL, grams: 10, label: 'cooking oil' }, { spread: 0.35 }),
    D('gutti-vankaya', 'Stuffed brinjal in oil-masala (yennekatrikai / gutti vankaya)',
      ['yennekatrikai', 'yennekayi', 'yennekai', 'yennegayi', 'ennegayi', 'ennai kathirikai', 'gutti vankaya', 'gutti vankaya kura', 'stuffed brinjal', 'stuffed brinjal curry', 'vankaya masala'],
      { grams: 150, label: '1 serving' }, { serving: 150, bowl: 170, katori: 130 },
      [['brinjal', 110], ['peanuts', 12], ['sesame seeds', 4], ['coconut, fresh grated', 8], ['onion', 15], ['tamarind', 3]], { name: OIL, grams: 15, label: 'cooking oil' }, { spread: 0.5 }),
    D('poriyal', 'Vegetable stir-fry (poriyal / palya / thoran)', ['poriyal', 'palya', 'thoran', 'vegetable fry', 'veg fry', 'vepudu', 'kura', 'koora', 'dry curry', 'sabzi', 'sabji', 'beans poriyal', 'cabbage poriyal', 'beerakaya vepudu', 'bendakaya vepudu'],
      { grams: 120, label: '1 serving' }, { serving: 120, bowl: 150, katori: 110, cup: 120 },
      [['mixed vegetables', 100], ['coconut, fresh grated', 8]], { name: OIL, grams: 7, label: 'cooking oil' }, { spread: 0.4 }),
    D('idli', 'Idli', ['idli', 'idly', 'iddli', 'idlis', 'idlies'], { grams: 40, label: '1 idli' }, { piece: 40, serving: 40 },
      [['rice, raw', 14], ['urad dal, raw', 5]], null),
    D('dosa', 'Plain dosa', ['dosa', 'dosai', 'dose', 'plain dosa', 'dosalu', 'plain dose'], { grams: 90, label: '1 dosa' }, { piece: 90, serving: 90 },
      [['rice, raw', 25], ['urad dal, raw', 8]], { name: OIL, grams: 4, label: 'oil on the tawa' }, { spread: 0.3 }),
    D('masala-dosa', 'Masala dosa', ['masala dosa', 'masala dosai', 'masala dose'], { grams: 200, label: '1 dosa' }, { piece: 200, serving: 200 },
      [['rice, raw', 25], ['urad dal, raw', 8], ['potato', 80], ['onion', 20]], { name: OIL, grams: 9, label: 'oil on tawa and in filling' }, { spread: 0.35 }),
    D('pesarattu', 'Pesarattu', ['pesarattu', 'pesara attu', 'pesarattu dosa', 'green gram dosa', 'moong dosa', 'pesarattu upma'], { grams: 90, label: '1 pesarattu' }, { piece: 90, serving: 90 },
      [['moong dal, raw', 30], ['rice, raw', 5], ['onion', 10]], { name: OIL, grams: 5, label: 'oil on the tawa' }),
    D('chapati', 'Chapati', ['chapati', 'chapatti', 'chapathi', 'roti', 'rotti', 'rotte', 'phulka', 'fulka', 'chapatis', 'rotis', 'rotlu'], { grams: 40, label: '1 chapati' }, { piece: 40, serving: 40 },
      [['whole wheat flour (atta)', 30]], { name: OIL, grams: 2, label: 'oil or ghee on the tawa' }, { variants: [{ id: 'dry', label: 'Phulka (no oil)', aliases: ['phulka', 'fulka', 'dry roti'], ings: [['whole wheat flour (atta)', 30]], fat: { name: OIL, grams: 0, label: 'no oil' } }] }),
    D('curd-rice', 'Curd rice', ['curd rice', 'perugu annam', 'thayir sadam', 'dahi chawal', 'dahi rice', 'mosaru anna', 'curd annam'], { grams: 250, label: '1 bowl' }, { bowl: 250, plate: 300, cup: 200, serving: 250 },
      [['rice, cooked', 150], ['curd (yogurt), whole milk', 100]], { name: OIL, grams: 3, label: 'tempering oil' }),
    D('paneer-curry', 'Paneer curry', ['paneer curry', 'paneer masala', 'paneer sabzi', 'kadai paneer', 'paneer gravy', 'matar paneer', 'palak paneer'], { grams: 180, label: '1 serving' }, { serving: 180, bowl: 200, katori: 150, cup: 180 },
      [['paneer', 80], ['onion', 40], ['tomato', 40]], { name: OIL, grams: 12, label: 'cooking oil' }, { spread: 0.45,
        variants: [{ id: 'butter', label: 'Butter masala style (cashew and butter)', aliases: ['paneer butter masala', 'paneer makhani'], ings: [['paneer', 80], ['onion', 30], ['tomato', 60], ['cashews', 12], ['butter', 12]], fat: { name: OIL, grams: 6, label: 'cooking oil' } }] }),
    D('soya-curry', 'Soya chunks curry', ['soya chunks curry', 'soya curry', 'soya chunk curry', 'soya chunks', 'soya chunks masala', 'meal maker curry', 'nutrela curry', 'soya'], { grams: 180, label: '1 serving' }, { serving: 180, bowl: 200, katori: 150, cup: 180 },
      [['soya chunks, dry', 40], ['onion', 40], ['tomato', 40]], { name: OIL, grams: 10, label: 'cooking oil' }, { spread: 0.35 }),
    D('egg-curry', 'Egg curry', ['egg curry', 'guddu kura', 'kodi guddu kura', 'muttai kuzhambu', 'egg masala', 'egg gravy', 'anda curry'], { grams: 200, label: '1 serving (2 eggs)' }, { serving: 200, bowl: 220, katori: 170 },
      [['egg, whole', 100], ['onion', 50], ['tomato', 40]], { name: OIL, grams: 10, label: 'cooking oil' }, { spread: 0.4 }),
    D('egg-bhurji', 'Egg bhurji / scrambled eggs', ['egg bhurji', 'bhurji', 'scrambled egg', 'scrambled eggs', 'egg fry', 'guddu vepudu', 'egg podimas'], { grams: 120, label: '1 serving (2 eggs)' }, { serving: 120 },
      [['egg, whole', 100], ['onion', 20], ['tomato', 15]], { name: OIL, grams: 6, label: 'cooking oil' }),
    D('omelette', 'Omelette', ['omelette', 'omelet', 'omlet', 'egg omelette'], { grams: 110, label: '1 omelette (2 eggs)' }, { piece: 110, serving: 110 },
      [['egg, whole', 100], ['onion', 15]], { name: OIL, grams: 5, label: 'oil in the pan' }),
    D('chicken-curry', 'Chicken curry', ['chicken curry', 'kodi kura', 'kodi curry', 'chicken masala', 'chicken gravy', 'kozhi kuzhambu', 'chicken sabzi'], { grams: 200, label: '1 serving' }, { serving: 200, bowl: 230, katori: 170, cup: 200 },
      [['chicken breast, raw', 130], ['onion', 50], ['tomato', 40]], { name: OIL, grams: 12, label: 'cooking oil' }, { spread: 0.4 }),
    D('upma', 'Upma', ['upma', 'uppittu', 'uppuma', 'rava upma', 'sooji upma'], { grams: 200, label: '1 bowl' }, { bowl: 200, plate: 220, serving: 200, cup: 180 },
      [['semolina (rava)', 50], ['onion', 20], ['mixed vegetables', 20]], { name: OIL, grams: 8, label: 'cooking oil or ghee' }),
    D('poha', 'Poha', ['poha', 'atukulu', 'aval upma', 'aval', 'pohe', 'avalakki'], { grams: 180, label: '1 plate' }, { plate: 180, bowl: 180, serving: 180 },
      [['flattened rice (poha), dry', 50], ['onion', 20], ['peanuts', 8]], { name: OIL, grams: 6, label: 'cooking oil' }),
    D('rajma', 'Rajma curry', ['rajma', 'rajma curry', 'rajma masala', 'kidney bean curry'], { grams: 200, label: '1 bowl' }, { bowl: 200, katori: 150, serving: 200 },
      [['kidney beans, cooked', 130], ['onion', 30], ['tomato', 30]], { name: OIL, grams: 8, label: 'cooking oil' }),
    D('chole', 'Chickpea curry (chole)', ['chole', 'chana masala', 'chickpea curry', 'senagalu kura', 'kondakadalai kuzhambu', 'channa masala'], { grams: 200, label: '1 bowl' }, { bowl: 200, katori: 150, serving: 200 },
      [['chickpeas, cooked', 130], ['onion', 30], ['tomato', 30]], { name: OIL, grams: 8, label: 'cooking oil' }),
    D('lemon-rice', 'Lemon rice (chitrannam)', ['lemon rice', 'chitrannam', 'nimmakaya pulihora', 'elumichai sadam', 'chitranna'], { grams: 220, label: '1 plate' }, { plate: 220, bowl: 220, serving: 220, cup: 170 },
      [['rice, cooked', 180], ['peanuts', 8]], { name: OIL, grams: 8, label: 'tempering oil' }),
    D('ragi-mudde', 'Ragi mudde', ['ragi mudde', 'ragi sangati', 'ragi mudda', 'ragi ball', 'ragi sankati'], { grams: 200, label: '1 ball' }, { piece: 200, serving: 200 },
      [['ragi flour', 60]], null),
    D('coconut-chutney', 'Coconut chutney', ['coconut chutney', 'kobbari pachadi', 'thengai chutney', 'chutney', 'pachadi'], { grams: 40, label: '2 tbsp' }, { tbsp: 20, serving: 40, bowl: 80, katori: 60 },
      [['coconut, fresh grated', 25], ['chana dal, cooked', 6]], { name: OIL, grams: 1.5, label: 'tempering oil' }),
    D('chai', 'Tea with milk and sugar', ['chai', 'tea', 'masala chai', 'milk tea', 'chaha', 'teneeru'], { grams: 150, label: '1 cup' }, { cup: 150, glass: 200, serving: 150 },
      [['milk, toned', 100], ['sugar', 6]], null)
  ];
  var DISH_INDEX = {}; DISHES.forEach(function (d) { DISH_INDEX[d.id] = d; });

  /* ---------- Quantities ---------- */
  var WORD_NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, half: 0.5, quarter: 0.25, couple: 2 };
  var UNIT_WORDS = {
    bowl: 'bowl', bowls: 'bowl', katori: 'katori', katoris: 'katori', katora: 'katori', cup: 'cup', cups: 'cup', plate: 'plate', plates: 'plate',
    piece: 'piece', pieces: 'piece', pc: 'piece', pcs: 'piece', no: 'piece', nos: 'piece', serving: 'serving', servings: 'serving', portion: 'serving', portions: 'serving',
    spoon: 'tbsp', spoons: 'tbsp', tbsp: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp', tsp: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp',
    ladle: 'ladle', ladles: 'ladle', glass: 'glass', glasses: 'glass', g: 'g', gm: 'g', gms: 'g', gram: 'g', grams: 'g', kg: 'kg', ml: 'ml', handful: 'handful', handfuls: 'handful'
  };
  var SIZE = { small: 0.75, mini: 0.6, medium: 1, large: 1.3, big: 1.3, huge: 1.6 };
  // Generic ingredient measures (grams per unit) for loose items. Honest defaults, shown to the person as assumptions.
  var LOOSE_UNITS = [
    [/^(ghee|neyyi)$/, { tsp: 4.7, tbsp: 14, spoon: 14 }],
    [/^(oil|vegetable oil|sunflower oil|groundnut oil|coconut oil|sesame oil|gingelly oil|mustard oil|nune)$/, { tsp: 4.5, tbsp: 13.5 }],
    [/^butter$/, { tsp: 4.7, tbsp: 14, piece: 10 }],
    [/^sugar$/, { tsp: 4, tbsp: 12 }], [/^(jaggery|bellam|gur)$/, { tsp: 5, tbsp: 15, piece: 20 }],
    [/^(egg|eggs|boiled egg|boiled eggs|egg white|egg whites)$/, { piece: 50, serving: 50 }],
    [/^(milk|toned milk|paalu)$/, { cup: 240, glass: 240, tbsp: 15 }], [/^(curd|dahi|perugu|yogurt|thayir)$/, { katori: 150, bowl: 200, cup: 220, tbsp: 15 }],
    [/^(buttermilk|majjiga|chaas|mor)$/, { glass: 250, cup: 240 }],
    [/^(rice|cooked rice|white rice|steamed rice|annam|sadam|chawal)$/, { cup: 160, bowl: 200, katori: 150, plate: 250, serving: 200 }],
    [/^banana$/, { piece: 100 }], [/^(apple|orange|guava)$/, { piece: 150 }], [/^(paneer)$/, { piece: 25, tbsp: 12 }], [/^(peanuts|groundnuts|almonds|cashews)$/, { handful: 30, tbsp: 10 }]
  ];

  // Split "2 chapatis, 1 bowl pappu with 1 tsp ghee" into entries.
  function splitEntries(text) {
    var t = String(text || '').replace(/\n+/g, ',').replace(/\s+(and|plus|with|along with|&)\s+(?=(?:\d|half|a |an |one |two |three |four |some |little |\d\/))/gi, ', ').replace(/\s*\+\s*/g, ', ').replace(/;/g, ',');
    return t.split(',').map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 14);
  }
  function parseQty(raw) {
    var s = norm(raw), out = { qty: null, unit: '', grams: 0, ml: 0, size: 1, rest: s, fatFactor: null, fatGrams: null, noQty: true };
    // fat modifiers on a dish
    var fm;
    if ((fm = s.match(/\b(?:cooked in|made with|made in|fried in|using)\s+(\d+(?:\.\d+)?|half|a|one|two|three)\s*(tsp|teaspoons?|tbsp|tablespoons?|spoons?)\s*(?:of\s+)?(?:oil|ghee|butter)\b/))) {
      var q = WORD_NUM[fm[1]] != null ? WORD_NUM[fm[1]] : Number(fm[1]); var u = UNIT_WORDS[fm[2]];
      out.fatGrams = q * (u === 'tsp' ? 4.5 : 13.5); s = s.replace(fm[0], ' ').replace(/\s+/g, ' ').trim();
    } else if (/\b(no oil|without oil|oil free|oil-free|no ghee|without ghee|dry roasted)\b/.test(s)) { out.fatFactor = 0; s = s.replace(/\b(no oil|without oil|oil free|oil-free|no ghee|without ghee|dry roasted)\b/g, ' ').replace(/\s+/g, ' ').trim(); }
    else if (/\b(less oil|little oil|low oil|light oil|less ghee|little ghee|low fat)\b/.test(s)) { out.fatFactor = 0.6; s = s.replace(/\b(less oil|little oil|low oil|light oil|less ghee|little ghee|low fat)\b/g, ' ').replace(/\s+/g, ' ').trim(); }
    else if (/\b(extra oil|more oil|lots of oil|oily|extra ghee|more ghee|loaded with ghee|heavy oil)\b/.test(s)) { out.fatFactor = 1.6; s = s.replace(/\b(extra oil|more oil|lots of oil|oily|extra ghee|more ghee|loaded with ghee|heavy oil)\b/g, ' ').replace(/\s+/g, ' ').trim(); }
    // leading quantity
    var m = s.match(/^(\d+\s+\d\/\d|\d+\/\d+|\d+(?:\.\d+)?|a|an|one|two|three|four|five|six|seven|eight|nine|ten|half|quarter|couple)\b\s*(?:of\s+)?(?:a\s+)?/);
    if (m) {
      var tok = m[1]; var qty;
      if (/^\d+\s+\d\/\d$/.test(tok)) { var pp = tok.split(/\s+/), fr = pp[1].split('/'); qty = Number(pp[0]) + Number(fr[0]) / Number(fr[1]); }
      else if (/^\d+\/\d+$/.test(tok)) { var f2 = tok.split('/'); qty = Number(f2[0]) / Number(f2[1]); }
      else qty = WORD_NUM[tok] != null ? WORD_NUM[tok] : Number(tok);
      out.qty = qty; out.noQty = false; s = s.slice(m[0].length);
      // "1.5 cups", "200g" (glued units handled below)
    } else {
      var glued = s.match(/^(\d+(?:\.\d+)?)(g|gm|gms|kg|ml|tsp|tbsp)\b\s*/);
      if (glued) { out.qty = Number(glued[1]); out.noQty = false; s = glued[2] + ' ' + s.slice(glued[0].length); }
    }
    var sz = s.match(/^(small|mini|medium|large|big|huge)\b\s*/); if (sz) { out.size = SIZE[sz[1]]; s = s.slice(sz[0].length); }
    var um = s.match(/^([a-z]+)\b\s*(?:of\s+)?/);
    if (um && UNIT_WORDS[um[1]] && !out.noQty) { out.unit = UNIT_WORDS[um[1]]; s = s.slice(um[0].length); }
    else if (um && UNIT_WORDS[um[1]] && out.noQty && /^(bowl|katori|cup|plate|glass|serving|portion|ladle|handful)$/.test(um[1])) { out.qty = 1; out.noQty = false; out.unit = UNIT_WORDS[um[1]]; s = s.slice(um[0].length); }
    if (out.unit === 'g' || out.unit === 'kg' || out.unit === 'ml') { out.grams = out.qty * (out.unit === 'kg' ? 1000 : 1); out.explicitGrams = true; }
    out.rest = s.replace(/^(of|the|some|my|our|homemade|home made|home-made)\s+/, '').replace(/\s*\((.*?)\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
    return out;
  }

  /* ---------- Matching ---------- */
  function allAliases(r) { return [r.name].concat(r.aliases || []).map(norm).filter(Boolean); }
  // Best recipe for a phrase. The person's own recipes win over starter dishes.
  function matchDish(phrase, recipes) {
    var p = norm(phrase); if (!p) return null;
    var best = null;
    function consider(rec, source, variant) {
      var list = variant ? (variant.aliases || []).map(norm).concat([norm(variant.label)]) : allAliases(rec);
      list.forEach(function (a) {
        if (!a) return;
        var hit = p === a ? 3 : (' ' + p + ' ').indexOf(' ' + a + ' ') >= 0 ? 2 : (a.length >= 6 && (' ' + a + ' ').indexOf(' ' + p + ' ') >= 0 && p.length >= 5) ? 1 : 0;
        if (!hit) return;
        var score = hit * 1000 + a.length + (source === 'yours' ? 5000 : 0);
        if (!best || score > best.score) best = { rec: rec, source: source, variant: variant || null, score: score, alias: a };
      });
    }
    Object.keys(recipes || {}).forEach(function (id) { var rec = recipes[id]; if (rec && !rec.archived) consider(rec, 'yours'); });
    DISHES.forEach(function (d) {
      consider(d, 'starter'); (d.variants || []).forEach(function (v) { consider(d, 'starter', v); });
    });
    return best;
  }

  function lookupIngredient(phrase) {
    var ref = R.findIngredient ? R.findIngredient(phrase) : null;
    if (ref) return ref;
    var n = norm(phrase).replace(/s$/, '');
    return R.findIngredient ? R.findIngredient(n) : null;
  }
  function looseUnitGrams(name, unit) {
    var n = norm(name), hit = null;
    LOOSE_UNITS.forEach(function (row) { if (!hit && row[0].test(n)) hit = row[1]; });
    return hit && hit[unit] ? hit[unit] : 0;
  }

  /* ---------- Computing ---------- */
  function sumIngredients(list) {
    var acc = { kcal: 0, p: 0, c: 0, f: 0, fib: 0 }, known = 0, total = 0;
    list.forEach(function (g) {
      var grams = Math.max(0, num(g.grams)); total += grams;
      var ref = lookupIngredient(g.name);
      if (ref) { known += grams; acc.kcal += ref.kcal * grams / 100; acc.p += ref.p * grams / 100; acc.c += ref.c * grams / 100; acc.f += ref.f * grams / 100; acc.fib += ref.fib * grams / 100; g.ref = ref.name; }
      else if (g.kcal != null && isFinite(Number(g.kcal))) { acc.kcal += num(g.kcal); acc.p += num(g.protein); acc.c += num(g.carbs); acc.f += num(g.fat); acc.fib += num(g.fibre); delete g.ref; }
      else delete g.ref;
    });
    return { kcal: Math.round(acc.kcal), p: r1(acc.p), c: r1(acc.c), f: r1(acc.f), fib: r1(acc.fib), coverage: total ? known / total : 0, total: total };
  }
  function finish(item) {
    var s = sumIngredients(item.ingredients);
    item.kcal = s.kcal; item.p = s.p; item.c = s.c; item.f = s.f; item.fib = s.fib; item.coverage = Math.round(s.coverage * 100);
    item.base = { grams: item.grams, kcal: item.kcal, p: item.p, c: item.c, f: item.f, fib: item.fib };
    var fromMacros = item.p * 4 + item.c * 4 + item.f * 9; item.mismatch = item.kcal > 40 && Math.abs(fromMacros - item.kcal) / item.kcal > 0.25;
    return item;
  }
  function recipeIngredients(rec, variant) {
    var base = variant && variant.ings ? variant.ings : rec.ings, fat = variant && variant.fat ? variant.fat : rec.fat;
    return { ings: base.map(function (r) { return Array.isArray(r) ? { name: r[0], grams: r[1] } : { name: r.name, grams: r.grams }; }), fat: fat ? { name: fat.name, grams: fat.grams, label: fat.label || 'cooking fat' } : null };
  }
  // Grams of the dish eaten, from quantity + unit (or explicit grams).
  function dishGrams(rec, q, usual) {
    var ser = rec.serving && rec.serving.grams ? rec.serving.grams : 150, units = rec.units || {}, notes = [];
    if (q.explicitGrams) return { grams: q.grams, notes: [] };
    if (q.noQty || !q.unit) {
      var per = q.noQty ? 1 : (q.qty || 1);
      if (q.noQty && usual && usual.grams) { notes.push('No portion given: using your usual portion (' + Math.round(usual.grams) + ' g, the middle of your last ' + usual.n + ' logs of this).'); return { grams: usual.grams, notes: notes, usedUsual: true }; }
      if (q.noQty) notes.push('No portion given: assumed 1 ' + (rec.serving.label || 'serving') + ' (' + ser + ' g).');
      return { grams: per * q.size * ser, notes: notes };
    }
    var unit = q.unit, g;
    if (unit === 'piece') g = units.piece != null ? units.piece : ser;
    else if (unit === 'tbsp') g = units.tbsp != null ? units.tbsp : 15;
    else if (unit === 'tsp') g = units.tsp != null ? units.tsp : 5;
    else if (unit === 'handful') g = units.handful != null ? units.handful : 30;
    else g = units[unit] != null ? units[unit] : (unit === 'cup' ? ser * 0.85 : unit === 'plate' ? ser * 1.2 : unit === 'ladle' ? 75 : unit === 'glass' ? 200 : ser);
    notes.push((q.qty === 1 ? '1 ' : q.qty + ' ') + unit + (q.qty === 1 ? '' : 's') + ' of ' + rec.name.toLowerCase().replace(/ \(.*/, '') + ' counted as ' + Math.round(g) + ' g each (Liftly’s typical home measure; change the grams if yours differs).');
    return { grams: q.qty * q.size * g, notes: notes };
  }
  // Build a reviewable item from a recipe (the person's own or a starter dish).
  function itemFromRecipe(rec, source, variant, q, opts) {
    opts = opts || {};
    var ri = recipeIngredients(rec, variant), ser = rec.serving.grams, dg = dishGrams(rec, q, opts.usual);
    var grams = Math.round(dg.grams), factor = ser > 0 ? grams / ser : 1;
    var ings = ri.ings.map(function (g) { return { name: g.name, grams: r1(g.grams * factor) }; });
    var assumptions = dg.notes.slice();
    var fatNote = '';
    if (ri.fat) {
      var fg = q.fatGrams != null ? q.fatGrams : q.fatFactor != null ? ri.fat.grams * q.fatFactor * factor : ri.fat.grams * factor;
      if (fg > 0 || q.fatFactor === 0) { if (fg > 0) ings.push({ name: ri.fat.name, grams: r1(fg), fat: true, label: ri.fat.label }); }
      fatNote = q.fatGrams != null ? 'Cooking fat as you said: about ' + Math.round(fg * 10) / 10 + ' g.' : q.fatFactor === 0 ? 'No cooking oil, as you said.' : q.fatFactor ? 'Cooking fat ' + (q.fatFactor < 1 ? 'reduced' : 'increased') + ' as you said (' + r1(fg) + ' g).' : 'Assumed ' + r1(fg) + ' g ' + ri.fat.label + ' for this serving. Home cooking varies, so change it if yours differs.';
      assumptions.push(fatNote);
    }
    if (variant) assumptions.push('Recipe: ' + variant.label + '.');
    var item = {
      name: variant ? variant.label.replace(/ \(.*/, '') : rec.name, input: q.original || '', portion: portionLabel(q, rec, grams), grams: grams, unknown: false,
      confidence: q.explicitGrams ? 'high' : 'medium', assumptions: assumptions, ingredients: ings,
      basis: source === 'yours' ? 'my-recipe' : 'recipe', recipe: { id: rec.id, source: source, version: source === 'yours' ? (rec.version || 1) : 0, name: rec.name, variant: variant ? variant.id : '' },
      spread: rec.spread || 0.25
    };
    finish(item);
    item.range = rangeFor(item, ri.fat, q);
    item.questions = [];
    if (ri.fat && rec.spread >= 0.35 && q.fatGrams == null && q.fatFactor == null && source !== 'yours') {
      item.questions.push({ kind: 'fat', question: 'How much cooking oil or ghee does your ' + item.name.toLowerCase().replace(/ \(.*/, '') + ' usually have per serving?', options: [{ label: 'Little (about 1 tsp)', grams: 4.5 }, { label: 'Usual (about ' + Math.round(ri.fat.grams) + ' g)', grams: ri.fat.grams }, { label: 'A lot (about 2 tbsp)', grams: 27 }] });
    }
    return item;
  }
  function portionLabel(q, rec, grams) { return (q.noQty ? '' : q.qty + ' ' + (q.unit || 'serving') + ' · ') + '≈ ' + grams + ' g'; }
  // Calories can swing with the oil and the portion: show the plausible spread instead of one confident number.
  function rangeFor(item, fat, q) {
    var base = item.kcal, fatIdx = item.ingredients.findIndex(function (g) { return g.fat; });
    var fatKcal = fatIdx >= 0 ? (lookupIngredient(item.ingredients[fatIdx].name) || { kcal: 884 }).kcal * item.ingredients[fatIdx].grams / 100 : 0;
    var portion = q && q.explicitGrams ? 0.05 : 0.15, fatSwing = q && (q.fatGrams != null || q.fatFactor != null) ? 0.15 : 0.6;
    var lo = (base - fatKcal) * (1 - portion) + fatKcal * (1 - fatSwing) * (1 - portion), hi = (base - fatKcal) * (1 + portion) + fatKcal * (1 + fatSwing * 1.6) * (1 + portion);
    return { low: Math.round(lo / 5) * 5, high: Math.round(hi / 5) * 5 };
  }
  function itemFromLooseIngredient(ref, q, entryName) {
    var name = ref.name, grams, notes = [];
    if (q.explicitGrams) grams = q.grams;
    else {
      var unit = q.unit || 'serving', per = looseUnitGrams(name, unit) || looseUnitGrams(entryName, unit);
      if (!per && /^(serving|piece)$/.test(unit) || q.noQty) per = per || looseUnitGrams(name, 'piece') || looseUnitGrams(name, 'serving') || 100;
      if (!per) per = 100;
      grams = (q.noQty ? 1 : q.qty) * q.size * per;
      notes.push((q.noQty ? '1 ' : q.qty + ' ') + (q.unit || 'serving') + ' of ' + name + ' counted as ' + Math.round(per) + ' g' + (q.noQty ? ' (no portion given)' : '') + '.');
    }
    var item = { name: name.replace(/, (cooked|raw)$/, ''), input: q.original || '', portion: '≈ ' + Math.round(grams) + ' g', grams: Math.round(grams), unknown: false, confidence: q.explicitGrams ? 'high' : 'medium', assumptions: notes,
      ingredients: [{ name: name, grams: Math.round(grams * 10) / 10 }], basis: 'ingredient', recipe: null, spread: 0.1, questions: [] };
    finish(item); item.range = { low: Math.round(item.kcal * 0.9 / 5) * 5, high: Math.round(item.kcal * 1.1 / 5) * 5 }; return item;
  }

  /* ---------- Resolve one text entry ---------- */
  // ctx: { recipes, usual(name) -> {grams, n} | null }
  function resolveEntry(raw, ctx) {
    ctx = ctx || {};
    var q = parseQty(raw); q.original = raw;
    var phrase = q.rest;
    var dish = matchDish(phrase, ctx.recipes);
    // a loose partial hit on a dish name must not beat an exact ingredient ("paneer" is paneer, not paneer curry)
    if (dish && dish.score % 5000 < 2000 && lookupIngredient(phrase)) dish = null;
    if (dish) {
      var usual = ctx.usual ? ctx.usual(dish.rec.name) || ctx.usual(phrase) : null;
      var item = itemFromRecipe(dish.rec, dish.source, dish.variant, q, { usual: usual });
      item.input = raw; return item;
    }
    var ref = lookupIngredient(phrase);
    if (ref) { var it = itemFromLooseIngredient(ref, q, phrase); it.input = raw; return it; }
    return null;
  }
  // Split and resolve a whole entry. Anything not matched is returned for AI or the offline list to handle.
  function resolveText(text, ctx) {
    var entries = splitEntries(text), items = [], unmatched = [];
    entries.forEach(function (e) { var it = resolveEntry(e, ctx); if (it) items.push({ at: entries.indexOf(e), item: it }); else unmatched.push({ at: entries.indexOf(e), text: e }); });
    return { items: items, unmatched: unmatched, entries: entries };
  }

  /* ---------- Editing an item ---------- */
  function recompute(item) { var kept = item.grams; finish(item); item.grams = kept; item.base = { grams: item.grams, kcal: item.kcal, p: item.p, c: item.c, f: item.f, fib: item.fib }; if (item.basis !== 'edited' && item.basis !== 'ai' && item.basis !== 'unknown' && item.basis !== 'catalog') item.edited = true; return item; }
  // Portion changed: every ingredient (including the cooking fat) scales with it.
  function rescalePortion(item, grams) {
    var g = num(grams); if (!(g > 0) || !(item.grams > 0)) return item;
    var k = g / item.grams; item.ingredients.forEach(function (x) { x.grams = r1(x.grams * k); }); item.grams = Math.round(g); finish(item); item.grams = Math.round(g);
    item.base = { grams: item.grams, kcal: item.kcal, p: item.p, c: item.c, f: item.f, fib: item.fib }; return item;
  }
  function setFat(item, grams) {
    var i = item.ingredients.findIndex(function (g) { return g.fat; });
    if (i < 0) { if (num(grams) > 0) item.ingredients.push({ name: OIL, grams: num(grams), fat: true, label: 'cooking oil' }); }
    else if (num(grams) > 0) item.ingredients[i].grams = num(grams); else item.ingredients.splice(i, 1);
    item.assumptions = item.assumptions.filter(function (a) { return !/cooking (fat|oil)|Assumed .* g /i.test(a); }); item.assumptions.push('Cooking fat set to ' + r1(num(grams)) + ' g by you.');
    item.questions = (item.questions || []).filter(function (x) { return x.kind !== 'fat'; });
    var keep = item.grams; finish(item); item.grams = keep; item.base.grams = keep; item.range = rangeFor(item, null, { fatGrams: num(grams) }); return item;
  }

  /* ---------- The person's own recipes (versioned, never overwritten) ---------- */
  function slug(s) { return norm(s).replace(/ /g, '-').slice(0, 40) || 'recipe'; }
  // Turn a reviewed item into a recipe version. recipes is returned as a new object; earlier versions stay.
  function saveRecipeVersion(recipes, item, meta, nowIso) {
    recipes = JSON.parse(JSON.stringify(recipes || {}));
    var name = String(meta.name || item.name).trim().slice(0, 60);
    var serving = { grams: Math.max(1, Math.round(num(item.grams))), label: meta.servingLabel || (item.recipe && item.recipe.name ? 'your serving' : '1 serving') };
    var ings = item.ingredients.filter(function (g) { return !g.fat; }).map(function (g) { return { name: g.name, grams: r1(num(g.grams)) }; });
    var fatI = item.ingredients.find(function (g) { return g.fat; });
    var fat = fatI ? { name: fatI.name, grams: r1(num(fatI.grams)), label: fatI.label || 'cooking fat' } : null;
    var id = meta.id || (item.recipe && item.recipe.source === 'yours' && item.recipe.id) || null;
    var created = false, rec = id ? recipes[id] : null;
    if (!rec && !meta.newRecipe) {
      // Same name as one of the person's recipes: add a version instead of a second copy.
      var same = Object.keys(recipes).find(function (k) { return norm(recipes[k].name) === norm(name) && !recipes[k].archived; });
      if (same) { id = same; rec = recipes[id]; }
    }
    var aliases = (meta.aliases || []).concat(item.input ? [stripQty(item.input)] : []).map(norm).filter(function (a) { return a && a.length > 2; });
    if (!rec) {
      id = 'r-' + slug(name) + '-' + String(Date.parse(nowIso) || Date.now()).slice(-6);
      rec = { id: id, name: name, aliases: [], basedOn: item.recipe && item.recipe.source === 'starter' ? item.recipe.id : null, serving: serving, units: {}, ings: ings, fat: fat, version: 1, versions: [], createdAt: nowIso, updatedAt: nowIso, archived: false };
      recipes[id] = rec; created = true;
    } else {
      rec.versions = (rec.versions || []).concat([{ v: rec.version || 1, at: rec.updatedAt || rec.createdAt, serving: rec.serving, ings: rec.ings, fat: rec.fat, note: rec.note || '' }]);
      rec.version = (rec.version || 1) + 1; rec.serving = serving; rec.ings = ings; rec.fat = fat; rec.updatedAt = nowIso; rec.archived = false;
    }
    rec.note = meta.note || '';
    aliases.forEach(function (a) { if (rec.aliases.indexOf(a) < 0 && a !== norm(rec.name)) rec.aliases.push(a); });
    // A version made from a starter dish answers to all the starter's names, so "pappu" finds the person's own pappu.
    if (created && item.recipe && item.recipe.source === 'starter') {
      var st = DISH_INDEX[item.recipe.id];
      if (st) st.aliases.forEach(function (a) { var na = norm(a); if (rec.aliases.indexOf(na) < 0 && na !== norm(rec.name)) rec.aliases.push(na); });
    }
    rec.units = rec.units || {};
    return { recipes: recipes, id: id, version: rec.version, created: created };
  }
  function stripQty(input) { var q = parseQty(input); return q.rest; }
  function restoreVersion(recipes, id, v, nowIso) {
    recipes = JSON.parse(JSON.stringify(recipes || {})); var rec = recipes[id]; if (!rec) return { recipes: recipes, ok: false };
    var old = (rec.versions || []).find(function (x) { return x.v === v; }); if (!old) return { recipes: recipes, ok: false };
    rec.versions.push({ v: rec.version, at: rec.updatedAt, serving: rec.serving, ings: rec.ings, fat: rec.fat, note: rec.note || '' });
    rec.version += 1; rec.serving = old.serving; rec.ings = old.ings; rec.fat = old.fat; rec.updatedAt = nowIso; rec.note = 'Restored from version ' + v;
    return { recipes: recipes, ok: true, version: rec.version };
  }

  /* ---------- Usual portions: a plain statistic over the person's own log ---------- */
  function usualPortions(meals) {
    var by = {};
    (meals || []).forEach(function (m) {
      var g = m.unit === 'g' ? num(m.amount) : (m.est && num(m.est.grams)) || 0; if (!(g > 0)) return;
      var k = norm(m.name); (by[k] = by[k] || []).push(g);
    });
    return function (name) {
      var a = by[norm(name)]; if (!a || a.length < 3) return null;
      var s = a.slice().sort(function (x, y) { return x - y; }), mid = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
      return { grams: Math.round(mid), n: a.length };
    };
  }

  /* ---------- Past foods: everything in the log, one line per food ----------
     Same name = same food. It is offered with the portion eaten most often (the latest one if that is a tie), so a day
     with a double helping does not become the new normal. Quick totals and entries without calories are left out. */
  function foodWords(s) { return String(s || '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}.]+/gu, ' ').trim(); }
  function pastFoods(meals, slot) {
    var by = {};
    (meals || []).forEach(function (m) {
      if (!m || !m.date || m.source === 'quick' || !(num(m.kcal) > 0)) return;
      var k = foodWords(m.name); if (!k) return;
      var g = by[k] = by[k] || { key: k, name: m.name, n: 0, here: 0, last: '', portions: {} };
      g.n++; if (slot && m.slot === slot) g.here++; if (m.date >= g.last) { g.last = m.date; g.name = m.name; }
      var pk = [m.amount, m.unit, Math.round(num(m.kcal))].join('|'), p = g.portions[pk] = g.portions[pk] || { n: 0, m: m };
      p.n++; if (m.date >= p.m.date) p.m = m;
    });
    return Object.keys(by).map(function (k) {
      var g = by[k], best = Object.keys(g.portions).map(function (x) { return g.portions[x]; }).sort(function (a, b) { return b.n - a.n || String(b.m.date).localeCompare(String(a.m.date)); })[0];
      return { key: k, name: g.name, n: g.n, here: g.here, last: g.last, m: best.m };
    });
  }
  function mostEaten(a, b) { return b.n - a.n || String(b.last).localeCompare(String(a.last)) || a.name.localeCompare(b.name); }
  function hasWords(key, terms) { var w = key.split(' '); return terms.every(function (t) { return w.some(function (x) { return x.indexOf(t) === 0; }); }); }
  function inOrder(key, terms) { var w = key.split(' '); for (var i = 0; i + terms.length <= w.length; i++) if (terms.every(function (t, j) { return w[i + j].indexOf(t) === 0; })) return true; return false; }
  function searchPast(list, query) { var t = foodWords(query).split(' ').filter(Boolean); return t.length ? list.filter(function (g) { return hasWords(g.key, t); }) : list.slice(); }
  // What is being typed may be a whole food ("dal and rice") or the last of several ("2 cups rice, cur").
  // start = where that part of the text begins, so choosing a food takes away only what was typed for it.
  var SPLIT = /,|;|\n|\+|&|\band\b|\bwith\b/gi, QTY = /^\s*(?:(?:\d+(?:[.,\/]\d+)?|[½¼¾]|half\s+an?|an?|half|one|two|three|four|five|six)\s*)?(?:(?:g|grams?|kg|ml|cups?|bowls?|plates?|glass(?:es)?|pieces?|servings?|slices?|tbsp|tsp|scoops?)\b\s*)?(?:of\s+)?/i;
  function matchTyped(list, text) {
    var t = String(text || ''), none = { start: 0, found: [] };
    var tryAt = function (start, several) { // several: with a comma or "and" in it, it is one food only if the words follow each other in its name
      var part = t.slice(start), bare = part.replace(QTY, ''), q = foodWords(foodWords(bare) ? bare : part); if (q.length < 2) return null;
      var hit = searchPast(list, q); if (!hit.length && bare !== part) hit = searchPast(list, part);
      if (several) hit = hit.filter(function (g) { return inOrder(g.key, q.split(' ')); });
      return hit.length ? { start: start, q: q, found: hit } : null;
    };
    if (foodWords(t).length < 2) return none;
    var at = 0, m; SPLIT.lastIndex = 0; while ((m = SPLIT.exec(t))) at = m.index + m[0].length;
    var r = tryAt(0, at > 0) || (at ? tryAt(at) : null); if (!r) return none;
    r.found.sort(function (a, b) { return (b.key.indexOf(r.q) === 0) - (a.key.indexOf(r.q) === 0) || b.here - a.here || mostEaten(a, b); });
    return { start: r.start, found: r.found };
  }
  // The same entry at another size. Always worked out from the first portion, so changing your mind never adds up rounding.
  function timesPortion(base, f) {
    var e = JSON.parse(JSON.stringify(base)), r1 = function (v) { return Math.round(num(v) * f * 10) / 10; }; if (f === 1) return e;
    e.kcal = Math.round(num(base.kcal) * f); ['p', 'c', 'f'].forEach(function (k) { e[k] = r1(base[k]); }); if (base.fib != null) e.fib = r1(base.fib);
    ['na', 'k'].forEach(function (k) { if (base[k] != null) e[k] = Math.round(num(base[k]) * f); });
    if (num(base.amount) > 0) e.amount = base.unit === 'g' || base.unit === 'ml' ? Math.round(base.amount * f) : Math.round(base.amount * f * 100) / 100;
    if (e.est) {
      if (e.est.range) e.est.range = { low: Math.round(num(e.est.range.low) * f), high: Math.round(num(e.est.range.high) * f) };
      if (num(e.est.grams) > 0) e.est.grams = Math.round(e.est.grams * f);
      if (Array.isArray(e.est.ingredients)) e.est.ingredients.forEach(function (g) { g.grams = Math.round(num(g.grams) * f); });
      if (e.est.portion) e.est.portion = f + ' × ' + e.est.portion;
    }
    return e;
  }

  /* ---------- Merging recipes edited on two devices ----------
     Different recipes merge cleanly. If the same recipe changed on both sides, the later edit becomes the current version and the
     other side's version is kept in the history. Nothing is dropped. */
  function sameContent(a, b) { return JSON.stringify([a.serving, a.ings, a.fat]) === JSON.stringify([b.serving, b.ings, b.fat]); }
  function mergeRecipeSame(l, r) {
    var win = String(r.updatedAt || '') > String(l.updatedAt || '') ? r : l, lose = win === l ? r : l;
    if (sameContent(l, r)) { var m = JSON.parse(JSON.stringify(win)); m.archived = !!(l.archived && r.archived); return m; }
    var hist = [];
    [l, r].forEach(function (x) { (x.versions || []).forEach(function (v) { hist.push(v); }); });
    hist.push({ at: lose.updatedAt, serving: lose.serving, ings: lose.ings, fat: lose.fat, note: 'Edited on another device at the same time' });
    hist.push({ at: win.updatedAt, serving: win.serving, ings: win.ings, fat: win.fat, note: win.note || '' });
    hist.sort(function (a, b) { return String(a.at).localeCompare(String(b.at)) || JSON.stringify([a.serving, a.ings, a.fat]).localeCompare(JSON.stringify([b.serving, b.ings, b.fat])); });
    var seen = {}, uniq = hist.filter(function (v) { var k = JSON.stringify([v.serving, v.ings, v.fat]); if (seen[k]) return false; seen[k] = 1; return true; });
    var cur = JSON.parse(JSON.stringify(win));
    // the winner's own content is the current version, so drop its copy from the history
    uniq = uniq.filter(function (v) { return JSON.stringify([v.serving, v.ings, v.fat]) !== JSON.stringify([cur.serving, cur.ings, cur.fat]); });
    uniq.forEach(function (v, i) { v.v = i + 1; });
    cur.versions = uniq; cur.version = uniq.length + 1;
    cur.aliases = Array.from(new Set((l.aliases || []).concat(r.aliases || [])));
    return cur;
  }
  function mergeRecipes(L, R2, B) {
    var out = {}; B = B || {};
    Object.keys(Object.assign({}, L, R2, B)).forEach(function (id) {
      var l = L[id], r = R2[id], b = B[id], lj = JSON.stringify(l), rj = JSON.stringify(r), bj = JSON.stringify(b), v;
      if (lj === rj) v = l; else if (lj === bj) v = r; else if (rj === bj) v = l;
      else if (l && r) v = mergeRecipeSame(l, r);
      else v = l || r; // one side deleted it, the other edited it: keep the edit
      if (v != null) out[id] = v;
    });
    return out;
  }

  window.LiftlyFood = {
    DISHES: DISHES, splitEntries: splitEntries, parseQty: parseQty, matchDish: matchDish, resolveEntry: resolveEntry, resolveText: resolveText,
    itemFromRecipe: itemFromRecipe, recompute: recompute, rescalePortion: rescalePortion, setFat: setFat, sumIngredients: sumIngredients, rangeFor: rangeFor,
    saveRecipeVersion: saveRecipeVersion, restoreVersion: restoreVersion, usualPortions: usualPortions, pastFoods: pastFoods, mostEaten: mostEaten, searchPast: searchPast, matchTyped: matchTyped, timesPortion: timesPortion, mergeRecipes: mergeRecipes, dishById: function (id) { return DISH_INDEX[id] || null; }, norm: norm
  };
})();
