/* Liftly app: the single owner of state, rendering and events.
   Saved data stays in this browser under the existing keys:
   liftly-functional-v1 (profile, food, weight, activity, build), liftly-hevy-v1 (workouts, sessions, history),
   liftly-research-v1 (confirmed food days, training block). */
(function () {
  'use strict';
  var R = window.LiftlyResearch, F = window.LiftlyFood;
  var S = window.LiftlySync;
  if (!R) { console.error('Liftly: liftly-research.js did not load.'); return; }
  if (!S) { // a saved older index.html does not list liftly-sync.js yet: load it, then start again (once)
    if (window.liftlySyncRetried) { console.error('Liftly: liftly-sync.js did not load.'); return; }
    window.liftlySyncRetried = true;
    ['liftly-sync.js', 'liftly-app.js'].forEach(function (src) { var el = document.createElement('script'); el.src = src; el.async = false; document.body.appendChild(el); });
    return;
  }

  var KEY = { app: 'liftly-functional-v1', old: 'liftly-preview-v1', logger: 'liftly-hevy-v1', research: 'liftly-research-v1' };
  var DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

  /* ================= Utilities ================= */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v) { return R.number(v); }
  function readJson(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (_) { return null; } }
  function uid(p) { return p + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6); }
  function today() { return R.today(); }
  function weekdayName(d) { return DAYS[((d || new Date()).getDay() + 6) % 7]; }
  var DAY_MONTH = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }); // built once: long lists format hundreds of dates
  function fmtDate(key) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key || '')) return key ? String(key) : 'Undated';
    var d = new Date(key + 'T12:00:00');
    return DAY_MONTH.format(d);
  }
  function fmtDateY(key) { return fmtDate(key) + (/^\d{4}/.test(key || '') && key.slice(0, 4) !== today().slice(0, 4) ? ' ' + key.slice(0, 4) : ''); }
  function fmtTime(sec) { sec = Math.max(0, Math.floor(sec)); return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0'); }
  function round1(v) { return Math.round(v * 10) / 10; }
  function debounce(fn, ms) { var t = 0; return function () { var a = arguments, self = this; clearTimeout(t); t = setTimeout(function () { fn.apply(self, a); }, ms); }; }

  /* ================= Reference data ================= */
    var foods=[
      {name:'Greek yogurt',detail:'170 g',kcal:100,p:17,c:6,f:0,servingGrams:170,defaultAmount:170,defaultUnit:'g',aliases:['greek yoghurt','strained yogurt']},
      {name:'Oats',detail:'40 g',kcal:150,p:5,c:27,f:3,servingGrams:40,defaultAmount:40,defaultUnit:'g',aliases:['oatmeal']},
      {name:'Eggs',detail:'2 large',kcal:144,p:13,c:1,f:10,servingGrams:100,gramsPerPiece:50,defaultAmount:2,defaultUnit:'piece',aliases:['egg','whole egg','whole eggs']},
      {name:'Chicken breast',detail:'120 g cooked',kcal:198,p:37,c:0,f:4,servingGrams:120,defaultAmount:120,defaultUnit:'g',aliases:['chicken','cooked chicken breast']},
      {name:'Banana',detail:'1 medium',kcal:105,p:1,c:27,f:0,servingGrams:118,gramsPerPiece:118,defaultAmount:1,defaultUnit:'piece',aliases:['banana medium']},
      {name:'Rice',detail:'150 g cooked',kcal:195,p:4,c:42,f:0,servingGrams:150,defaultAmount:150,defaultUnit:'g',aliases:['cooked rice','white rice','steamed rice']},
      {name:'Whey protein',detail:'1 scoop',kcal:120,p:24,c:3,f:1,servingGrams:30,defaultAmount:1,defaultUnit:'serving',aliases:['whey','protein powder']},
      {name:'Almonds',detail:'20 g',kcal:116,p:4,c:4,f:10,servingGrams:20,defaultAmount:20,defaultUnit:'g',aliases:['almond']},
      {name:'Low fat paneer (Milky Mist)',detail:'100 g · values from your screenshot',kcal:200,p:18,c:4,f:12,servingGrams:100,gramsPerPiece:100,defaultAmount:100,defaultUnit:'g',aliases:['low fat paneer','milky mist paneer']},
      {name:'Bisi Bele Bath',detail:'150 g · values from your screenshot',kcal:210,p:6,c:30,f:8,servingGrams:150,defaultAmount:150,defaultUnit:'g',aliases:['bisibelebath','bisi bele bhath']},
      {name:'Kaju Katli',detail:'1 piece (~15 g) · values from your screenshot',kcal:100,p:2,c:11,f:5,servingGrams:15,gramsPerPiece:15,defaultAmount:1,defaultUnit:'piece',aliases:['kaju katli sweet','kaju barfi','cashew katli']}
    ];
    var foodReference=[
      ['Apple with skin',52,.3,13.8,.2,'piece',182,['apple','apples','red apple','green apple'],182,125,8,3],
      ['Avocado',160,2,8.5,14.7,'g',100,['avocado flesh','avocados'],150,15,5,2],
      ['Apricot',48,1.4,11.1,.4,'piece',35,['apricots'],155,10,3,1],
      ['Banana, raw',89,1.1,22.8,.3,'piece',118,['banana raw','bananas','plantain'],225,15,5,2],
      ['Blueberries',57,.7,14.5,.3,'g',100,['blueberry'],145,15,5,2],
      ['Grapes',69,.7,18.1,.2,'g',100,['grape','green grapes','black grapes'],150,10,3,1],
      ['Guava',68,2.6,14.3,1,'piece',100,['guavas','amrood'],165,15,5,2],
      ['Jackfruit',95,1.7,23,.6,'g',100,['kathal','jack fruit'],165,15,5,2],
      ['Kiwi',61,1.1,14.7,.5,'piece',75,['kiwifruit','kiwis'],180,15,5,2],
      ['Mango',60,.8,15,.4,'g',100,['mangoes','aam'],165,15,5,2],
      ['Orange',47,.9,11.8,.1,'piece',131,['oranges','mandarin orange'],180,15,5,2],
      ['Papaya',43,.5,10.8,.3,'g',100,['pawpaw'],145,15,5,2],
      ['Pear',57,.4,15.2,.1,'piece',178,['pears'],170,15,5,2],
      ['Pineapple',50,.5,13.1,.1,'g',100,['ananas'],165,15,5,2],
      ['Pomegranate arils',83,1.7,18.7,1.2,'g',100,['pomegranate','anar'],175,15,5,2],
      ['Strawberries',32,.7,7.7,.3,'g',100,['strawberry'],150,15,5,2],
      ['Watermelon',30,.6,7.6,.2,'g',100,['tarbooj'],150,15,5,2],
      ['Chikoo (sapodilla)',83,.4,19.9,1.1,'piece',100,['sapodilla','sapota','chikoo'],170,15,5,2],
      ['Lemon juice',22,.4,6.9,.2,'ml',100,['lemon','lime juice'],240,15,5,2],
      ['Dates, dried',282,2.5,75,0.4,'piece',24,['date','khajoor','dates'],160,15,5,2],
      ['Raisins',299,3.1,79.2,.5,'g',100,['kishmish'],145,15,5,2],
      ['Carrot, raw',41,.9,9.6,.2,'piece',61,['carrot','carrots','gajar'],130,15,5,2],
      ['Broccoli, raw',34,2.8,6.6,.4,'g',100,['broccoli'],90,15,5,2],
      ['Cauliflower, raw',25,1.9,5,.3,'g',100,['cauliflower','gobi'],100,15,5,2],
      ['Spinach, raw',23,2.9,3.6,.4,'g',100,['spinach','palak'],30,10,3,1],
      ['Potato, boiled',87,1.9,20.1,.1,'g',100,['boiled potato','aloo boiled'],210,15,5,2],
      ['Potato, baked',93,2.5,21.2,.1,'g',100,['baked potato'],210,15,5,2],
      ['Sweet potato, boiled',76,1.4,17.7,.1,'g',100,['boiled sweet potato','shakarkandi'],200,15,5,2],
      ['Tomato, raw',18,.9,3.9,.2,'piece',123,['tomato','tomatoes'],180,15,5,2],
      ['Onion, raw',40,1.1,9.3,.1,'piece',110,['onion','onions','pyaaz'],160,15,5,2],
      ['Cucumber with peel',15,.7,3.6,.1,'g',100,['cucumber','cucumbers','kheera'],120,15,5,2],
      ['Bell pepper',31,1,6,.3,'piece',119,['capsicum','bell peppers','shimla mirch'],150,15,5,2],
      ['Green peas',81,5.4,14.5,.4,'g',100,['peas','matar','green pea'],145,15,5,2],
      ['Green beans',31,1.8,7,.2,'g',100,['french beans','green bean'],125,15,5,2],
      ['Cabbage, raw',25,1.3,5.8,.1,'g',100,['cabbage'],90,15,5,2],
      ['Brussels sprouts',43,3.4,9,.3,'g',100,['brussels sprout'],88,15,5,2],
      ['Mushrooms, white',22,3.1,3.3,.3,'g',100,['mushroom','button mushroom'],70,15,5,2],
      ['Zucchini',17,1.2,3.1,.3,'g',100,['courgette'],125,15,5,2],
      ['Eggplant',25,1,5.9,.2,'g',100,['aubergine','brinjal','baingan'],100,15,5,2],
      ['Okra',33,1.9,7.5,.2,'g',100,['lady finger','bhindi','okra'],100,15,5,2],
      ['Beetroot, raw',43,1.6,9.6,.2,'g',100,['beet','beets','beetroot'],135,15,5,2],
      ['Pumpkin, cooked',20,.7,4.9,.1,'g',100,['pumpkin','kaddu'],245,15,5,2],
      ['Bottle gourd, cooked',14,.6,3.4,.1,'g',100,['lauki','doodhi','bottle gourd'],240,15,5,2],
      ['Bitter gourd, cooked',19,1,4.3,.2,'g',100,['bitter melon','karela'],240,15,5,2],
      ['Sweet corn, cooked',96,3.4,21,.8,'g',100,['corn','makai','sweetcorn'],165,15,5,2],
      ['Lettuce, romaine',17,1.2,3.3,.3,'g',100,['lettuce','salad greens'],47,10,3,1],
      ['Asparagus, cooked',22,2.4,4.1,.2,'g',100,['asparagus'],180,15,5,2],
      ['Garlic',149,6.4,33.1,.5,'g',100,['garlic clove'],136,15,5,2],
      ['Ginger',80,1.8,17.8,.8,'g',100,['adrak'],96,15,5,2],
      ['White rice, cooked',130,2.7,28.2,.3,'g',100,['cooked white rice','steamed white rice','plain rice','chawal'],158,15,5,2],
      ['Brown rice, cooked',123,2.7,25.6,1,'g',100,['cooked brown rice'],195,15,5,2],
      ['Basmati rice, cooked',121,3.5,25.2,.4,'g',100,['cooked basmati','basmati chawal'],158,15,5,2],
      ['Quinoa, cooked',120,4.4,21.3,1.9,'g',100,['cooked quinoa'],185,15,5,2],
      ['Pasta, cooked',157,5.8,30.9,.9,'g',100,['cooked pasta','macaroni cooked'],140,15,5,2],
      ['Whole wheat bread',247,13,41,4.2,'piece',32,['wholemeal bread','brown bread slice'],120,15,5,2],
      ['White bread',266,8.9,49,3.3,'piece',29,['bread slice','white bread slice'],120,15,5,2],
      ['Whole wheat flour (atta)',340,13.2,72.5,2.5,'g',100,['atta','wheat flour','chapati flour'],120,8,3,1],
      ['Roti / chapati, plain',297,9.8,46,7.5,'piece',40,['roti','chapati','phulka'],120,15,5,2],
      ['Plain naan',290,9.1,48,5.6,'piece',90,['naan','plain naan bread'],150,15,5,2],
      ['Poha, cooked',130,2.5,26,2,'g',100,['cooked poha','aval','flattened rice cooked'],180,15,5,2],
      ['Idli',58,2,12,.4,'piece',40,['idly','idlis'],180,15,5,2],
      ['Dosa, plain',168,4,26,5,'piece',80,['plain dosa','dosai'],180,15,5,2],
      ['Upma, vegetable',150,4,22,5,'g',100,['rava upma','suji upma'],180,15,5,2],
      ['Oats, dry rolled',379,13.2,67.7,6.5,'g',100,['rolled oats dry','dry oats','porridge oats'],81,8,3,1],
      ['Cornflakes',357,7.5,84,0.4,'g',100,['corn flakes'],30,8,3,1],
      ['Ragi flour',336,7.3,72,1.5,'g',100,['finger millet flour','nachni flour'],120,8,3,1],
      ['Besan (gram flour)',387,22.4,57.8,6.7,'g',100,['chickpea flour','besan'],92,8,3,1],
      ['Puffed rice',402,6.3,90,0.5,'g',100,['murmura','kurmura'],15,4,2,1],
      ['Sourdough bread',289,11.1,56.4,2.4,'piece',40,['sourdough slice'],120,15,5,2],
      ['Pancake, plain',227,6.4,28.3,9.7,'piece',77,['pancakes'],150,15,5,2],
      ['Chickpeas, boiled',164,8.9,27.4,2.6,'g',100,['cooked chickpeas','chana boiled','kabuli chana'],165,15,5,2],
      ['Lentils, cooked',116,9,20.1,.4,'g',100,['cooked lentils','masoor dal cooked','dal'],198,15,5,2],
      ['Red lentils, cooked',116,9,20.1,.4,'g',100,['masoor dal','red lentil dal'],198,15,5,2],
      ['Moong dal, cooked',105,7,19,.4,'g',100,['mung dal cooked','yellow moong dal'],200,15,5,2],
      ['Toor dal, cooked',120,6.8,21.5,1.5,'g',100,['arhar dal cooked','pigeon pea dal'],200,15,5,2],
      ['Black beans, cooked',132,8.9,23.7,.5,'g',100,['cooked black beans'],172,15,5,2],
      ['Kidney beans, cooked',127,8.7,22.8,.5,'g',100,['rajma cooked','rajma'],177,15,5,2],
      ['Edamame, cooked',121,11.9,8.9,5.2,'g',100,['edamame beans'],155,15,5,2],
      ['Soy chunks, dry',345,52,33,.5,'g',100,['soya chunks dry','textured soy protein'],40,8,3,1],
      ['Tofu, firm',144,17.3,2.8,8.7,'g',100,['firm tofu'],125,15,5,2],
      ['Tempeh',193,20.3,7.6,10.8,'g',100,['tempe'],100,15,5,2],
      ['Peanut butter',588,25,20,50,'g',100,['peanut butter smooth','groundnut butter'],270,16,5,2],
      ['Peanuts, roasted',587,24.4,21.3,49.7,'g',100,['roasted peanuts','groundnuts','moongphali'],145,15,5,2],
      ['Almonds, raw',579,21.2,21.6,49.9,'g',100,['raw almonds'],143,15,5,2],
      ['Cashews, raw',553,18.2,30.2,43.9,'g',100,['cashew nuts','kaju'],137,15,5,2],
      ['Walnuts',654,15.2,13.7,65.2,'g',100,['walnut'],120,15,5,2],
      ['Pistachios',560,20.2,27.2,45.3,'g',100,['pistachio','pista'],123,15,5,2],
      ['Chia seeds',486,16.5,42.1,30.7,'g',100,['chia'],170,12,4,1],
      ['Flaxseed',534,18.3,28.9,42.2,'g',100,['linseed','flax seeds'],150,10,3,1],
      ['Pumpkin seeds',559,30.2,10.7,49.1,'g',100,['pepitas'],129,10,3,1],
      ['Sunflower seeds',584,20.8,20,51.5,'g',100,['sunflower seed'],140,10,3,1],
      ['Paneer, full fat',265,18.3,1.2,20.8,'g',100,['full fat paneer','paneer regular','cottage cheese indian','paneer'],100,15,5,2],
      ['Cottage cheese',98,11.1,3.4,4.3,'g',100,['cottage cheese 2 percent'],210,15,5,2],
      ['Milk, whole',61,3.2,4.8,3.3,'ml',100,['whole milk','full cream milk','doodh','milk'],244,15,5,2],
      ['Milk, 2% fat',50,3.3,4.8,2,'ml',100,['reduced fat milk','2 percent milk'],244,15,5,2],
      ['Milk, skim',34,3.4,5,.1,'ml',100,['skimmed milk','fat free milk','toned milk'],244,15,5,2],
      ['Soy milk, unsweetened',33,2.9,.7,1.6,'ml',100,['unsweetened soy milk'],243,15,5,2],
      ['Yogurt, plain whole milk',61,3.5,4.7,3.3,'g',100,['plain yogurt','curd','dahi','yogurt'],245,15,5,2],
      ['Yogurt, plain low fat',63,5.3,7,1.6,'g',100,['low fat yogurt','low fat curd'],245,15,5,2],
      ['Cheddar cheese',403,24.9,1.3,33.1,'g',100,['cheddar'],28,15,5,2],
      ['Mozzarella cheese',280,27.5,3.1,17.1,'g',100,['mozzarella'],28,15,5,2],
      ['Butter',717,.9,.1,81.1,'g',100,['salted butter','unsalted butter'],227,14,5,2],
      ['Ghee',900,0,0,100,'g',100,['clarified butter'],210,13,5,2],
      ['Egg, whole cooked',155,12.6,1.1,10.6,'piece',50,['egg','eggs','whole egg','whole eggs','boiled egg'],50,15,5,2],
      ['Egg white, cooked',52,10.9,.7,.2,'piece',33,['egg whites','egg white'],33,15,5,2],
      ['Chicken breast, cooked',165,31,0,3.6,'g',100,['cooked chicken breast','grilled chicken breast','chicken breast grilled'],140,15,5,2],
      ['Chicken thigh, cooked',209,26,0,10.9,'g',100,['cooked chicken thigh'],140,15,5,2],
      ['Chicken leg, cooked',216,27.3,0,11.2,'piece',120,['drumstick cooked','chicken drumstick'],120,15,5,2],
      ['Turkey breast, cooked',135,29,0,1.6,'g',100,['turkey breast'],140,15,5,2],
      ['Beef, lean cooked',217,26.1,0,11.8,'g',100,['lean beef cooked','steak lean'],140,15,5,2],
      ['Pork loin, cooked',196,29,0,7.9,'g',100,['pork tenderloin cooked'],140,15,5,2],
      ['Salmon, cooked',206,22.1,0,12.4,'g',100,['cooked salmon','grilled salmon','salmon'],140,15,5,2],
      ['Tuna, canned in water',116,25.5,0,1,'g',100,['canned tuna','tuna in water'],120,15,5,2],
      ['Tuna, cooked',132,28,0,1.3,'g',100,['fresh tuna cooked'],140,15,5,2],
      ['Sardines, canned',208,24.6,0,11.5,'g',100,['sardine','sardines'],120,15,5,2],
      ['Prawns, cooked',99,24,0.2,.3,'g',100,['shrimp cooked','prawn cooked','shrimp'],120,15,5,2],
      ['Rohu, cooked',97,17.8,0,2.6,'g',100,['rohu fish'],140,15,5,2],
      ['Cod, cooked',89,19.9,0,.7,'g',100,['cooked cod'],140,15,5,2],
      ['Bacon, cooked',541,37,1.4,42,'g',100,['cooked bacon'],15,15,5,2],
      ['Olive oil',884,0,0,100,'ml',100,['extra virgin olive oil'],216,14,5,2],
      ['Coconut oil',892,0,0,100,'ml',100,['coconut oil'],218,14,5,2],
      ['Sunflower oil',884,0,0,100,'ml',100,['cooking oil','oil'],218,14,5,2],
      ['Mayonnaise',680,1,.6,75,'g',100,['mayo'],220,14,5,2],
      ['Ketchup',112,1.3,27.4,.2,'g',100,['tomato ketchup'],270,17,5,2],
      ['Honey',304,.3,82.4,0,'g',100,['madhu'],340,21,7,2],
      ['Sugar, white',387,0,100,0,'g',100,['table sugar','white sugar'],200,12,4,1],
      ['Dark chocolate',598,7.8,45.9,42.6,'g',100,['dark chocolate 70 percent'],170,10,3,1],
      ['Milk chocolate',535,7.6,59.4,29.7,'g',100,['chocolate'],170,10,3,1],
      ['Potato chips',536,7,53,34,'g',100,['crisps','chips'],35,8,3,1],
      ['Popcorn, air popped',387,12.9,77.9,4.5,'g',100,['plain popcorn'],8,2,1,0.5],
      ['Biscuit, plain tea',480,7,70,18,'piece',10,['tea biscuit','plain biscuit'],10,15,5,2],
      ['Oreo-style chocolate sandwich cookie',480,5,72,20,'piece',11,['chocolate sandwich cookie','cream biscuit'],11,15,5,2],
      ['Samosa, potato',262,5,32,12,'piece',100,['aloo samosa','samosa'],100,15,5,2],
      ['Pakora, mixed vegetable',280,6,28,16,'g',100,['pakoda','bhajiya','vegetable fritter'],150,15,5,2],
      ['Vada, medu',260,8,34,10,'piece',60,['medu vada','ulundu vadai'],60,15,5,2],
      ['Dhokla',160,8,25,3,'g',100,['khaman dhokla','khaman'],150,15,5,2],
      ['Chole, prepared',150,7,22,4,'g',100,['chana masala','chole masala'],180,15,5,2],
      ['Rajma curry',140,7,20,4,'g',100,['kidney bean curry'],180,15,5,2],
      ['Dal tadka',120,6,16,4,'g',100,['dal fry','yellow dal tadka'],180,15,5,2],
      ['Sambar',60,3,9,1.5,'g',100,['sambhar'],240,15,5,2],
      ['Rasam',35,1.5,5,.8,'ml',100,['tomato rasam'],240,15,5,2],
      ['Palak paneer',150,8,7,10,'g',100,['saag paneer'],180,15,5,2],
      ['Butter chicken',180,14,8,10,'g',100,['murgh makhani'],180,15,5,2],
      ['Chicken curry',150,15,6,7,'g',100,['Indian chicken curry'],180,15,5,2],
      ['Paneer butter masala',220,9,10,16,'g',100,['paneer makhani'],180,15,5,2],
      ['Mixed vegetable curry',100,3,12,5,'g',100,['sabzi','vegetable sabzi','mixed veg curry'],180,15,5,2],
      ['Aloo gobi',95,3,14,3,'g',100,['aloo gobhi'],180,15,5,2],
      ['Biryani, chicken',160,9,20,5,'g',100,['chicken biryani'],250,15,5,2],
      ['Biryani, vegetable',150,4,25,4,'g',100,['veg biryani','vegetable biryani'],250,15,5,2],
      ['Khichdi',110,4,19,2,'g',100,['khichri','moong dal khichdi'],250,15,5,2],
      ['Pulao, vegetable',145,3,25,3,'g',100,['veg pulao','vegetable pulao'],220,15,5,2],
      ['Bisi Bele Bath, typical',140,4,20,5,'g',100,['bisi bele bath typical'],250,15,5,2],
      ['Curd rice',130,4,21,3,'g',100,['thayir sadam','yogurt rice'],250,15,5,2],
      ['Lemon rice',170,3,27,5,'g',100,['chitranna'],220,15,5,2],
      ['Pav bhaji',150,4,21,6,'g',100,['pav bhaji'],250,15,5,2],
      ['Pani puri (one piece)',35,.7,5.5,1.2,'piece',15,['golgappa','puchka'],15,15,5,2],
      ['Papad, roasted',351,25,59,1.5,'piece',8,['papadum','roasted papad'],8,15,5,2],
      ['Gulab jamun',320,5,48,12,'piece',40,['gulab jamun'],40,15,5,2],
      ['Jalebi',370,3,67,10,'g',100,['jilebi'],100,15,5,2],
      ['Rasgulla',186,4,32,4,'piece',50,['rasagulla'],50,15,5,2],
      ['Ladoo, besan',460,10,55,22,'piece',40,['besan ladoo','laddu'],40,15,5,2],
      ['Kheer, rice pudding',120,3,20,3,'g',100,['payasam','rice kheer'],250,15,5,2],
      ['Ice cream, vanilla',207,3.5,24,11,'g',100,['vanilla ice cream'],132,15,5,2],
      ['Pizza, cheese',266,11,33,10,'piece',107,['cheese pizza slice'],107,15,5,2],
      ['Burger, beef',295,17,24,14,'piece',200,['beef burger'],200,15,5,2],
      ['French fries',312,3.4,41,15,'g',100,['fries','french fry'],71,15,5,2],
      ['Instant noodles, prepared',138,4.5,18,5.5,'g',100,['instant noodles','maggi noodles cooked'],250,15,5,2],
      ['Whey protein powder, typical',400,80,8,6,'g',100,['whey isolate','whey powder'],30,8,3,1],
      ['Protein bar, typical',350,25,35,12,'piece',60,['protein bar'],60,15,5,2],
      ['Coffee, black',2,.1,0,0,'ml',100,['black coffee'],240,15,5,2],
      ['Tea with milk and sugar',40,1.5,6,1,'ml',100,['chai','milk tea','masala chai'],240,15,5,2],
      ['Coconut water',19,.7,3.7,.2,'ml',100,['nariyal pani'],240,15,5,2],
      ['Orange juice, unsweetened',45,.7,10.4,.2,'ml',100,['fresh orange juice'],248,15,5,2],
      ['Lassi, sweet',90,3,14,2,'ml',100,['sweet lassi'],240,15,5,2],
      ['Buttermilk, plain',40,3.3,4.8,.9,'ml',100,['chaas','salted buttermilk'],240,15,5,2]
    ];
    foods=foods.concat(foodReference.map(function(r){var unit=r[5]||'g',portionGrams=Number(r[6])||100,multiplier=portionGrams/100,pieceGrams=unit==='piece'?portionGrams:0,detail=unit==='piece'?'1 piece (~'+portionGrams+' g) · typical reference':unit==='ml'?'100 ml · typical reference':unit==='serving'?'1 serving (~'+portionGrams+' g) · typical reference':'100 g · typical reference';return{name:r[0],detail:detail,kcal:Math.round(r[1]*multiplier),p:Math.round(r[2]*multiplier*10)/10,c:Math.round(r[3]*multiplier*10)/10,f:Math.round(r[4]*multiplier*10)/10,servingGrams:portionGrams,gramsPerPiece:pieceGrams,defaultAmount:unit==='piece'?1:unit==='serving'?1:100,defaultUnit:unit,gramsPerCup:Number(r[8])||0,gramsPerTbsp:Number(r[9])||0,gramsPerTsp:Number(r[10])||0,aliases:r[7]||[]}}));
  var exercises=[
    'Barbell Bench Press','Paused Bench Press','Close-Grip Bench Press','Wide-Grip Bench Press','Reverse-Grip Bench Press','Spoto Press','Floor Press','Board Press','Pin Press','Incline Barbell Bench Press','Decline Barbell Bench Press','Incline Dumbbell Press','Flat Dumbbell Press','Decline Dumbbell Press','Dumbbell Floor Press','Dumbbell Squeeze Press','Smith Machine Bench Press','Smith Machine Incline Press','Machine Chest Press','Plate-Loaded Chest Press','Hammer Strength Chest Press','Cable Chest Press','Single-Arm Cable Chest Press','Standing Cable Fly','Low-to-High Cable Fly','High-to-Low Cable Fly','Pec Deck Fly','Dumbbell Fly','Incline Dumbbell Fly','Weighted Dip','Chest Dip','Push-up','Wide Push-up','Close-Grip Push-up','Diamond Push-up','Decline Push-up','Incline Push-up','Deficit Push-up','Archer Push-up','Ring Push-up','Ring Dip','Svend Press','Guillotine Press',
    'Conventional Deadlift','Sumo Deadlift','Trap Bar Deadlift','Romanian Deadlift','Dumbbell Romanian Deadlift','Stiff-Leg Deadlift','Deficit Deadlift','Block Pull','Rack Pull','Snatch-Grip Deadlift','Paused Deadlift','Barbell Row','Pendlay Row','Yates Row','Meadows Row','T-Bar Row','Landmine Row','Chest-Supported T-Bar Row','Dumbbell Row','One-Arm Dumbbell Row','Chest-Supported Dumbbell Row','Seal Row','Inverted Row','Smith Machine Row','Seated Cable Row','Close-Grip Cable Row','Wide-Grip Cable Row','Single-Arm Cable Row','Machine Row','Chest-Supported Machine Row','Barbell Pullover','Dumbbell Pullover','Cable Pullover','Straight-Arm Pulldown','Lat Pulldown','Wide-Grip Lat Pulldown','Close-Grip Lat Pulldown','Neutral-Grip Lat Pulldown','Underhand Lat Pulldown','Single-Arm Lat Pulldown','Pull-up','Weighted Pull-up','Chin-up','Weighted Chin-up','Neutral-Grip Pull-up','Assisted Pull-up','Scapular Pull-up','Back Extension','45-Degree Back Extension','Reverse Hyperextension','Good Morning','Barbell Shrug','Dumbbell Shrug','Behind-the-Back Shrug',
    'Standing Barbell Overhead Press','Seated Barbell Overhead Press','Push Press','Push Jerk','Dumbbell Shoulder Press','Seated Dumbbell Shoulder Press','Arnold Press','Z Press','Smith Machine Shoulder Press','Machine Shoulder Press','Landmine Press','Single-Arm Landmine Press','Barbell Front Raise','Dumbbell Front Raise','Cable Front Raise','Dumbbell Lateral Raise','Cable Lateral Raise','Lean-Away Cable Lateral Raise','Machine Lateral Raise','Partial Lateral Raise','Upright Row','Wide-Grip Upright Row','Dumbbell Rear-Delt Fly','Cable Rear-Delt Fly','Reverse Pec Deck','Chest-Supported Rear-Delt Raise','Face Pull','Face Pull with External Rotation','Cuban Press','Bradford Press','Lu Raise','Scaption Raise','Handstand Push-up','Pike Push-up',
    'Barbell Curl','EZ-Bar Curl','Dumbbell Curl','Alternating Dumbbell Curl','Incline Dumbbell Curl','Hammer Curl','Cross-Body Hammer Curl','Preacher Curl','EZ-Bar Preacher Curl','Dumbbell Preacher Curl','Spider Curl','Concentration Curl','Cable Curl','Single-Arm Cable Curl','Bayesian Cable Curl','High Cable Curl','Drag Curl','Reverse Curl','Zottman Curl','21s Curl','Machine Biceps Curl','Barbell Wrist Curl','Behind-the-Back Wrist Curl','Reverse Wrist Curl','Wrist Roller','Pronation and Supination','Plate Pinch Hold','Dead Hang','Farmer Carry','Trap Bar Farmer Carry','Towel Grip Hang',
    'Triceps Pushdown','Rope Triceps Pushdown','Straight-Bar Pushdown','Reverse-Grip Pushdown','Single-Arm Cable Pushdown','Overhead Cable Triceps Extension','Rope Overhead Extension','Dumbbell Overhead Triceps Extension','EZ-Bar Skull Crusher','Lying Dumbbell Triceps Extension','Incline Skull Crusher','Rolling Triceps Extension','French Press','JM Press','Bench Dip','Parallel-Bar Dip','Assisted Dip','Dumbbell Triceps Kickback','Cable Triceps Kickback','Cross-Body Cable Extension','Tate Press',
    'Barbell Back Squat','High-Bar Back Squat','Low-Bar Back Squat','Paused Back Squat','Box Squat','Anderson Squat','Pin Squat','Safety-Bar Squat','Front Squat','Paused Front Squat','Zercher Squat','Overhead Squat','Goblet Squat','Dumbbell Squat','Smith Machine Squat','Hack Squat','Pendulum Squat','Belt Squat','Leg Press','45-Degree Leg Press','Horizontal Leg Press','Single-Leg Press','Close-Stance Leg Press','Wide-Stance Leg Press','Sissy Squat','Spanish Squat','Wall Sit','Barbell Split Squat','Bulgarian Split Squat','Rear-Foot-Elevated Split Squat','Dumbbell Split Squat','Walking Lunge','Reverse Lunge','Forward Lunge','Lateral Lunge','Barbell Lunge','Dumbbell Lunge','Deficit Reverse Lunge','Step-up','High Box Step-up','Lateral Step-up','Leg Extension','Single-Leg Extension','Cyclist Squat','Terminal Knee Extension',
    'Lying Leg Curl','Seated Leg Curl','Standing Leg Curl','Single-Leg Curl','Cable Leg Curl','Nordic Hamstring Curl','Assisted Nordic Curl','Glute-Ham Raise','Slider Leg Curl','Stability-Ball Leg Curl','Roman Chair Hamstring Raise','Single-Leg Romanian Deadlift','Cable Pull-Through','Barbell Hip Thrust','Dumbbell Hip Thrust','Smith Machine Hip Thrust','Machine Hip Thrust','Barbell Glute Bridge','Single-Leg Glute Bridge','Weighted Glute Bridge','Frog Pump','Cable Glute Kickback','Machine Glute Kickback','Quadruped Hip Extension','45-Degree Hip Extension','Banded Glute Bridge','Hip Abduction Machine','Cable Hip Abduction','Banded Lateral Walk','Monster Walk','Clamshell','Hip Adduction Machine','Cable Hip Adduction','Copenhagen Plank',
    'Standing Calf Raise','Seated Calf Raise','Leg Press Calf Raise','Donkey Calf Raise','Single-Leg Calf Raise','Smith Machine Calf Raise','Tibialis Raise','Seated Tibialis Raise','Toe Raise',
    'Barbell Snatch','Power Snatch','Hang Snatch','Hang Power Snatch','Block Snatch','Muscle Snatch','Snatch Pull','Snatch-Grip High Pull','Clean and Jerk','Power Clean','Hang Power Clean','Hang Clean','Squat Clean','Block Clean','Muscle Clean','Clean Pull','Clean High Pull','Split Jerk','Power Jerk','Jerk Balance','Dumbbell Snatch','Kettlebell Snatch','Kettlebell Clean','Kettlebell Clean and Press','Kettlebell Swing','Turkish Get-Up','Kettlebell Windmill','Kettlebell Goblet Squat','Kettlebell Clean and Squat',
    'Crunch','Sit-up','Decline Sit-up','Weighted Sit-up','Cable Crunch','Kneeling Cable Crunch','Machine Crunch','Reverse Crunch','Hanging Knee Raise','Hanging Leg Raise','Captain’s Chair Knee Raise','Toes-to-Bar','V-up','Ab Wheel Rollout','Barbell Rollout','Plank','Weighted Plank','RKC Plank','Side Plank','Copenhagen Side Plank','Hollow-Body Hold','Dead Bug','Bird Dog','Pallof Press','Half-Kneeling Pallof Press','Cable Woodchop','High-to-Low Woodchop','Low-to-High Woodchop','Russian Twist','Medicine-Ball Russian Twist','Suitcase Carry',
    'Sled Push','Sled Drag','Prowler Push','Backward Sled Drag','Yoke Carry','Sandbag Carry','Sandbag Bear-Hug Carry','Atlas Stone Load','Tire Flip','Battle Ropes','Medicine-Ball Slam','Box Jump','Broad Jump','Burpee','Jump Rope','Rowing Machine','Air Bike','Assault Bike','Ski Erg','Elliptical','Treadmill Incline Walk',
    'Band Pull-Apart','Band Face Pull','Band External Rotation','Cable External Rotation','Side-Lying External Rotation','Prone Y Raise','Prone T Raise','Scapular Push-up','Scapular Wall Slide','Wall Slide','Glute Bridge March','Bodyweight Squat','Bodyweight Reverse Lunge'
  ];
  var group=name=>{let x=name.toLowerCase();if(/calf|tibialis|toe raise/.test(x))return 'Calves';if(/hamstring|leg curl|nordic|glute-ham|stiff-leg|romanian deadlift|good morning|slider leg curl|stability-ball leg curl/.test(x))return 'Hamstrings';if(/glute|hip thrust|hip extension|glute bridge|frog pump|kickback|hip abduction|hip adduction|lateral walk|monster walk|clamshell|pull-through/.test(x))return 'Glutes & hips';if(/snatch|clean|jerk|swing|turkish get-up|windmill|atlas stone|tire flip|sled|prowler|yoke|sandbag|battle ropes|medicine-ball slam|box jump|broad jump|burpee|jump rope|rowing machine|air bike|ski erg|assault bike|elliptical|treadmill/.test(x))return 'Olympic & conditioning';if(/crunch|sit-up|knee raise|leg raise|toes-to-bar|v-up|rollout|plank|hollow|dead bug|bird dog|pallof|woodchop|russian twist|suitcase carry/.test(x))return 'Core';if(/wrist|pronation|supination|plate pinch|dead hang|farmer carry|gripper|grip (hang|trainer|strength)|towel/.test(x))return 'Forearms & grip';if(/triceps|skull crusher|pushdown|french press|jm press|tate press|bench dip|parallel-bar dip|triceps extension|triceps kickback|overhead extension|cross-body cable extension|(close|narrow)[- ]grip\b.*(bench|push-?up|floor press)|diamond push-?up/.test(x))return 'Triceps';if(/curl|biceps|preacher|spider|concentration|bayesian|zottman|drag curl|21s/.test(x))return 'Biceps';if(/squat|leg press|lunge|split squat|step-up|leg extension|sissy|spanish squat|wall sit|cyclist squat|terminal knee|adduction machine/.test(x))return 'Quads & legs';if(/shoulder|overhead press|arnold press|\bz press|push press|push jerk|landmine press|lateral raise|front raise|rear[- ]delt|reverse fly|reverse pec deck|upright row|cuban press|bradford|lu raise|scaption|handstand push|pike push/.test(x))return 'Shoulders';if(/bench|chest|pec|push-up|dip|svend|guillotine|\bflye?s?\b|(floor|squeeze|spoto|board|pin) press|(incline|decline|flat)\b.*\bpress/.test(x))return 'Chest';if(/deadlift|row|pulldown|pull-up|chin-up|back extension|hyperextension|shrug|pullover|face pull|block pull|rack pull|\blat\b/.test(x))return 'Back';if(/band|external rotation|prone y|prone t|scapular|wall slide/.test(x))return 'Mobility & rehab';return 'Full body & other'};
  var baseGroup = group;
  // Checked first, because another word in the name would win: rows, pulldowns and pull-ups are back movements even when
  // the name mentions the chest, a snatch-grip deadlift is not an Olympic lift, and a triceps kickback is not a glute kickback.
  group = function (name) { if (/triceps kickback/i.test(name)) return 'Triceps'; return /snatch-grip deadlift|\brow\b|pulldown|pull-up|chin-up|pullover/i.test(name) && !/upright row/i.test(name) ? 'Back' : baseGroup(name); };
  var groups = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Quads & legs', 'Hamstrings', 'Glutes & hips', 'Calves', 'Core', 'Forearms & grip', 'Olympic & conditioning', 'Mobility & rehab', 'Full body & other'];

  /* ================= State ================= */
  var app = Object.assign({ name: 'Athlete', goal: 'Build strength', days: 3, equipment: 'Full gym', meals: [], weights: [], activities: [], logs: {}, readiness: 'Ready', build: null }, readJson(KEY.app) || readJson(KEY.old) || {});
  var logger = readJson(KEY.logger) || {};
  var research = readJson(KEY.research) || {};

  (function migrate() {
    ['meals', 'weights', 'activities'].forEach(function (k) { if (!Array.isArray(app[k])) app[k] = []; });
    if (!app.logs || typeof app.logs !== 'object') app.logs = {};
    app.meals.forEach(function (m) { var k = R.dateKey(m.date); m.date = k || today(); });
    app.activities.forEach(function (a) { var k = R.dateKey(a.date); if (k) a.date = k; });
    if (app.build && typeof app.build !== 'object') app.build = null;
    if (research.readiness && !app.readinessMigrated) { app.readiness = research.readiness; app.readinessMigrated = true; }
    if (!research.confirmedFood || typeof research.confirmedFood !== 'object') research.confirmedFood = {};
    if (!research.blockStart) research.blockStart = today();
    // Phase 0/1 additions. Nothing is removed; old fields stay as they were.
    if (!Array.isArray(app.readinessLog)) app.readinessLog = [];
    if (!Array.isArray(app.targetLog)) app.targetLog = [];
    ['recipes', 'foodDays', 'proposals'].forEach(function (k) { if (!research[k] || typeof research[k] !== 'object' || Array.isArray(research[k])) research[k] = {}; });
    // A day you confirmed before this version is a Complete day. Everything else is Unknown until you say otherwise.
    Object.keys(research.confirmedFood).forEach(function (d) {
      var c = research.confirmedFood[d];
      if (c && !research.foodDays[d]) research.foodDays[d] = { state: 'complete', kcal: num(c.kcal), count: num(c.count), at: c.confirmedAt || '' };
    });

    if (!Array.isArray(logger.workouts)) logger.workouts = [];
    if (!Array.isArray(logger.history)) logger.history = [];
    if (!logger.sessions || typeof logger.sessions !== 'object') logger.sessions = {};
    if (!Array.isArray(logger.customExercises)) logger.customExercises = [];
    if (!logger.restSeconds) logger.restSeconds = 90;
    if (!logger.steps || typeof logger.steps !== 'object' || Array.isArray(logger.steps)) logger.steps = {};
    // how each exercise is loaded (labels only), per exercise name, synced with the training log like the steps
    if (!logger.loads || typeof logger.loads !== 'object' || Array.isArray(logger.loads)) logger.loads = {};
    if (!logger.workouts.length) {
      var src = Array.isArray(app.plan) && app.plan.length ? app.plan : (Array.isArray(app.workouts) ? app.workouts : []);
      logger.workouts = src.map(function (w, i) { return { id: 'w-' + i + '-' + Date.now().toString(36), name: w.name || 'Workout ' + (i + 1), day: w.day || '', type: w.type || 'Strength', minutes: num(w.minutes || w.duration) || 45, exercises: w.exercises || [] }; });
    }
    var planNames = (Array.isArray(app.plan) ? app.plan : []).map(function (w) { return String(w.name || '').toLowerCase(); });
    var customNames = (Array.isArray(app.workouts) ? app.workouts : []).map(function (w) { return String(w.name || '').toLowerCase(); });
    logger.workouts.forEach(function (w, wi) {
      if (!w.id) w.id = uid('w');
      if (!w.source) w.source = customNames.indexOf(String(w.name).toLowerCase()) < 0 && planNames.indexOf(String(w.name).toLowerCase()) >= 0 ? 'build' : 'custom';
      if (w.day == null) w.day = '';
      if (!w.minutes) w.minutes = 45;
      w.exercises = (Array.isArray(w.exercises) ? w.exercises : []).map(function (e, ei) {
        var name = typeof e === 'string' ? e : (e.name || e.exercise || 'Exercise');
        var reps = String((e && (e.reps || e.repRange)) || '8-10').replace(/\s*reps?$/i, '').replace('–', '-');
        return { id: (e && e.id) || ('e-' + wi + '-' + ei + '-' + Date.now().toString(36)), name: name, sets: Math.max(1, num(e && (e.sets || e.setCount)) || 3), reps: reps, weight: String((e && (e.weight != null ? e.weight : e.load)) || '') };
      }).map(function (e, ei) { var was = w.exercises && w.exercises[ei]; if (was && was.just && was.just.at && (!was.just.back || (was.just.back.id && was.just.back.name))) e.just = was.just; return e; }); // only in this workout for now
    });
    Object.keys(logger.sessions).forEach(function (k) { delete logger.sessions[k].modal; delete logger.sessions[k].replaceId; });
    if (!logger.activeId || !findWorkout(logger.activeId)) logger.activeId = logger.workouts[0] ? logger.workouts[0].id : null;
  })();

  // When this browser's storage is full, the newest state is kept in IndexedDB (a separate, much larger store) and picked
  // up on the next start. It is used only if it is newer than the last successful normal save.
  // Nothing touches the spare copy until startup has looked at it (spareReady), or the first save would replace it with older data.
  var saveFailed = false, spareKept = null, spareReady = false, storageWarned = false;
  function savedAtKey() { return 'liftly-saved-at:' + ownerTag(); }
  function writeLocal() {
    try {
      localStorage.setItem(KEY.app, JSON.stringify(app));
      localStorage.setItem(KEY.logger, JSON.stringify(logger));
      localStorage.setItem(KEY.research, JSON.stringify(research));
      if (!spareReady) return;
      localStorage.setItem(savedAtKey(), String(Date.now()));
      if (saveFailed) { saveFailed = storageWarned = false; spareKept = null; dropSpare(); refreshAccount(); }
    } catch (_) {
      saveFailed = true; if (!spareReady) return;
      keepSpare().then(function () { spareKept = true; }, function () { spareKept = false; }).then(function () {
        if (!saveFailed) return; refreshAccount();
        if (!storageWarned) { storageWarned = true; toast(storageFullText(), 9000); }
      });
    }
  }
  function storageFullText() {
    return spareKept ? 'This browser’s storage is full. Your latest logs are kept in Liftly’s spare storage on this device. Export a backup from Progress, then free some space.'
      : 'This browser’s storage is full and your latest logs are NOT saved on this device. Keep Liftly open' + (sync && sync.ready ? ' until it says Synced' : '') + ', and export a backup from Progress now.';
  }
  function spareId() { return 'spare:' + ownerTag(); }
  function keepSpare() { var rec = { id: spareId(), owner: 'spare', at: Date.now(), json: JSON.stringify({ app: app, logger: logger, research: research }) }; return idbDo('readwrite', function (st) { st.put(rec); }); }
  function dropSpare() { idbDo('readwrite', function (st) { st.delete(spareId()); }).catch(function () {}); }
  function recoverSpare() {
    var over = false, rec = null;
    function finish() {
      if (over) return; over = true; spareReady = true;
      var d = null; try { if (rec && rec.at > num(localStorage.getItem(savedAtKey()))) d = JSON.parse(rec.json); } catch (_) {}
      if (d && d.app && d.logger && d.research) { app = d.app; logger = d.logger; research = d.research; migrateAfterLoad(); LIB_INDEX = null; saveFailed = true; }
      if (saveFailed) { writeLocal(); render(); } // stays "failed", and is kept again, until a normal save works
    }
    return Promise.race([idbDo('readonly', function (st) { return st.get(spareId()); }).then(function (x) { rec = x; }), new Promise(function (r) { setTimeout(r, 3000); })]).then(finish, finish);
  }
  function save() {
    writeLocal();
    if (sync && sync.ready) schedulePush();
  }
  var saveSoon = debounce(save, 300);

  /* ================= UI-only state (not saved) ================= */
  var ui = { view: 'today', picker: null, pickerQuery: '', pickerGroup: '', food: { editRec: null, editIndex: null, override: false, base: null, originalName: '' }, foodQuery: '' };

  /* ================= Food helpers ================= */
  function norm(x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function stripPortion(x) { return norm(x).replace(/^\d+(?:\s+\d+)?\s*(kg|g|grams?|ml|cups?|tbsp|tsp|pieces?|pcs?|servings?|scoops?)?\s+/, '').replace(/\s+\d+(?:\s+\d+)?\s*(kg|g|grams?|ml|cups?|tbsp|tsp|pieces?|pcs?|servings?|scoops?)$/, ''); }
  function matchFood(name) {
    var nq = stripPortion(name);
    if (!nq) return null;
    var exact = foods.find(function (f) { return [norm(f.name)].concat((f.aliases || []).map(norm)).indexOf(nq) >= 0; });
    if (exact || nq.length < 3) return exact || null;
    var best = null, bestLength = 0;
    foods.forEach(function (f) {
      [norm(f.name)].concat((f.aliases || []).map(norm)).forEach(function (a) {
        if (a && (a.indexOf(nq) === 0 || nq.indexOf(a) >= 0 && a.length >= 3) && a.length > bestLength) { best = f; bestLength = a.length; }
      });
    });
    return best;
  }
  function portionFactor(food, amount, unit) {
    amount = Number(amount) || 0;
    var grams = Math.max(1, Number(food.servingGrams) || 100);
    var measure = unit === 'piece' ? Number(food.gramsPerPiece) || 0 : unit === 'cup' ? Number(food.gramsPerCup) || 150 : unit === 'tbsp' ? Number(food.gramsPerTbsp) || 15 : unit === 'tsp' ? Number(food.gramsPerTsp) || 5 : 0;
    if (unit === 'g' || unit === 'ml') return amount / grams;
    if (measure) return amount * measure / grams;
    return amount; // servings, or pieces for a food without a piece weight
  }
  function scaledFood(food, amount, unit) {
    var k = portionFactor(food, amount, unit);
    return { kcal: Math.round(food.kcal * k), p: round1(food.p * k), c: round1(food.c * k), f: round1(food.f * k) };
  }
  function portionFromName(text, food) {
    var m = String(text || '').match(/(\d+(?:[.,]\d+)?)\s*(kg|g|grams?|ml|millilit(?:er|re)s?|cups?|tablespoons?|tbsp|teaspoons?|tsp|pieces?|pcs?|servings?|scoops?)\b/i);
    if (m) {
      var amount = Number(m[1].replace(',', '.')), raw = m[2].toLowerCase();
      var unit = /^kg$/.test(raw) ? 'g' : /^g|gram/.test(raw) ? 'g' : /^ml|millilit/.test(raw) ? 'ml' : /^cup/.test(raw) ? 'cup' : /^(tbsp|tablespoon)/.test(raw) ? 'tbsp' : /^(tsp|teaspoon)/.test(raw) ? 'tsp' : /^piece|pcs?/.test(raw) ? 'piece' : 'serving';
      if (raw === 'kg') amount *= 1000;
      return { amount: amount, unit: unit, explicit: true };
    }
    var lead = String(text || '').match(/^\s*(\d+(?:[.,]\d+)?)\s+/);
    if (lead && food && (food.defaultUnit === 'piece' || food.defaultUnit === 'serving')) return { amount: Number(lead[1].replace(',', '.')), unit: food.defaultUnit, explicit: true };
    return food ? { amount: food.defaultAmount || 100, unit: food.defaultUnit || 'g', explicit: false } : null;
  }
  window.LIFTLY_FOOD_LOOKUP = function (name) { var f = matchFood(name); return f ? { name: f.name } : null; };

  function dayMeals(k) { return app.meals.filter(function (m) { return m.date === k; }); }
  function todayMeals() { return dayMeals(today()); }
  // The day the Food screen shows and logs to: today, unless you opened an earlier day.
  function foodDay() { return ui.foodDay && ui.foodDay < today() ? ui.foodDay : today(); }
  function onToday() { return foodDay() === today(); }
  function dayName(k) { return k === today() ? 'today' : k === daysAgoKey(1) ? 'yesterday' : fmtDateY(k); }
  function mealTotals(list) { return list.reduce(function (a, m) { a.kcal += num(m.kcal); a.p += num(m.p); a.c += num(m.c); a.f += num(m.f); a.fib += num(m.fib); return a; }, { kcal: 0, p: 0, c: 0, f: 0, fib: 0 }); }

  /* ================= Targets ================= */
  /* ---------- Food-day states: Complete / Incomplete / Unknown ----------
     Only a day you mark yourself is Complete or Incomplete. Anything else is Unknown, and Unknown never counts as complete.
     A Complete day whose entries change afterwards goes back to Unknown until you confirm it again. */
  function dayActual(k) { var list = app.meals.filter(function (m) { return m.date === k; }); return { kcal: mealTotals(list).kcal, count: list.length }; }
  function dayState(k) {
    var fd = research.foodDays && research.foodDays[k]; if (!fd) return { state: 'unknown' };
    if (fd.state === 'incomplete') return { state: 'incomplete' };
    var a = dayActual(k);
    if (fd.state === 'complete' && Math.abs(num(fd.kcal) - a.kcal) < 2 && num(fd.count) === a.count) return { state: 'complete' };
    return { state: 'unknown', changed: fd.state === 'complete' };
  }
  function setDayState(k, state) {
    var now = new Date().toISOString(), a = dayActual(k);
    if (state === 'unknown') { delete research.foodDays[k]; delete research.confirmedFood[k]; return; }
    research.foodDays[k] = { state: state, kcal: a.kcal, count: a.count, at: now };
    if (state === 'complete') research.confirmedFood[k] = { kcal: a.kcal, count: a.count, confirmedAt: now }; else delete research.confirmedFood[k];
  }
  function completeSnapshots() {
    var out = {}; Object.keys(research.foodDays || {}).forEach(function (k) { var fd = research.foodDays[k]; if (fd && fd.state === 'complete') out[k] = { kcal: fd.kcal, count: fd.count }; });
    return out;
  }
  function dayCounts(n) {
    var c = { complete: 0, incomplete: 0, unknown: 0, days: n };
    for (var i = 0; i < n; i++) { var s = dayState(daysAgoKey(i)).state; c[s]++; }
    return c;
  }
  function learning() {
    var b = app.build, prior = b && R.buildValid(b) ? R.buildTargets(b).prior : null;
    return R.maintenanceLearning(R.datedWeights(app.weights), R.confirmedDays(app.meals, completeSnapshots()), prior);
  }

  /* ---------- Approved targets ----------
     The numbers you see are the ones you approved. Liftly can propose a change (with the reason); nothing moves until you accept it.
     Saving a Build setup is your own action, so that re-derives the targets from the new setup. */
  function targetLogAdd(kind, action, from, to, why) {
    app.targetLog.push({ at: new Date().toISOString(), kind: kind, action: action, from: from ? targetSummary(from) : null, to: targetSummary(to), why: why || '' });
  }
  function targetSummary(a) { return { calories: a.calories, protein: a.protein, carbs: a.carbs, fat: a.fat, maintenance: a.maintenance }; }
  function approvedTargets() {
    var b = app.build; if (!(b && R.buildValid(b))) return null;
    var sig = String(b.savedAt || [b.sex, b.age, b.height, b.weight, b.steps, b.goal, b.pace, b.protein, b.bodyFat].join('|')), a = app.approvedTargets;
    if (!a || a.sig !== sig) {
      var first = !a, l = first ? learning() : { ready: false };
      var t = R.buildTargets(b, l.ready ? l.value : null);
      var rec = { sig: sig, calories: t.calories, protein: t.protein, carbs: t.carbs, fat: t.fat, maintenance: t.maintenance, weeklyKg: t.weeklyKg, prior: t.prior, learned: !!l.ready, source: first ? 'initial' : 'build-edit', at: new Date().toISOString() };
      targetLogAdd(first ? 'initial' : 'build', first ? 'frozen' : 'build-edit', a, rec, first ? 'Your targets at the time this version started tracking approvals. Nothing changed.' : 'You saved a new Build setup, so targets were recalculated from it.');
      app.approvedTargets = rec; a = rec; setTimeout(save, 0);
    }
    return a;
  }
  function targets() {
    var b = app.build;
    if (b && R.buildValid(b)) {
      var a = approvedTargets(), raw = R.buildTargets(b, a.learned ? a.maintenance : null);
      var t = Object.assign({}, raw, { calories: a.calories, protein: a.protein, carbs: a.carbs, fat: a.fat, maintenance: a.maintenance, weeklyKg: a.weeklyKg != null ? a.weeklyKg : raw.weeklyKg });
      t.source = a.learned ? 'learned' : 'build'; t.approved = true;
      // Vacation never changes the numbers by itself: it raises a proposal (see vacationProposals) that you approve or decline.
      if (vacationState().active) t.vacation = true;
      return t;
    }
    return { valid: false, calories: 2100, protein: 145, carbs: 220, fat: 70, source: 'default' };
  }
  function macrosForCalories(b, kcal, a) {
    var weight = num(b.weight), protein = a.protein, fat = Math.round(Math.max(weight * 0.6, kcal * 0.25 / 9));
    return { calories: kcal, protein: protein, fat: fat, carbs: Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4)) };
  }
  // Candidate changes, each with the reason. They become pending proposals; the person decides.
  function proposalCandidates() {
    var a = approvedTargets(), b = app.build, out = []; if (!a || vacationState().active) return out;
    var floor = b.sex === 'female' ? 1200 : 1500, l = learning();
    if (l.ready && Math.abs(l.value - a.maintenance) >= 100) {
      var t = R.buildTargets(b, l.value);
      if (Math.abs(t.calories - a.calories) >= 25) out.push({ kind: 'maintenance', to: { calories: t.calories, protein: t.protein, carbs: t.carbs, fat: t.fat, maintenance: t.maintenance, weeklyKg: t.weeklyKg, learned: true },
        why: 'Measured from ' + l.confirmedCount + ' Complete food days and ' + l.weighIns + ' weigh-in days, your maintenance looks like about ' + Math.round(l.value).toLocaleString() + ' kcal, not the ' + a.maintenance.toLocaleString() + ' kcal behind your current target. Using it moves your daily target from ' + a.calories.toLocaleString() + ' to ' + t.calories.toLocaleString() + ' kcal. This is an estimate: water and measurement noise can shift it.' });
    } else {
      var from = daysAgoKey(21), ws = R.datedWeights(app.weights).filter(function (w) { return w.date >= from; });
      var days = {}; ws.forEach(function (w) { days[w.date] = 1; });
      var cdays = Object.keys(completeSnapshots()).filter(function (k) { return k >= from && dayState(k).state === 'complete'; });
      var span = ws.length ? R.dayCount(ws[ws.length - 1].date, ws[0].date) : 0;
      if (Object.keys(days).length >= 8 && span >= 13 && cdays.length >= 10) {
        var observed = R.weightTrend(ws) * 7, planned = b.goal === 'lose' ? -a.weeklyKg : b.goal === 'gain' ? a.weeklyKg : 0;
        var gap = planned - observed;
        if (observed != null && isFinite(observed) && Math.abs(gap) > 0.25) {
          var delta = Math.max(-250, Math.min(250, Math.round(gap * 7700 / 7 / 25) * 25)), to = Math.max(floor, a.calories + delta);
          if (Math.abs(to - a.calories) >= 25) {
            var mac = macrosForCalories(b, to, a), intake = cdays.reduce(function (s, k) { return s + num(research.foodDays[k].kcal); }, 0) / cdays.length;
            out.push({ kind: 'rate', to: Object.assign(mac, { maintenance: a.maintenance, weeklyKg: a.weeklyKg, learned: a.learned }),
              why: 'Over the last three weeks your weight trend was ' + (observed > 0 ? '+' : '') + observed.toFixed(2) + ' kg/week against a plan of ' + (planned > 0 ? '+' : '') + planned.toFixed(2) + ' kg/week, with Complete days averaging ' + Math.round(intake).toLocaleString() + ' kcal. A ' + (delta > 0 ? '+' : '−') + Math.abs(delta) + ' kcal/day change should close the gap. Weight also moves with water and sodium, so treat this as a suggestion.' });
          }
        }
      }
    }
    return out;
  }
  // Vacation: going away proposes holding at maintenance; coming back proposes returning to what you had. Neither applies itself.
  function vacationProposals(a, now) {
    var changed = false, v = vacationState(), b = app.build, floor = b.sex === 'female' ? 1200 : 1500;
    Object.keys(research.proposals).forEach(function (id) {
      var p = research.proposals[id];
      if (p.kind === 'vacation' && p.status === 'pending' && !(v.active && p.vacId === v.id)) {
        p.status = 'expired'; p.decidedAt = now; changed = true;
        targetLogAdd('vacation', 'expired', a, a, 'Vacation ended before you decided on the maintenance proposal, so nothing changed.');
      }
    });
    if (v.active) {
      var id = 'vac-' + v.id;
      if (!research.proposals[id]) {
        var kcal = Math.max(floor, Math.round(a.maintenance / 25) * 25);
        if (Math.abs(kcal - a.calories) >= 25) {
          var mac = macrosForCalories(b, kcal, a);
          research.proposals[id] = { id: id, kind: 'vacation', status: 'pending', createdAt: now, vacId: v.id, vacFrom: v.from, from: targetSummary(a), preVacation: targetSummary(a),
            to: Object.assign(mac, { maintenance: a.maintenance, weeklyKg: a.weeklyKg, learned: a.learned }),
            why: 'You switched on vacation mode' + (v.until ? ' until ' + fmtDate(v.until) : '') + '. Eating at your estimated maintenance (' + kcal.toLocaleString() + ' kcal) instead of your current ' + a.calories.toLocaleString() + ' kcal target would aim to hold your weight while training is paused. Protein stays at ' + a.protein + ' g. Your targets stay as they are unless you accept.' };
          changed = true;
        }
      }
    } else if (a.vacationOf && research.proposals[a.vacationOf] && !research.proposals['ret-' + a.vacationOf]) {
      var vp = research.proposals[a.vacationOf], back = vp.preVacation;
      if (back && back.calories !== a.calories) {
        research.proposals['ret-' + a.vacationOf] = { id: 'ret-' + a.vacationOf, kind: 'vacation-end', status: 'pending', createdAt: now, from: targetSummary(a),
          to: { calories: back.calories, protein: back.protein, carbs: back.carbs, fat: back.fat, maintenance: back.maintenance != null ? back.maintenance : a.maintenance },
          why: 'Vacation mode has ended. Before it you had approved ' + back.calories.toLocaleString() + ' kcal; you are on ' + a.calories.toLocaleString() + ' kcal now. Accept to go back, edit to choose different numbers, or decline to stay where you are.' };
        changed = true;
      }
    }
    return changed;
  }
  function refreshProposals() {
    var a = approvedTargets(); if (!a) return false; var now = new Date().toISOString(), changed = vacationProposals(a, now);
    Object.keys(research.proposals).forEach(function (id) { var p = research.proposals[id]; if (p.status === 'pending' && p.from && p.from.calories !== a.calories) { p.status = 'stale'; p.decidedAt = now; changed = true; } });
    proposalCandidates().forEach(function (c) {
      var id = c.kind + '-' + c.to.calories;
      if (research.proposals[id]) return;
      research.proposals[id] = { id: id, kind: c.kind, status: 'pending', createdAt: now, from: targetSummary(a), to: c.to, why: c.why }; changed = true;
    });
    return changed;
  }
  function applyTargets(id, to, action) {
    var a = approvedTargets(), p = research.proposals[id], b = app.build, now = new Date().toISOString();
    var next = Object.assign({}, a, { calories: to.calories, protein: to.protein, carbs: to.carbs, fat: to.fat, maintenance: to.maintenance != null ? to.maintenance : a.maintenance, weeklyKg: to.weeklyKg != null ? to.weeklyKg : a.weeklyKg, learned: to.learned != null ? to.learned : a.learned, source: 'proposal', at: now });
    if (p && p.kind === 'vacation') next.vacationOf = p.id; else if (p && p.kind === 'vacation-end') delete next.vacationOf;
    targetLogAdd(p ? p.kind : 'manual', action, a, next, p ? p.why : '');
    app.approvedTargets = next; if (p) { p.status = action === 'accepted' ? 'accepted' : 'edited'; p.decidedAt = now; if (action === 'edited') p.final = targetSummary(next); }
  }

  // Every change to readiness is kept, so later features can compare it with training and recovery.
  function setReadiness(v) {
    app.readiness = v;
    var last = app.readinessLog[app.readinessLog.length - 1];
    if (!(last && last.date === today() && last.value === v)) app.readinessLog.push({ date: today(), value: v, at: new Date().toISOString() });
    save(); render();
  }

  function readinessDay() { var last = app.readinessLog[app.readinessLog.length - 1]; return last ? last.date : ''; }

  /* ================= Workouts ================= */
  function findWorkout(id) { return (logger.workouts || []).find(function (w) { return w.id === id; }); }
  function activeWorkout() { return findWorkout(logger.activeId) || logger.workouts[0] || null; }
  function todaysWorkout() {
    var wd = weekdayName();
    if (vacationState().active) return null;
    return logger.workouts.find(function (w) { return w.day === wd; }) || null;
  }
  function blankSet(e, lastWeight) { return { weight: lastWeight != null ? lastWeight : (e.weight || ''), reps: String(R.repRange(e.reps)[1]), rpe: '', type: 'Normal', done: false }; }
  function lastWeightFor(name) {
    var n = String(name).toLowerCase();
    for (var i = 0; i < logger.history.length; i++) {
      var ex = (logger.history[i].exercises || []).find(function (x) { return String(x.name).toLowerCase() === n; });
      if (ex) { var done = (ex.sets || []).filter(function (s) { return s.done && !/warm/i.test(s.type || '') && num(s.weight) > 0; }); if (done.length) return String(done[done.length - 1].weight); }
    }
    return null;
  }
  function session(w) {
    if (!w) return null;
    var s = logger.sessions[w.id];
    if (!s) s = logger.sessions[w.id] = { startedAt: null, sets: {}, notes: {}, restUntil: null, pausedRest: 0 };
    if (!s.sets) s.sets = {};
    if (!s.notes) s.notes = {};
    w.exercises.forEach(function (e) {
      if (!Array.isArray(s.sets[e.id]) || !s.sets[e.id].length) {
        var lw = lastWeightFor(e.name);
        s.sets[e.id] = Array.from({ length: Math.max(1, e.sets || 3) }, function (_, i) {
          var b = blankSet(e, lw), t = setTarget(e, i, b.weight, b.type);
          if (t) b.reps = String(t.reps);
          return b;
        });
      }
      S.nameSets(s.sets[e.id]); // so sync can tell sets apart
    });
    return s;
  }
  /* ---------- Only today ----------
     Someone stands at your machine: an exercise can be swapped for this workout alone. The stand-in is an exercise of the
     workout like any other, so logging, records and sync treat it like any other. It only remembers what it stands for:
       just = { at: when, back: the exercise of your plan to put back, of: the id of one that stays because you already did
                sets of it, rest and note: its open sets and note, for Undo }
     An exercise you had already started stays, with the sets you did. One with neither back nor of leaves your plan at the end.
     Your plan is whole again when the workout is finished or discarded, or the next day if you never started. */
  function endSwaps(w) {
    if (!w || !w.exercises.some(function (e) { return e.just; })) return false;
    var there = {}, s = logger.sessions[w.id]; w.exercises.forEach(function (e) { if (!e.just) there[e.id] = 1; });
    w.exercises = w.exercises.reduce(function (out, e) {
      if (!e.just) { out.push(e); return out; }
      if (s && s.sets) { delete s.sets[e.id]; if (s.notes) delete s.notes[e.id]; }
      var b = e.just.back; if (b && !there[b.id]) { there[b.id] = 1; out.push(b); } // there already: another device put it back
      return out;
    }, []);
    return true;
  }
  function oldSwaps() {
    return logger.workouts.filter(function (w) {
      var s = logger.sessions[w.id], on = s && (s.startedAt || Object.keys(s.sets || {}).some(function (k) { return s.sets[k].some(function (x) { return x.done; }); }));
      return !on && w.exercises.some(function (e) { return e.just && R.localDay(new Date(e.just.at)) !== today(); }) && endSwaps(w);
    }).length > 0;
  }
  function standsFor(w, e) { return e.just ? e.just.back || w.exercises.find(function (q) { return q.id === e.just.of; }) || null : null; }
  // keep: the new one goes into your plan. Done sets always stay where they are; the new one takes over the open ones.
  function swapExercise(w, id, name, keep) {
    var s = session(w), i = w.exercises.findIndex(function (e) { return e.id === id; }); if (i < 0) return null;
    var old = w.exercises[i], j = old.just || {}, rows = s.sets[id] || [], open = rows.filter(function (x) { return !x.done; }), begun = open.length < rows.length, at = new Date().toISOString();
    var from = standsFor(w, old), plan = from ? standsFor(w, from) || from : old, home = j.of && w.exercises.find(function (q) { return q.id === j.of; });
    if (!begun && from && from.name === name) return undoSwap(w, id);
    var left = begun ? open.filter(function (x) { return !/warm/i.test(x.type || ''); }).length || plan.sets : old.sets;
    var item = { id: uid('e'), name: name, sets: keep ? plan.sets : left, reps: old.reps, weight: '' };
    if (keep && home) home.just = { at: at };
    if (begun) {
      s.sets[id] = rows.filter(function (x) { return x.done; });
      if (keep) old.just = { at: at }; else item.just = { at: at, of: id, rest: open };
      w.exercises.splice(i + 1, 0, item);
    } else {
      if (!keep) item.just = old.just ? Object.assign({}, old.just, { at: at }) : { at: at, back: old, rest: open, note: s.notes[id] || '' };
      delete s.sets[id]; delete s.notes[id]; w.exercises[i] = item;
    }
    session(w); if (left < s.sets[item.id].length) s.sets[item.id].length = left; // its sets, with your last weight and today's targets
    return item;
  }
  function undoSwap(w, id) {
    var s = session(w), i = w.exercises.findIndex(function (e) { return e.id === id; }), e = w.exercises[i], j = e && e.just, home = j && !j.back && w.exercises.find(function (q) { return q.id === j.of; }); if (!j) return null;
    delete s.sets[id]; delete s.notes[id];
    if (home) { s.sets[home.id] = (s.sets[home.id] || []).concat(j.rest || []); w.exercises.splice(i, 1); return home; }
    if (!j.back) { w.exercises.splice(i, 1); return null; }
    w.exercises[i] = j.back; if (j.rest && j.rest.length) s.sets[j.back.id] = j.rest; if (j.note) s.notes[j.back.id] = j.note;
    return j.back;
  }
  // Taken out of the workout: a stand-in gives its place back; what you swapped for today only stays in your plan.
  function dropExercise(w, id) {
    var s = session(w), i = w.exercises.findIndex(function (e) { return e.id === id; }), e = w.exercises[i], f = e && standsFor(w, e); if (!e) return null;
    if (f) undoSwap(w, id);
    else { w.exercises.splice(i, 1); var mate = !e.just && w.exercises.find(function (q) { return q.just && q.just.of === id; }); if (mate) mate.just = { at: mate.just.at, back: e }; }
    delete s.sets[id]; delete s.notes[id];
    return f;
  }
  function swapNote(w, s, e) {
    var f = standsFor(w, e); if (!f) return '';
    return '<p class="sw-note"><span>Only today, instead of <b>' + esc(f.name) + '</b></span>' + ((s.sets[e.id] || []).some(function (x) { return x.done; }) ? '' : '<button type="button" class="hl-link" data-action="swap-undo" data-eid="' + esc(e.id) + '" aria-label="Undo: back to ' + esc(f.name) + '">Undo</button>') + '</p>';
  }
  // Marks a set you changed yourself, so sync can tell which change came later.
  function touchSet(x) { x.editedAt = new Date().toISOString(); }
  // Sync can add or remove sets after a row was drawn: point the control at its own set again, or report that it is gone.
  function aimSet(el) {
    var d = el.dataset; if (!d.sid) return true;
    var s = logger.sessions[logger.activeId], rows = s && s.sets && s.sets[d.eid || d.stepFor] || [], i = rows.findIndex(function (x) { return x.id === d.sid; });
    if (i >= 0) { if (Number(d.si) !== i) d.si = String(i); return true; }
    toast('That set was changed on another device.'); setTimeout(renderTraining, 0); return false;
  }
  function sessionStats(w, s) {
    var sets = 0, volume = 0;
    w.exercises.forEach(function (e) { (s.sets[e.id] || []).forEach(function (x) { if (x.done) { sets++; if (!/warm/i.test(x.type || '')) volume += num(x.weight) * num(x.reps); } }); });
    return { sets: sets, volume: Math.round(volume) };
  }
  // The same count for a finished workout, used when sync combines two halves of one.
  function historyStats(exs) { var m = {}; exs.forEach(function (e) { m[e.id] = e.sets; }); return sessionStats({ exercises: exs }, { sets: m }); }
  function previousSet(name, index) {
    var n = String(name).toLowerCase();
    for (var i = 0; i < logger.history.length; i++) {
      var ex = (logger.history[i].exercises || []).find(function (x) { return String(x.name).toLowerCase() === n; });
      var done = ex && ex.sets ? ex.sets.filter(function (s) { return s.done; }) : [];
      if (done.length) return done[index] || done[done.length - 1]; // a session where it was skipped says nothing: look further back
    }
    return null;
  }
  // The note you wrote the last time you finished this exercise.
  function lastNote(name) {
    var n = String(name).toLowerCase();
    for (var i = 0; i < logger.history.length; i++) {
      var ex = (logger.history[i].exercises || []).find(function (x) { return String(x.name).toLowerCase() === n && x.note; });
      if (ex) return { text: ex.note, date: R.dateKey(logger.history[i].date) };
    }
    return null;
  }
  /* Rep targets from your history (see LiftlyResearch.repPlan / targetReps) */
  var PLAN_CACHE = { key: '', map: {} };
  function repPlanFor(e) {
    var key = logger.history.length + '|' + (logger.history[0] ? logger.history[0].date : '') + '|' + app.readiness + '|' + research.blockStart + '|' + today();
    if (PLAN_CACHE.key !== key) PLAN_CACHE = { key: key, map: {} };
    var k = String(e.name).toLowerCase() + '|' + e.reps;
    return PLAN_CACHE.map[k] || (PLAN_CACHE.map[k] = R.repPlan(e, logger.history, app.readiness, R.blockInfo(app.goal, research.blockStart)));
  }
  function setTarget(e, i, weight, type) { return R.targetReps(repPlanFor(e), i, weight, type); }
  function targetCell(t) {
    if (!t) return '<span class="hl-target none" title="Warm-up: no target">—</span>';
    var why = t.basis === 'last' ? 'Last time ' + (t.prev.weight || 'BW') + ' × ' + t.prev.reps + (t.reps > t.prev.reps ? ' · beat it by ' + (t.reps - t.prev.reps) : t.reps < t.prev.reps ? ' · lighter on purpose' : ' · match it') : t.basis === 'model' ? 'From your estimated strength at this weight' : 'Plan rep range (no history yet)';
    var up = t.basis === 'last' && t.reps > t.prev.reps, heavy = t.basis === 'model' && t.reps < t.range[0];
    if (heavy) why += ' · below your ' + t.range[0] + '–' + t.range[1] + ' range, so this weight looks heavy for today';
    // a typed weight the model thinks is heavy reads "1 rep · heavy", never a bare "1"
    var num_ = heavy ? '<b>' + t.reps + ' rep' + (t.reps === 1 ? '' : 's') + '</b><i class="hl-aim-heavy-tag">heavy</i>' : t.reps;
    return '<span class="hl-target' + (up ? ' up' : '') + (heavy ? ' heavy hl-aim-heavy' : '') + '" title="' + esc(why) + '">' + num_ + (up ? '<i aria-hidden="true">' + ico('up') + '</i>' : '') + '<span class="sr-only"> reps target. ' + esc(why) + '</span></span>';
  }
  function exerciseTargetLine(e, rows) {
    var plan = repPlanFor(e), work = rows.map(function (x, i) { return { x: x, i: i }; }).filter(function (o) { return !/warm/i.test(o.x.type || ''); });
    if (!work.length) return '';
    var ts = work.map(function (o) { var t = setTarget(e, o.i, o.x.weight, o.x.type), heavy = t && t.basis === 'model' && t.reps < t.range[0]; return (num(o.x.weight) ? num(o.x.weight) + ' kg × ' : '× ') + (t ? t.reps + (heavy ? ' rep' + (t.reps === 1 ? '' : 's') + ' (heavy)' : '') : '—'); });
    var last = plan.prev.length ? plan.prev.map(function (p) { return (p.weight ? p.weight + '×' : '') + p.reps; }).join(', ') : '';
    var tip = plan.addWeight ? '<span class="hl-tip">You hit ' + plan.range[1] + '+ reps on every set last time: try <b>' + plan.addWeight.to + ' kg</b> today.</span>' : plan.deload ? '<span class="hl-tip">Deload week: fewer reps, keep it easy.</span>' : '';
    return '<div class="hl-target-line"><span class="dash-kicker">Today’s target</span><b>' + esc(ts.join(' · ')) + '</b>' + (last ? '<small>Last: ' + esc(last) + '</small>' : '<small>' + esc(firstTimeText(e, plan)) + '</small>') + tip + '</div>';
  }
  /* ---------- Focus view (Phase 4): one set at a time, phone first ----------
     A second way to look at and act on the SAME session and set records as the Table. Every change goes through the
     Table's own actions and handlers (inputs, tick, reps left, skip, suggestions, rest, add set, finish); Focus stores
     nothing in the workout. Only the view choice and the current-set pointer are kept, on this device only. */
  var VIEW_KEY = 'liftly-view-v1';
  function viewPrefs() { try { var v = JSON.parse(localStorage.getItem(VIEW_KEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (_) { return {}; } }
  function saveViewPrefs(v) { try { localStorage.setItem(VIEW_KEY, JSON.stringify(v)); } catch (_) {} }
  function trainMode() { var m = viewPrefs().pick; return m === 'focus' || m === 'table' ? m : 'live'; } // kept as `pick`: what was chosen before there was a Live view (`mode`) no longer counts
  function focusMode() { return trainMode() === 'focus'; }
  function viewSwitch(mode) {
    return '<div class="fx-switch" role="radiogroup" aria-label="How to log this workout">' + [['live', 'Live'], ['focus', 'Focus'], ['table', 'Table']].map(function (m) {
      var on = m[0] === mode; return '<button type="button" role="radio" aria-checked="' + on + '" class="' + (on ? 'on' : '') + '" data-action="view-mode" data-mode="' + m[0] + '">' + m[1] + '</button>';
    }).join('') + '</div>';
  }
  function focusList(w, s) { var out = []; w.exercises.forEach(function (e, ei) { (s.sets[e.id] || []).forEach(function (x, si) { out.push({ e: e, ei: ei, si: si, x: x }); }); }); return out; }
  function focusAt(w, s) {
    var list = focusList(w, s); if (!list.length) return null;
    var p = (viewPrefs().ptr || {})[w.id], k = p ? list.findIndex(function (o) { return o.e.id === p.eid && (p.sid ? o.x.id === p.sid : o.si === p.si); }) : -1;
    if (k < 0) { k = list.findIndex(function (o) { return !o.x.done; }); if (k < 0) k = list.length - 1; }
    return { list: list, k: k, cur: list[k] };
  }
  function focusKey(o) { return o.e.id + '|' + o.x.id; }
  function setFocus(w, o) {
    var v = viewPrefs(); v.ptr = v.ptr || {}; v.ptr[w.id] = { eid: o.e.id, si: o.si, sid: o.x && o.x.id }; saveViewPrefs(v);
    ui.focusStarted = null; ui.focusMore = false; ui.focusFx = 'move';
  }
  function clearFocus(w) { var v = viewPrefs(); if (v.ptr && w) { delete v.ptr[w.id]; saveViewPrefs(v); } ui.focusStarted = null; }
  function focusStateOf(o) {
    var x = o.x;
    if (!x.done) return ui.focusStarted === focusKey(o) ? 'inset' : 'ready';
    if (workingForNext(x) && rirOf(x) == null && !x.rirSkipped) return 'rir';
    return 'result';
  }
  function unwrapRow(html) { return String(html || '').replace(/^<tr[^>]*><td[^>]*>/, '').replace(/<\/td><\/tr>$/, ''); }
  /* The parts both Training views share: icons, the session strip, the rest panel and the drawn barbell. */
  var ICO = { chev: 'M9 5l7 7-7 7', check: 'M5 13l5 5L20 6', up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M6 13l6 6 6-6', swap: 'M4 8h15l-4-4M20 16H5l4 4', x: 'M6 6l12 12M18 6L6 18', play: 'M8 5l11 7-11 7z', edit: 'M4 20l1-4L16 5l3 3L8 19z', prev: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', more: 'M6 9l6 6 6-6', big: 'M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5' };
  function ico(n) { return '<svg class="ic" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square" aria-hidden="true"><path d="' + ICO[n] + '"/></svg>'; }
  function sessionBar(w, s, mode) {
    var st = sessionStats(w, s), all = w.exercises.reduce(function (n, e) { return n + (s.sets[e.id] || []).length; }, 0);
    return '<div class="hl-sess ' + mode + '"><div class="ses-n"><strong class="hl-elapsed">' + fmtTime(s.startedAt ? (Date.now() - s.startedAt) / 1000 : 0) + '</strong><small>elapsed</small></div>' +
      '<div class="ses-n ses-sets"><strong><span data-stat="sets">' + st.sets + '</span>/' + all + '</strong><small>sets</small></div>' +
      '<div class="ses-n" title="Working sets only"><strong data-stat="volume">' + st.volume.toLocaleString() + '</strong><small>kg lifted</small></div>' + viewSwitch(mode) +
      (mode === 'focus' && (st.sets || s.startedAt) ? '<button type="button" class="hl-btn ses-drop" data-action="discard-session">Discard</button>' : '') +
      '<button type="button" class="hl-btn ses-end" data-action="finish" aria-label="Finish workout">Finish</button></div>';
  }
  /* The rest as it stands. In dots (liftly-dots.js) it is a clock you can read from the bench: on a laptop in the side column, on
     a phone full screen when you tap the time. Without the picture the red panel and its numbers stay as they are. */
  function restNow(s) { var left = restLeft(s), held = !left && s.pausedRest > 0 ? Math.ceil(s.pausedRest / 1000) : 0, on = left || held; return { left: left, held: held, on: on, full: Math.max(logger.restSeconds, on) }; }
  function afterRest(w, s) { // the set that comes next: after the one you did last
    var l = focusList(w, s), at = -1, when = ''; l.forEach(function (o, i) { if (o.x.done && (o.x.doneAt || '') >= when) { at = i; when = o.x.doneAt || ''; } });
    var open = function (o) { return !o.x.done; }, o = l.slice(at + 1).find(open) || l.find(open); if (!o) return null;
    var kg = num(o.x.weight), reps = num(o.x.reps) || num((setTarget(o.e, o.si, o.x.weight, o.x.type) || {}).reps), k = String(Math.round(kg * 100) / 100);
    return { big: reps ? (kg > 0 ? k : '') + '×' + reps : 'GO', set: 'Set ' + (o.si + 1) + ' of ' + (s.sets[o.e.id] || []).length, name: o.e.name, load: (kg > 0 ? k + ' kg' + (reps ? ' × ' + reps : '') : reps ? reps + (reps === 1 ? ' rep' : ' reps') : '') };
  }
  function restScene(w, s) { var n = restNow(s), next = n.on ? null : afterRest(w, s); return { kind: 'rest', text: n.on ? fmtRest(n.on) : next ? next.big : 'GO', share: n.on ? n.on / n.full : 1, hot: !n.on || (n.left > 0 && n.left <= 10), quiet: true }; }
  function restPanel(s, below, w) {
    var now = restNow(s), left = now.left, held = now.held, on = now.on, full = now.full, next = on && w ? afterRest(w, s) : null;
    return '<section class="hl-rest' + (left ? ' on' : held ? ' on held' : '') + '" aria-label="Rest timer"' + (on ? ' data-dots="rest"' : '') + '><i class="fl" data-full="' + full + '" style="transform:scaleY(' + (on / full).toFixed(4) + ')"></i>' +
      '<div class="hl-rest-k"><span class="hl-rest-label">' + (left ? 'Rest' : held ? 'Paused' : 'Rest between sets') + '</span>' + (on ? '<span>of ' + fmtRest(full) + '</span>' : '') + '</div>' +
      '<div class="hl-rest-t dt-turn"><strong class="hl-rest-countdown" role="timer" aria-live="off">' + fmtRest(on || logger.restSeconds) + '</strong>' + (on ? '<button type="button" class="hl-rest-open" data-action="rest-big" aria-label="Show the rest clock large">' + ico('big') + '</button>' : '') + '</div>' +
      '<div class="hl-rest-controls"><button type="button" class="hl-btn" data-action="rest-add" aria-label="Add 15 seconds of rest">+15 s</button><button type="button" class="hl-btn" data-action="rest-toggle">' + (left ? 'Pause' : held ? 'Resume' : 'Start') + '</button><button type="button" class="hl-btn" data-action="rest-skip"' + (on ? '' : ' disabled') + '>Skip</button></div>' + (next ? '<p class="hl-rest-next"><b>Next: ' + esc(next.set.toLowerCase()) + '</b> ' + esc(next.name) + (next.load ? ', ' + esc(next.load) : '') + '</p>' : '') + (below || '') + '</section>';
  }
  // The clock in dots moves on, wherever it stands
  function restOn(w, s) {
    var pane = bigRest ? bigRest.el : $('#view-training .hl-rest.lit'); if (!pane || !window.LiftlyDots || !pane.matches('.lit')) return;
    window.LiftlyDots.show(pane, restScene(w, s)).catch(function () {});
  }
  /* The clock full screen, for a phone on the floor: it keeps the screen on while you rest and shows your next set when the rest is over. */
  var bigRest = null, awake = null;
  function stayAwake(on) {
    if (!on) { if (awake) { var l = awake; awake = null; l.release().catch(function () {}); } return; }
    if (awake || !navigator.wakeLock || document.visibilityState !== 'visible') return;
    navigator.wakeLock.request('screen').then(function (l) { if (!(bigRest || document.body.classList.contains('sg-on')) || awake) { l.release().catch(function () {}); return; } awake = l; l.addEventListener('release', function () { if (awake === l) awake = null; }); }).catch(function () {}); // not allowed (low battery): the phone dims as always
  }
  document.addEventListener('visibilitychange', function () { if (bigRest ? !bigRest.over : $('.sg-on .sg[data-mode="rest"]') && restLeft(logger.sessions[logger.activeId])) stayAwake(true); });
  function openBigRest() {
    var w = activeWorkout(), s = w && logger.sessions[w.id]; if (!s || bigRest || !restNow(s).on) return; remember();
    var el = document.createElement('div'); el.className = 'rt'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Rest timer');
    el.innerHTML = '<div class="rt-top"><b class="rt-word"></b><span class="rt-of"></span><button type="button" class="lx-x rt-x" data-action="rest-close" aria-label="Close the large clock">' + ico('x') + '</button></div><div class="dt-turn"><strong class="rt-time" role="timer" aria-live="off"></strong></div>' +
      '<p class="rt-next"></p><div class="rt-ctl"><button type="button" class="lx-b" data-action="rest-add" aria-label="Add 15 seconds of rest">+15 s</button><button type="button" class="lx-b" data-action="rest-toggle"></button><button type="button" class="lx-b" data-action="rest-skip">Skip</button></div><button type="button" class="lx-b rt-go" data-action="rest-close">Back to your set</button>';
    document.body.appendChild(el); document.documentElement.classList.add('fz-on'); bigRest = { el: el, over: false };
    drawBigRest(w, s); $('[data-action="rest-toggle"]', el).focus({ preventScroll: true }); stayAwake(true); drawDots(el, function () { return restScene(w, logger.sessions[w.id] || s); });
  }
  function drawBigRest(w, s) {
    if (!bigRest) return; var el = bigRest.el, n = restNow(s), next = afterRest(w, s), put = function (q, t) { q = $(q, el); if (q.textContent !== t) q.textContent = t; };
    put('.rt-word', n.left ? 'Rest' : n.held ? 'Paused' : 'Go'); put('.rt-of', n.on ? 'of ' + fmtRest(n.full) : ''); put('.rt-time', n.on ? fmtRest(n.on) : next ? next.big : 'GO'); put('[data-action="rest-toggle"]', n.left ? 'Pause' : 'Resume');
    var html = next ? '<b>' + (n.on ? 'Next: ' + next.set.toLowerCase() : next.set) + '</b><span>' + esc(next.name) + (next.load ? '<br> ' + esc(next.load) : '') + '</span>' : '<b>' + (n.on ? 'Last set done' : 'All sets done') + '</b><span>Finish your workout when you are ready</span>', p = $('.rt-next', el); if (p.innerHTML !== html) p.innerHTML = html;
    el.classList.toggle('hot', !n.on || (n.left > 0 && n.left <= 10));
    if (!n.on && !bigRest.over) { var was = el.contains(document.activeElement); bigRest.over = true; el.classList.add('over'); if (was) $('.rt-go', el).focus({ preventScroll: true }); p.setAttribute('aria-live', 'polite'); setTimeout(function () { if (bigRest && bigRest.el === el && bigRest.over) stayAwake(false); }, 60000); }
    else if (n.on && bigRest.over) { bigRest.over = false; el.classList.remove('over'); stayAwake(true); }
  }
  function closeBigRest() {
    if (!bigRest) return; var el = bigRest.el, had = el.contains(document.activeElement); bigRest = null; stayAwake(false); el.remove(); document.documentElement.classList.remove('fz-on'); giveBack();
    if (had && document.activeElement === document.body) { var b = $$('#view-training .hl-rest-open, #view-training .fx-btn, #view-training [data-action="rest-toggle"]').find(function (x) { return x.offsetParent !== null; }); if (b) b.focus({ preventScroll: true }); }
  }
  // The bar as you load it for this set. Plates come from the same sum as the written load line.
  var PLATE_DRAW = { 25: ['#D80F1D', 22, 150], 20: ['#3A3A40', 20, 150], 15: ['#55555C', 18, 150], 10: ['#77777F', 16, 132], 5: ['#9A9AA2', 13, 92], 2.5: ['#C9C7C4', 10, 66], 1.25: ['#F4F1ED', 8, 50] };
  function barbellHtml(e, kg) {
    var L = loadSetting(e);
    if (L.type !== 'barbell' || !(L.bar > 0)) return '';
    var p = R.platesPerSide(num(kg), L.bar), list = p && p.kind === 'plates' ? p.plates : [], at = 362;
    var wide = list.reduce(function (n, k) { return n + PLATE_DRAW[k][1] + 3; }, 0), k = Math.min(1, 132 / (wide || 1)), side = '';
    list.forEach(function (q) { var d = PLATE_DRAW[q], w = d[1] * k; side += '<rect x="' + at.toFixed(1) + '" y="' + -d[2] / 2 + '" width="' + w.toFixed(1) + '" height="' + d[2] + '" rx="3" fill="' + d[0] + '"/>'; at += w + 3 * k; });
    side = '<rect x="345" y="-20" width="14" height="40" rx="2" fill="#8C8C95"/><rect x="359" y="-11" width="139" height="22" rx="2" fill="#6E6E77"/>' + side;
    var cap = !p ? 'Plates appear here when you set a weight' : p.kind === 'plates' ? list.join(' + ') + ' each side' : p.kind === 'empty' ? 'Empty ' + kgShort(p.bar) + ' bar' : p.kind === 'below' ? 'Lighter than the ' + kgShort(p.bar) + ' bar' : kgShort(p.perSide) + ' each side, no exact plate match';
    return '<svg viewBox="-500 -78 1000 156" aria-hidden="true"><rect x="-346" y="-6" width="692" height="12" fill="#8C8C95"/><g>' + side + '</g><g transform="scale(-1 1)">' + side + '</g></svg><p>' + esc(cap) + '</p>';
  }
  function focusAim(e, x, i, plan) {   // "Aim 8 reps, 2 left"
    var ok = acceptedHere(x), t = ok ? { reps: x.suggestion.reps } : setTarget(e, i, x.weight, x.type); if (!t) return '';
    var heavy = !ok && t.basis === 'model' && t.reps < t.range[0], word = t.reps + (Number(t.reps) === 1 ? ' rep' : ' reps');
    return 'Aim <b>' + word + (heavy ? ', heavy for today' : x.type === 'Failure' ? ', to failure' : workingForNext(x) ? ', ' + plan.rir + ' left' : '') + '</b>';
  }
  function focusSets(e, rows, vs, si) {
    return '<div class="fx-sets"><ul>' + rows.map(function (y, i) {
      var v = vs.by[i], q = rirOf(y), warm = /warm/i.test(y.type || ''), prev = previousSet(e.name, i), type = warm ? 'Warm-up' : y.type === 'Drop' ? 'Drop set' : y.type === 'Failure' ? 'To failure' : '';
      var mid = y.done ? [v && v.kind !== 'baseline' ? VERDICT_LABEL[v.kind].replace(/,.*/, '') : '', q != null ? (Number(y.rir) >= 5 ? '5+' : q) + ' left' : ''].filter(Boolean).join(', ') || type || 'Not rated' : type || (prev ? 'Last ' + (prev.weight || 'BW') + ' × ' + (prev.reps || '–') : '');
      return '<li><button type="button" class="fx-set' + (y.done ? ' done' : '') + (v ? ' v-' + v.kind : '') + (i === si ? ' cur' : '') + '" data-action="focus-go" data-eid="' + esc(e.id) + '" data-si="' + i + '" data-sid="' + esc(y.id) + '"' + (i === si ? ' aria-current="step"' : '') + '><span class="sr-only">Set </span><span>' + (i + 1) + '</span><span>' + esc(mid) + '</span><b>' + esc((num(y.weight) || 'BW') + ' × ' + (y.reps || '–')) + '</b><span class="tk">' + (y.done ? ico('check') : '') + '</span><span class="sr-only">' + (y.done ? ', done' : ', not done') + '</span></button></li>';
    }).join('') + '</ul></div>';
  }
  function focusOrder(w, s, cur) {   // every exercise in order; pressing one goes to its next open set
    return '<nav class="fx-ord" aria-label="Exercises in this workout"><ul>' + w.exercises.map(function (q) {
      var r = s.sets[q.id] || []; if (!r.length) return '';
      var d = r.filter(function (y) { return y.done; }).length, i = Math.max(0, r.findIndex(function (y) { return !y.done; })), y = r[i];
      return '<li><button type="button" class="' + (q.id === cur ? 'cur' : d === r.length ? 'done' : '') + '" data-action="focus-go" data-eid="' + esc(q.id) + '" data-si="' + i + '" data-sid="' + esc(y.id) + '"' + (q.id === cur ? ' aria-current="true"' : '') + '><span>' + esc(q.name) + '</span><b>' + esc(num(y.weight) || 'BW') + '</b><small>' + (d ? d + ' of ' + r.length + ' done' : r.length + ' × ' + esc(q.reps)) + '</small></button></li>';
    }).join('') + '</ul></nav>';
  }
  function renderFocus(host, w, s) {
    var at = focusAt(w, s);
    document.body.classList.add('fx-on');
    if (!at) { host.innerHTML = '<div class="fx" data-focus>' + sessionBar(w, s, 'focus') + '<div class="hl-empty">This workout has no sets yet. Switch to Table to add exercises.</div></div>'; return; }
    var o = at.cur, e = o.e, si = o.si, x = o.x, rows = s.sets[e.id] || [], state = focusStateOf(o);
    var recs = prRecords(), live = R.liveRecords(recs, e.name, rows), vs = exerciseVerdicts(e, rows, recs);
    var a = 'data-eid="' + esc(e.id) + '" data-si="' + si + '" data-sid="' + esc(x.id) + '"', nEx = w.exercises.length, last = at.k === at.list.length - 1, lastEx = o.ei === nEx - 1;
    var plan = repPlanFor(e), prev = previousSet(e.name, si), open = !!(ui.focusGuide || ui.loadOpen === e.id), unset = !loadSetting(e).type;
    var type = /warm/i.test(x.type || '') ? 'Warm-up' : x.type === 'Drop' ? 'Drop set' : x.type === 'Failure' ? 'To failure' : '';
    var head = '<div class="fx-head"><h3 class="fx-name" style="--n:' + e.name.length + '">' + esc(e.name) + '</h3><label class="fx-jump"><select class="fx-jump-sel" data-action-change="focus-jump" aria-label="Jump to another exercise or workout">' +
      w.exercises.map(function (q, qi) { var r = s.sets[q.id] || []; return '<option value="e:' + esc(q.id) + '"' + (q.id === e.id ? ' selected' : '') + '>' + (qi + 1) + '. ' + esc(q.name) + ' (' + r.filter(function (y) { return y.done; }).length + '/' + r.length + ')</option>'; }).join('') +
      (logger.workouts.length > 1 ? '<optgroup label="Other workouts">' + logger.workouts.filter(function (q) { return q.id !== w.id; }).map(function (q) { return '<option value="w:' + esc(q.id) + '">' + esc((q.day ? q.day.slice(0, 3) + ' · ' : '') + q.name) + '</option>'; }).join('') + '</optgroup>' : '') +
      '</select><span aria-hidden="true">' + (o.ei + 1) + '/' + nEx + ico('more') + '</span></label></div>' + swapNote(w, s, e) +
      '<div class="fx-pos"><b>Set ' + (si + 1) + ' of ' + rows.length + '</b>' + (type ? '<span>' + type + '</span>' : '') + '<span data-target="' + esc(e.id) + '-' + si + '" data-aim>' + focusAim(e, x, si, plan) + '</span>' + (prev ? '<span>Last time <b>' + esc((num(prev.weight) || 'BW') + ' × ' + prev.reps + (prev.rpe ? ' @' + prev.rpe : '')) + '</b></span>' : '') + '</div>';
    var swap = '<button type="button" class="fx-mini" data-action="replace-ex" data-eid="' + esc(e.id) + '" aria-label="Swap ' + esc(e.name) + ' for something else">' + ico('swap') + '<span>Swap</span></button>';
    var guide = function (extra) {
      return '<div class="fx-guide' + (open ? ' open' : '') + (unset ? ' ask' : '') + '"><div class="fx-opts">' + (extra || '') + '<button type="button" class="fx-mini" data-action="focus-guide" aria-expanded="' + open + '">Effort and load' + ico('more') + '</button>' + (state === 'rir' ? '' : swap) + '</div><div class="fx-more-in">' +
        effortLine(e) + '<div class="hl-load' + (unset ? ' ask' : '') + '" data-load-line="' + esc(e.id) + '">' + loadLineInner(e, rows) + '</div>' + (ui.loadOpen === e.id ? loadChooser(e) : '') + '</div></div>';
    };
    var card, main, alt;
    if (state === 'ready' || state === 'inset') {
      var step = stepFor(e), short = unset || loadSetting(e).type === 'barbell' ? 'kg' : { 'dumbbell': 'kg each', 'kettlebell': 'kg each', 'dumbbell-pair': 'kg, both', 'bodyweight': 'kg added', 'plate': 'kg of plates', 'smith-plates': 'kg of plates' }[loadSetting(e).type] || 'kg';
      var field = function (f, unit, mode, say, dec, inc) {
        return '<div class="fx-field"><input id="fx-' + f + '" class="hl-input fx-in" type="text" inputmode="' + mode + '" autocomplete="off" data-set-field="' + f + '" ' + a + ' value="' + esc(x[f]) + '" placeholder="0" style="--c:' + Math.max(1, String(x[f] || '0').length) + '" aria-label="' + esc(say) + '">' +
          '<div class="fx-step"><button type="button" data-action="focus-step" data-field="' + f + '" data-dir="-1" ' + a + ' aria-label="' + esc(dec) + '">−</button><button type="button" data-action="focus-step" data-field="' + f + '" data-dir="1" ' + a + ' aria-label="' + esc(inc) + '">+</button><label for="fx-' + f + '">' + unit + '</label></div></div>';
      };
      card = '<div class="fx-card" data-fx-state="' + state + '"><h4 class="sr-only" id="fx-state" tabindex="-1">Set ' + (si + 1) + ' of ' + esc(e.name) + (state === 'inset' ? ', in progress' : ', ready') + '</h4>' +
        '<div class="fx-big">' + field('weight', short, 'decimal', 'Weight in kg for set ' + (si + 1) + ' of ' + e.name, 'Minus ' + step + ' kg', 'Plus ' + step + ' kg') + field('reps', 'reps', 'numeric', 'Reps for set ' + (si + 1) + ' of ' + e.name, 'One rep fewer', 'One rep more') + '</div>' +
        unwrapRow(suggestionRow(e, rows, si)) + '<div class="fx-bb">' + barbellHtml(e, x.weight) + '</div>' + (si === 0 ? lastNoteHtml(e, 'fx-note') : '') + (prev ? '' : '<p class="fx-meta">' + esc(firstTimeText(e, plan)) + '</p>') + '</div>' +
        guide('<select class="hl-select fx-type" data-set-field="type" ' + a + ' aria-label="Set type for set ' + (si + 1) + '">' + ['Normal', 'Warm-up', 'Drop', 'Failure'].map(function (tp) { return '<option value="' + tp + '"' + (x.type === tp ? ' selected' : '') + '>' + tp + ' set</option>'; }).join('') + '</select>');
      main = state === 'inset' ? '<button type="button" class="fx-btn" data-action="toggle-set" data-fx="1" ' + a + '>Done</button>' : '<button type="button" class="fx-btn" data-action="focus-start" ' + a + '>Start set ' + (si + 1) + '</button>';
      alt = state === 'inset' ? '<div class="fx-clock"><b class="fx-setclock" data-since="' + (ui.focusStartAt || Date.now()) + '">' + fmtRest(ui.focusStartAt ? Math.floor((Date.now() - ui.focusStartAt) / 1000) : 0) + '</b><small>this set</small></div>' : '<button type="button" class="fx-alt long" data-action="toggle-set" data-fx="1" ' + a + '>Already done? Log it</button>';
    } else {
      var rq = rirOf(x), logged = esc(fmtKg(x.weight) + ' × ' + num(x.reps)) + (state === 'result' ? (rq != null ? ' with ' + (Number(x.rir) >= 5 ? '5+' : rq) + ' left' : x.rirSkipped ? ', reps left skipped' : '') : '');
      var undo = function (cls) { return '<button type="button" class="' + cls + '" data-action="toggle-set" data-fx="1" ' + a + ' aria-label="Undo: mark set ' + (si + 1) + ' as not done">Undo</button>'; };
      if (state === 'rir') {
        var aim = x.target && x.target.rir != null ? x.target.rir : plan.rir, pick = ui.focusPick && ui.focusPick.key === focusKey(o) ? ui.focusPick.v : null;
        card = '<div class="fx-card" data-fx-state="rir"><h4 class="fx-q" id="fx-q" tabindex="-1">How many more could you have done?</h4>' +
          '<div class="fx-rir" role="radiogroup" aria-labelledby="fx-q">' + [0, 1, 2, 3, 4, 5].map(function (n) { return '<button type="button" role="radio" aria-checked="' + (pick === n) + '" class="' + (n === aim ? 'aim' : '') + '" data-action="focus-pick" data-rir="' + n + '" ' + a + ' aria-label="' + (n === 5 ? '5 or more' : n) + ' reps left' + (n === aim ? ', this week’s aim' : '') + '"><b>' + (n === 5 ? '5+' : n) + '</b><span>' + (n === aim ? 'the aim' : n ? 'left' : 'none') + '</span></button>'; }).join('') + '</div>' +
          '<div class="fx-logged"><span>Set ' + (si + 1) + ': ' + logged + '</span>' + undo('fx-link') + '</div></div>';
        main = '<button type="button" class="fx-btn" data-action="set-rir" data-fx="1" data-rir="' + (pick == null ? '' : pick) + '" ' + a + (pick == null ? ' disabled' : '') + '>' + (pick == null ? 'Pick reps left' : 'Save set') + '</button>';
        alt = '<button type="button" class="fx-alt" data-action="skip-rir" data-fx="1" ' + a + ' aria-label="Skip: keep the set without a rating">Skip</button>';
      } else {
        var pr = live && live[si] ? unwrapRow(prSetRow(e, x, si, live, vs)) : '', vrow = !pr ? unwrapRow(verdictRow(e, si, vs, live)) : '';
        if (!vrow && !(pr && vs.latest === si)) vrow = vs.by[si] ? '<div class="hl-verdict hl-v-' + vs.by[si].kind + '" data-verdict="' + esc(e.id) + '-' + si + '" data-verdict-kind="' + vs.by[si].kind + '"><span class="hl-v-title">' + verdictWord(vs.by[si].kind) + '</span></div>' : '<div class="hl-verdict"><span class="hl-v-title">Saved</span></div>';
        var j = rows.findIndex(function (y) { return y.suggestion && y.suggestion.from === si && y.suggestion.status === 'pending' && !y.done; });
        var sug = j >= 0 ? unwrapRow(suggestionRow(e, rows, j)) : '', hasMore = /hl-v-line|<small>/.test(pr + vrow + sug);
        card = '<div class="fx-card fx-result' + (ui.focusMore ? ' more' : '') + '" data-fx-state="result"><h4 class="sr-only" id="fx-state" tabindex="-1">Set ' + (si + 1) + ' of ' + esc(e.name) + ' saved</h4>' + vrow + pr + (vs.latest === si && /onplan|under/.test(vs.by[si].kind) ? '' : '<p class="fx-logged">' + logged + '</p>') + sug +
          (hasMore ? '<button type="button" class="fx-more" data-action="focus-more" aria-expanded="' + !!ui.focusMore + '">' + (ui.focusMore ? 'Fewer details' : 'More details') + ico('more') + '</button>' : '') + '</div>';
        main = last ? '<button type="button" class="fx-btn" data-action="finish">Finish workout</button>' : '<button type="button" class="fx-btn" data-action="focus-next">Next set</button>';
        alt = undo('fx-alt');
      }
      card += guide();
    }
    var bar = '<div class="fx-bar" role="toolbar" aria-label="Set actions"><div class="fx-main">' + main + alt + '</div></div>';
    var sub = '<div class="fx-sub"><button type="button" class="fx-nav" data-action="focus-prev"' + (at.k === 0 ? ' disabled' : '') + '>' + ico('prev') + 'Previous set</button><button type="button" class="fx-nav" data-action="focus-next"' + (last ? ' disabled' : '') + '>Next set' + ico('next') + '</button><button type="button" class="fx-nav" data-action="focus-next-ex"' + (lastEx ? ' disabled' : '') + '>Next exercise' + ico('next') + '</button></div>';
    var say = ui.focusFx && state === 'result' && /^(set-rir|skip-rir|toggle-set)$/.test(ui.focusFx) ? focusSayFor(w, s, e.id, si) : '';
    host.innerHTML = '<div class="fx" data-focus data-state="' + state + '">' + sessionBar(w, s, 'focus') + '<div class="fx-gym"><div class="fx-lift">' + head + card + bar + '</div><div class="fx-side">' + restPanel(s, '', w) + '<div class="fx-side-in">' + focusSets(e, rows, vs, si) + sub + '</div></div></div>' + focusOrder(w, s, e.id) + '<p class="sr-only" aria-live="polite" id="fx-live"></p></div>';
    if (say) setTimeout(function () { var lv = $('#fx-live'); if (lv) lv.textContent = say; }, 60);
    var nav = $('.app-sidebar'); if (nav && innerWidth <= 760) document.documentElement.style.setProperty('--fx-nav', nav.getBoundingClientRect().height + 'px');
    var hd = $('.fx-head'); if (ui.focusFx === 'move' && hd && hd.getBoundingClientRect().top < 72) host.scrollIntoView({ block: 'start', behavior: 'instant' }); // chosen from the list further down: show the new set. At once: the page just got shorter, and a glide can then stop half way
    if (ui.focusFx === 'move') once($('.fx-card', host), 'moved', 240);
    if (ui.focusFx) { var tgt = $('#fx-q') || $('#fx-state'); if (tgt && ui.focusFx !== 'move') try { tgt.focus({ preventScroll: true }); } catch (_) {} ui.focusFx = null; }
  }
  function focusSayFor(w, s, eid, si) {   // one short announcement after a set is saved
    var e = w.exercises.find(function (q) { return q.id === eid; }), rows = e && s.sets[eid]; if (!rows || !rows[si]) return '';
    var recs = prRecords(), live = R.liveRecords(recs, e.name, rows), vs = exerciseVerdicts(e, rows, recs), v = vs.by[si];
    return 'Set ' + (si + 1) + ' saved.' + (v ? ' ' + VERDICT_LABEL[v.kind].replace(', no penalty', '') + '.' : '') + (live && live[si] ? ' ' + prLabel(live[si].types) + '.' : '');
  }
  /* ---------- Live view: the man is the screen ----------
     The third way to look at the same session and set records, and the one you get first. He does your exercise with your
     weight on the bar; one button logs the set, and his dots write the rest clock (liftly-live.js draws, this decides what).
     Like Focus it stores nothing in the workout: every change goes through the Table's own actions and handlers.
     Everything else is one tap away in two windows: the name opens the exercise as the Table shows it, the count at the top
     opens the whole workout with your plan and the tools. */
  var sharpMq = window.matchMedia ? window.matchMedia('(forced-colors: active)') : null;
  var live = { open: null, whole: '', look: false, flash: false, again: false, touch: false, tell: '', body: null }, liveEnd = 0;
  var BEHIND = [2, 5, 7, 8, 9]; // these muscles you see from his back
  function liveMove(e) { // what he does for it: [movement, its name when it is only a near relative], or he waits with its muscle lit
    var m = manMove(e.name), id = BODY_MUSCLES.indexOf(group(e.name)) + 1, work = {}; if (id) work[id] = 1;
    return m ? { move: m[0], near: m[1] ? MAN_SHOWS[m[0]][0].split(', ')[0] : '' } : { move: 'wait', near: '', work: work, back: BEHIND.indexOf(id) >= 0 };
  }
  function liveLoad(e, x) { // the plates on each side, or what one dumbbell weighs
    var L = loadSetting(e), kg = num(x.weight); if (!(kg > 0)) return null;
    if (/dumbbell/.test(L.type || '')) return { kg: L.type === 'dumbbell-pair' ? kg / 2 : kg };
    if (L.type !== 'barbell' || !(L.bar > 0)) return null;
    var p = R.platesPerSide(kg, L.bar), side = p && p.kind === 'nomatch' ? p.perSide : 0, l = p && p.kind === 'plates' ? p.plates.slice() : [];
    [25, 20, 15, 10, 5, 2.5, 1.25].forEach(function (q) { while (side >= q) { l.push(q); side -= q; } }); return { plates: l.slice(0, 10) }; // no exact match: the nearest below
  }
  function liveUnit(e, x) { // under the weight: how to load it
    var L = loadSetting(e), p = L.type === 'barbell' && L.bar > 0 && num(x.weight) > 0 ? R.platesPerSide(num(x.weight), L.bar) : null;
    if (p) { var l = p.kind === 'plates' ? p.plates : [], t = l.join('+'); return p.kind === 'empty' ? 'empty bar' : p.kind === 'below' ? 'below the<br>bar' : l.length === 1 ? t + ' a side' : l.length && t.length < 8 ? t + '<br>a side' : l.length && l.length < 5 ? l.slice(0, 2).join('+') + '+<br>' + l.slice(2).join('+') + ' a side' : Math.round(num(p.perSide || l.reduce(function (x, y) { return x + y; }, 0)) * 100) / 100 + ' a side'; }
    return { barbell: 'with the bar', 'smith-total': 'with the bar', 'smith-plates': 'plates only', plate: 'plates only', dumbbell: 'each hand', 'dumbbell-pair': 'both together', kettlebell: 'kettlebell', stack: 'on the stack', bodyweight: num(x.weight) > 0 ? 'added' : 'no extra' }[L.type] || 'total';
  }
  function liveAim(e, x, i, plan) { // [under the reps, the same for a screen reader]
    var ok = acceptedHere(x), t = ok ? { reps: x.suggestion.reps } : setTarget(e, i, x.weight, x.type); if (!t) return [/warm/i.test(x.type || '') ? 'warm-up' : 'this set', ''];
    var then = x.type === 'Failure' ? 'to failure' : workingForNext(x) ? plan.rir + ' left' : 'drop set'; return ['aim ' + t.reps + '<br>' + then, ', aim ' + t.reps + ', ' + then];
  }
  function lastDone(w, s) { // the working set you did last
    var out = null; focusList(w, s).forEach(function (o) { if (o.x.done && o.x.doneAt && (!out || o.x.doneAt >= out.x.doneAt)) out = o; }); return out;
  }
  function liveState(w, s) {
    var at = focusAt(w, s); if (!at) return { mode: 'none' };
    var n = restNow(s), open = at.list.some(function (o) { return !o.x.done; }), cur = at.cur, mode = !open && !live.look ? 'over' : n.on && open && !cur.x.done ? 'rest' : 'set', last = mode === 'rest' ? lastDone(w, s) : null;
    var ask = last && workingForNext(last.x) && rirOf(last.x) == null && !last.x.rirSkipped ? last : null, g = cur.x.suggestion;
    return { mode: mode, at: at, cur: cur, rest: n, last: last, ask: ask, tip: !ask && !cur.x.done && g && g.status === 'pending' && mode !== 'over' ? g : null };
  }
  function liveVerdict(o, s) { // after you said how many were left: "On plan", "New e1RM PR"
    var rows = s.sets[o.e.id], recs = prRecords(), pr = R.liveRecords(recs, o.e.name, rows), v = exerciseVerdicts(o.e, rows, recs).by[o.si]; pr = pr && pr[o.si];
    return [pr ? '<b class="sg-pr">' + prLabel(pr.types) + '</b>' : '', v ? esc(VERDICT_LABEL[v.kind].replace(/,.*/, '')) : ''].filter(Boolean).join(', ');
  }
  function liveScene(el, w, s, q) {
    var wide = el.clientWidth >= 840 || el.clientWidth >= 600 && el.clientHeight <= 480, flash = live.flash, again = live.again, touch = live.touch; live.flash = live.again = live.touch = false; if (q.mode === 'none') return { move: 'wait', work: {}, touch: touch };
    if (q.mode === 'over') {
      var work = {}, behind = 0; w.exercises.forEach(function (e) { var m = manMove(e.name), id = BODY_MUSCLES.indexOf(group(e.name)) + 1, n = (s.sets[e.id] || []).filter(function (x) { return x.done; }).length; if (id && n) { work[id] = 1; behind += BEHIND.indexOf(id) >= 0 ? n : -n; } });
      return { move: 'flex', work: work, back: behind > 0, text: liveSum(w, s)[0], left: wide, flash: flash, touch: touch };
    }
    var o = q.cur, m = liveMove(o.e), rows = s.sets[o.e.id] || [], n = q.rest;
    return { move: m.move, work: m.work, back: m.back, load: liveLoad(o.e, o.x), share: rows.filter(function (x) { return x.done; }).length / (rows.length || 1), flash: flash, again: again, touch: touch, left: wide,
      rest: q.mode === 'rest' ? { end: s.restUntil || 0, all: n.full * 1000, held: n.held ? s.pausedRest : 0 } : null };
  }
  function liveSum(w, s) { var st = sessionStats(w, s); return st.volume ? [st.volume.toLocaleString('en-US'), 'kg lifted', st.sets] : [String(st.sets), st.sets === 1 ? 'set done' : 'sets done', 0]; }
  // Which control had the keyboard: the same one is found again after the screen was drawn anew
  function liveKey(a) {
    var q = a.tagName.toLowerCase(); ['action', 'live', 'eid', 'si', 'field', 'dir', 'set-field', 'part', 'mode', 'note', 'ex-field', 'w-field', 'rir', 'action-change'].forEach(function (k) { var v = a.getAttribute('data-' + k); if (v != null) q += '[data-' + k + '="' + String(v).replace(/["\\]/g, '\\$&') + '"]'; }); return q.indexOf('[') < 0 ? '' : q;
  }
  function renderLive(host, w, s) {
    var el = $('.sg', host), q = liveState(w, s), first = !el || el.dataset.w !== w.id; document.body.classList.remove('fx-on'); document.body.classList.add('sg-on');
    if (!el) {
      host.innerHTML = '<div class="sg" data-live><div class="sg-in"><div class="sg-sky" aria-hidden="true"></div><header class="sg-bar"><span class="lx-logo sg-logo" role="img" aria-label="Liftly">Liftly</span><button type="button" class="sg-all" data-action="live-whole"></button></header><div class="sg-name"></div><p class="sr-only sg-tell" role="status"></p><div class="sg-ask"></div><div class="sg-nums"></div><div class="sg-act"></div><div class="sg-strip" role="group" aria-label="Exercises in this workout"></div>' +
        '<div class="sg-turn" role="slider" tabindex="0" aria-label="Turn the man" aria-valuemin="0" aria-valuemax="359" aria-valuenow="0" aria-valuetext="0 degrees"></div><div class="sg-plain"></div><div class="sg-shade" data-action="live-close" hidden></div><div class="sg-sheet" role="dialog" hidden></div></div></div>';
      el = $('.sg', host); liveDrag($('.sg-nums', el));
    }
    el.dataset.w = w.id; el.dataset.mode = q.mode; el.dataset.ask = q.ask ? 'left' : '';
    var a = document.activeElement, was = a && a !== document.body && el.contains(a) ? a : null, key = was && liveKey(was), zone = was && ['.sg-act', '.sg-ask', '.sg-sheet'].find(function (z) { return was.closest(z); });
    var put = function (cls, html) { var p = $(cls, el); if (p.drawn !== html) { p.innerHTML = html; p.drawn = html; } return p; }, all = 0, did = 0; w.exercises.forEach(function (e) { (s.sets[e.id] || []).forEach(function (x) { all++; if (x.done) did++; }); });
    var b = put('.sg-all', '<span>' + esc(w.name) + '</span> <b>' + did + ' of ' + all + '</b>'); b.setAttribute('aria-label', 'The whole workout, ' + w.name + ': ' + did + ' of ' + all + ' sets done');
    put('.sg-name', liveName(w, s, q)); put('.sg-ask', liveAsk(w, s, q)); liveNums(el, w, s, q); put('.sg-act', liveAct(w, s, q)); put('.sg-strip', liveStrip(w, s, q)); put('.sg-plain', livePlain(w, s, q));
    // the two windows
    if (live.open && !w.exercises.some(function (e) { return e.id === live.open; })) live.open = null;
    var sheet = $('.sg-sheet', el), on = !!(live.open || live.whole), top = sheet.scrollTop, kind = live.open || live.whole, same = sheet.dataset.kind === kind; sheet.hidden = !on; $('.sg-shade', el).hidden = !on; sheet.dataset.kind = on ? kind : ''; put('.sg-sheet', on ? liveSheet(w, s) : ''); if (on) sheet.scrollTop = same ? top : 0;
    if (on) sheet.setAttribute('aria-label', $('h3', sheet).textContent); $$('.sg-in>:not(.sg-sheet,.sg-shade,.sg-tell)', el).forEach(function (x) { x.inert = on; }); // the window has the keyboard to itself
    if (was && !(was.isConnected && was.offsetParent !== null)) { var to = key && $(key, el); if (!to || to.disabled || to.offsetParent === null) to = (zone !== '.sg-sheet' && $('.sg-ask h4', el)) || (on ? $('.sg-sheet [data-action="live-close"]', el) : $('.sg-act button:last-child', el)); if (to) to.focus({ preventScroll: true }); }
    var cur = $('.sg-strip [aria-pressed="true"]', el), box = $('.sg-strip', el); if (cur && box.scrollWidth > box.clientWidth + 2) box.scrollTo({ left: cur.offsetLeft - 16, behavior: !first && canMove() ? 'smooth' : 'instant' });
    if (live.tell) { var say = live.tell; live.tell = ''; setTimeout(function () { var t = $('.sg-tell', el); if (t) t.textContent = say; }, 60); }
    clearTimeout(liveEnd); if (q.mode === 'rest' && q.rest.left) liveEnd = setTimeout(liveOver, Math.max(0, s.restUntil - Date.now()) + 30);
    stayAwake(q.mode === 'rest' && !!q.rest.left); liveDraw(el, w, s, q);
  }
  function liveName(w, s, q) {
    if (q.mode === 'none') return '<h3><b>' + esc(w.name) + '</b></h3><p class="sg-sub">This workout has no exercises yet.</p>';
    if (q.mode === 'over') { var sum = liveSum(w, s); return '<strong class="sg-clock">' + sum[0] + '</strong><p class="sg-under"><span><b>' + sum[1] + '</b>' + (sum[2] ? ' in ' + plural(sum[2], 'set') : '') + '</span></p>'; }
    var o = q.cur, e = o.e, prev = previousSet(e.name, o.si), type = /warm/i.test(o.x.type || '') ? 'Warm-up set' : o.x.type === 'Drop' ? 'Drop set' : o.x.type === 'Failure' ? 'To failure' : '';
    if (q.mode === 'rest') { var v = q.last && !q.ask ? liveVerdict(q.last, s) : ''; return '<strong class="sg-clock" role="timer" aria-live="off">' + fmtRest(q.rest.on) + '</strong><p class="sg-under"><button type="button" data-action="live-open" data-eid="' + esc(e.id) + '">' + (q.rest.held ? 'Paused. ' : '') + 'Next <b>' + esc(e.name) + '</b>, set ' + (o.si + 1) + '</button>' + (v ? '<span>Set ' + (q.last.si + 1) + ': ' + v + '</span>' : '') + '</p>'; }
    var m = liveMove(e), n = o.si === 0 && !o.x.done ? lastNote(e.name) : null;
    return '<h3 style="--n:' + e.name.length + '"><button type="button" data-action="live-open" data-eid="' + esc(e.id) + '" aria-label="' + esc(e.name) + ': all sets, notes, swap and more"><b>' + esc(e.name) + '</b></button></h3><p class="sg-sub"><b>' + esc(group(e.name)) + '</b>' + [type, prev ? 'Last time ' + (num(prev.weight) ? num(prev.weight) : 'body') + ' × ' + num(prev.reps) : 'First time', m.near ? 'He shows: ' + m.near : ''].filter(Boolean).map(function (x) { return ' <span>' + esc(x) + '</span>'; }).join('') + '</p>' + swapNote(w, s, e) + (n ? '<p class="sg-note"><b>Your note</b> ' + esc(n.text) + '</p>' : '');
  }
  function liveAsk(w, s, q) { // while you rest: how many were left, then what Liftly would do next
    if (q.ask) {
      var o = q.ask, a = 'data-eid="' + esc(o.e.id) + '" data-si="' + o.si + '" data-sid="' + esc(o.x.id) + '"', aim = o.x.target && o.x.target.rir != null ? o.x.target.rir : repPlanFor(o.e).rir;
      return '<h4 id="sg-q" tabindex="-1">How many more could you have done?</h4><div class="sg-left" role="group" aria-labelledby="sg-q">' + [0, 1, 2, 3, 4, 5].map(function (n) { return '<button type="button" data-action="set-rir" data-rir="' + n + '" ' + a + (n === aim ? ' class="aim"' : '') + ' aria-label="' + (n === 5 ? '5 or more' : n) + ' reps left' + (n === aim ? ', this week’s aim' : '') + '"><b>' + (n === 5 ? '5+' : n) + '</b>' + (n === aim ? '<small>the aim</small>' : '') + '</button>'; }).join('') + '</div><button type="button" class="sg-skip" data-action="skip-rir" ' + a + '>Skip this question</button>';
    }
    if (!q.tip) return ''; var g = q.tip, y = q.cur.x, b = 'data-eid="' + esc(q.cur.e.id) + '" data-si="' + q.cur.si + '" data-sid="' + esc(y.id) + '"', same = Math.abs(num(y.weight) - num(g.weight)) < 0.01 && num(y.reps) === num(g.reps);
    return '<div class="sg-tip"><p><b>' + (same ? 'Same again' : 'Try ' + (num(g.weight) > 0 ? fmtKg(g.weight) + ' × ' + g.reps : g.reps + ' reps')) + (g.lowerBound ? ' or more' : '') + '</b> <span>' + esc(g.reason) + '</span></p>' + (same ? '' : '<button type="button" class="use" data-action="sug-accept" ' + b + '>Use it</button>') + '<button type="button" data-action="sug-dismiss" ' + b + '>' + (same ? 'OK' : 'Keep mine') + '</button></div>';
  }
  function liveNums(el, w, s, q) { // the two numbers stay in place while you change them: the keyboard of the phone stays open
    var box = $('.sg-nums', el), on = (q.mode === 'set' || q.mode === 'rest') && !q.ask; box.hidden = !on; if (!on) return;
    var o = q.cur, e = o.e, x = o.x, i = o.si, key = e.id + '|' + x.id + '|' + i, aim = liveAim(e, x, i, repPlanFor(e)), step = stepFor(e), a = 'data-eid="' + esc(e.id) + '" data-si="' + i + '" data-sid="' + esc(x.id) + '"', light = loadSetting(e).type === 'bodyweight';
    if (box.dataset.key !== key) {
      box.dataset.key = key; box.innerHTML = [['weight', 'kg', 'decimal', 'Less weight, ' + step + ' kg', 'More weight, ' + step + ' kg'], ['reps', 'reps', 'numeric', 'One rep less', 'One rep more']].map(function (f) {
        return '<div class="sg-n"><div class="sg-drag" data-drag="' + f[0] + '"><input class="sg-val" type="text" inputmode="' + f[2] + '" autocomplete="off" data-set-field="' + f[0] + '" ' + a + ' placeholder="' + (f[0] === 'weight' && light ? 'Body' : '0') + '"><small>' + f[1] + '</small></div><button type="button" data-action="focus-step" data-field="' + f[0] + '" data-dir="-1" ' + a + ' aria-label="' + f[3] + '">−</button><span class="sg-rule" data-drag="' + f[0] + '"><i></i><em></em></span><button type="button" data-action="focus-step" data-field="' + f[0] + '" data-dir="1" ' + a + ' aria-label="' + f[4] + '">+</button></div>';
      }).join('');
    }
    ['weight', 'reps'].forEach(function (f) {
      var n = $('[data-set-field="' + f + '"]', box), v = String(x[f] == null ? '' : x[f]), u = $('.sg-rule[data-drag="' + f + '"] em', box), t = f === 'weight' ? liveUnit(e, x) : aim[0]; if (n.value !== v) n.value = v;
      var c = (n.value || n.placeholder).length; n.style.setProperty('--c', (n.value || n.placeholder).split('').reduce(function (a, k) { return a + (/[.,]/.test(k) ? .2 : .41); }, 0).toFixed(2)); n.classList.toggle('long', c > 3); n.parentNode.classList.toggle('word', !n.value && f === 'weight' && light);
      n.setAttribute('aria-label', (f === 'weight' ? 'Weight in kg' : 'Reps') + ' for set ' + (i + 1) + ' of ' + e.name + (f === 'weight' ? ', ' + t.replace('<br>', ' ') : aim[1])); if (u.innerHTML !== t) u.innerHTML = t;
    });
  }
  function liveAct(w, s, q) {
    var b = function (act, text, cls, more) { return '<button type="button"' + (cls ? ' class="' + cls + '"' : '') + ' data-action="' + act + '"' + (more || '') + '>' + text + '</button>'; }, at = function (o) { return ' data-live="1" data-eid="' + esc(o.e.id) + '" data-si="' + o.si + '" data-sid="' + esc(o.x.id) + '"'; }, back = function (o) { return b('toggle-set', 'Undo', '', at(o).replace('"1"', '"undo"') + ' aria-label="Undo: mark set ' + (o.si + 1) + ' of ' + esc(o.e.name) + ' as not done"'); };
    if (q.mode === 'none') return b('add-exercise', 'Add exercise', 'go'); var last = q.last || lastDone(w, s);
    if (q.mode === 'over') return (last ? back(last) : '') + b('finish', 'Finish workout', 'go');
    if (q.mode === 'rest') return (last ? back(last) : '') + b('rest-toggle', q.rest.left ? 'Pause' : 'Resume') + b('rest-add', '+15 s', '', ' aria-label="Add 15 seconds of rest"') + b('rest-skip', 'Skip rest', 'next');
    return q.cur.x.done ? back(q.cur) + (q.at.list.some(function (o) { return !o.x.done; }) ? b('live-next', 'Next set', 'next') : b('finish', 'Finish workout', 'go')) : b('toggle-set', 'Set ' + (q.cur.si + 1) + ' done', 'go', at(q.cur));
  }
  function liveStrip(w, s, q) {
    return w.exercises.map(function (e) {
      var r = s.sets[e.id] || [], d = r.filter(function (x) { return x.done; }).length, on = q.cur && q.cur.e.id === e.id && q.mode !== 'over', x = r.find(function (y) { return !y.done; }) || r[r.length - 1] || {};
      return '<button type="button" data-action="live-go" data-eid="' + esc(e.id) + '" aria-pressed="' + !!on + '" aria-label="' + esc(e.name) + ', ' + d + ' of ' + r.length + ' sets done"><b>' + esc(e.name) + '</b><span class="sg-load">' + esc((num(x.weight) ? num(x.weight) + ' kg × ' : '') + (num(x.reps) || e.reps) + (num(x.weight) ? '' : ' reps')) + '</span><span class="sg-pips">' + r.map(function (y, i) { return '<i class="' + (y.done ? 'done' : on && i === q.cur.si ? 'now' : '') + '"></i>'; }).join('') + '</span></button>';
    }).join('');
  }
  function livePlain(w, s, q) { // in his place on a device that cannot draw him, and with contrast colours: the sets of this exercise
    if (!q.cur || q.mode === 'over') return ''; return '<ul>' + (s.sets[q.cur.e.id] || []).map(function (x, i) { return '<li' + (i === q.cur.si ? ' class="now"' : '') + '><span>Set ' + (i + 1) + '</span><b>' + esc((num(x.weight) ? num(x.weight) + ' kg' : 'Body') + ' × ' + (num(x.reps) || '–')) + '</b><em>' + (x.done ? 'Done' : i === q.cur.si ? 'Now' : '') + '</em></li>'; }).join('') + '</ul>';
  }
  function liveKind(s, e) { // on a phone the table has no room for what kind of set it is: the next one can be changed here
    var r = s.sets[e.id] || [], i = r.findIndex(function (x) { return !x.done; }); if (i < 0) i = r.length - 1; if (i < 0) return '';
    return '<label class="sg-kind">Set ' + (i + 1) + ' is a <select class="hl-select" data-set-field="type" data-eid="' + esc(e.id) + '" data-si="' + i + '" data-sid="' + esc(r[i].id) + '">' + [['Normal', 'normal set'], ['Warm-up', 'warm-up'], ['Drop', 'drop set'], ['Failure', 'set to failure']].map(function (t) { return '<option value="' + t[0] + '"' + (r[i].type === t[0] ? ' selected' : '') + '>' + t[1] + '</option>'; }).join('') + '</select></label>';
  }
  function liveSheet(w, s) {
    var close = '<button type="button" class="hl-btn" data-action="live-close">Close</button>', top = function (t, back) { return '<header class="sg-top"><h3 tabindex="-1">' + t + '</h3>' + (back ? '<button type="button" class="hl-btn" data-action="live-whole">Back</button>' : '') + close + '</header>'; };
    if (live.open) { var i = w.exercises.findIndex(function (e) { return e.id === live.open; }); return top(esc(w.exercises[i].name)) + liveKind(s, w.exercises[i]) + exerciseCard(w, s, w.exercises[i], i, prRecords()); }
    if (live.whole === 'plan') return top('Plan', 1) + workoutTools(w) + weekCard(w) + estimateCard(w);
    if (live.whole === 'tools') return top('Tools', 1) + '<div class="tr-three">' + treadmillPanel() + awayCard() + '</div>' + historyHtml(5);
    var st = sessionStats(w, s);
    return top(esc(w.name)) + '<p class="sg-sum"><span><b class="hl-elapsed">' + fmtTime(s.startedAt ? (Date.now() - s.startedAt) / 1000 : 0) + '</b> elapsed</span> <span><b data-stat="volume">' + st.volume.toLocaleString() + '</b> kg lifted</span></p><ol>' + w.exercises.map(function (e) {
      return '<li><button type="button" data-action="live-open" data-eid="' + esc(e.id) + '"><b>' + esc(e.name) + '</b><span>' + (s.sets[e.id] || []).map(function (x) { return '<i class="' + (x.done ? 'done' : '') + '">' + esc((num(x.weight) || 'Body') + '×' + (num(x.reps) || '–')) + (x.done ? '<span class="sr-only"> done</span>' : '') + '</i>'; }).join(' ') + '</span></button></li>'; }).join('') + '</ol>' +
      '<div class="sg-tools"><button type="button" class="hl-btn" data-action="add-exercise">Add exercise</button><button type="button" class="hl-btn" data-action="live-part" data-part="plan">Plan</button><button type="button" class="hl-btn" data-action="live-part" data-part="tools">Tools</button></div><button type="button" class="hl-btn primary sg-end" data-action="finish">Finish workout</button>' +
      '<div class="sg-views"><p>Show this workout as</p>' + viewSwitch('live') + (st.sets || s.startedAt ? '<button type="button" class="hl-btn ghost" data-action="discard-session">Discard session</button>' : '') + '</div>';
  }
  // After a set was ticked or unticked, here or in the window: where you go from there
  function liveDid(w, s, eid, sid, done, how) {
    var l = focusList(w, s), k = l.findIndex(function (o) { return o.e.id === eid && o.x.id === sid; }), open = function (o) { return !o.x.done; }; live.look = false; live.touch = true; if (k < 0) return;
    if (!done) { setFocus(w, l[k]); ui.focusFx = null; if (how === 'undo') { s.restUntil = null; s.pausedRest = 0; } live.tell = 'Set ' + (l[k].si + 1) + ' is open again.'; return; }
    var to = l.slice(k + 1).find(open) || l.find(open); if (to) setFocus(w, to); else clearFocus(w); ui.focusFx = null; live.flash = true;
    live.tell = 'Set ' + (l[k].si + 1) + ' saved.' + (to ? restLeft(s) ? ' Rest ' + fmtRest(restLeft(s)) + '.' : '' : ' All sets done.');
  }
  function liveGo(w, s, id) { // an exercise chosen: its next open set. A rest goes on.
    var e = w.exercises.find(function (q) { return q.id === id; }), r = e && s.sets[id] || [], i = r.findIndex(function (x) { return !x.done; }); if (!e || !r.length) return; if (i < 0) i = r.length - 1;
    setFocus(w, { e: e, si: i, x: r[i] }); ui.focusFx = null; live.look = focusList(w, s).every(function (o) { return o.x.done; }); live.again = live.touch = true;
  }
  function liveShut(back) {
    var id = live.open, was = live.open || live.whole; live.open = null; live.whole = ''; if (!was) return false; if (!back) return true; renderTraining();
    var b = (id && $('.sg-strip [data-eid="' + id + '"]')) || $('.sg-all'); if (b) b.focus({ preventScroll: true }); return true;
  }
  function liveShow(open, whole) { live.open = open || null; live.whole = whole || ''; renderTraining(); var t = $('.sg-sheet h3'); if (t) t.focus({ preventScroll: true }); }
  function liveOver() { // the rest is over
    var w = activeWorkout(), s = w && logger.sessions[w.id]; if (!s || !s.restUntil || s.restUntil > Date.now() + 200) return; s.restUntil = null; save();
    if (ui.view === 'training' && trainMode() === 'live') { live.tell = 'Rest is over.'; live.touch = live.again = true; renderTraining(); }
  }
  // The numbers can be pulled sideways like a ruler. A tap opens the keyboard; − and + do the same as pulling.
  function liveDrag(box) {
    var p = null, zone = function (e) { return e.target.closest('[data-drag]'); };
    box.addEventListener('pointerdown', function (e) { var z = zone(e); if (!z || e.button || e.target.matches('input:focus')) return; p = { f: z.dataset.drag, x: e.clientX, n: 0, on: false }; });
    box.addEventListener('pointermove', function (e) {
      if (!p) return; var x = e.clientX - p.x; if (!p.on) { if (Math.abs(x) < 8) return; p.on = true; try { box.setPointerCapture(e.pointerId); } catch (_) {} }
      var n = Math.trunc(x / 16); while (p.n !== n) { var d = Math.sign(n - p.n); p.n += d; var b = $('button[data-field="' + p.f + '"][data-dir="' + d + '"]', box); if (b) stepSet(b); } var r = $('.sg-rule[data-drag="' + p.f + '"] i', box); if (r) r.style.setProperty('--o', x + 'px');
    });
    ['pointerup', 'pointercancel'].forEach(function (n) { box.addEventListener(n, function (e) { var was = p; p = null; if (!was || was.on || n !== 'pointerup') return; var z = zone(e); if (z && z.matches('.sg-drag')) { var i = $('input', z); i.focus({ preventScroll: true }); i.select(); } }); });
  }
  function stepSet(b) { // − and +: one step of this exercise, through the Table's own input handler
    var w = activeWorkout(), e = w && w.exercises.find(function (q) { return q.id === b.dataset.eid; }), box = b.closest('.sg') || $('.fx'), n = e && box && $('[data-set-field="' + b.dataset.field + '"][data-eid="' + b.dataset.eid + '"][data-sid="' + b.dataset.sid + '"]', box); if (!n) return;
    var v = num(n.value), d = Number(b.dataset.dir), to = b.dataset.field === 'weight' ? Math.max(0, Math.round((v + d * stepFor(e)) * 100) / 100) : Math.max(0, Math.round(v) + d);
    n.value = to ? String(to) : b.dataset.field === 'weight' ? '' : '0'; n.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function liveTyped() { var w = activeWorkout(), s = w && session(w), el = $('#view-training .sg'); if (!el || !s) return; var q = liveState(w, s); live.touch = true; if (q.mode === 'none') return; liveNums(el, w, s, q); var p = $('.sg-strip', el), h = liveStrip(w, s, q); if (p.drawn !== h) { p.innerHTML = h; p.drawn = h; } liveDraw(el, w, s, q); }
  /* The picture. Its files come when you first open Training, and then stay. Without them (an old browser, no 3D, a contrast
     theme, no connection the first time) the screen shows your sets in his place, and everything works the same. */
  function liveDraw(el, w, s, q) {
    if (!ui.inApp) return; if (!canDots() || noMan) { el.classList.add('plain'); return; }
    var show = function () { try { window.LiftlyLive.show(el, liveScene(el, w, s, q), live.body); el.classList.add('lit'); el.classList.remove('plain'); } catch (e) { noMan = true; fail(e); } }, fail = function (e) { if (el.isConnected) { el.classList.remove('lit'); el.classList.add('plain'); } console.warn('Liftly: no picture,', e && e.message); };
    if (live.body) { show(); return; }
    Promise.all([dotsFile(), loadFile('liftly-moves.js', 'LiftlyMoves'), loadFile('liftly-live.js', 'LiftlyLive')]).then(function () { return window.LiftlyDots.body(); }).then(function (b) { live.body = b; if (el.isConnected && ui.view === 'training' && trainMode() === 'live') renderTraining(); }).catch(fail);
  }
  if (sharpMq && sharpMq.addEventListener) sharpMq.addEventListener('change', function () { var el = $('#view-training .sg'); if (el) { el.classList.remove('lit', 'plain'); renderTraining(); } }); // a contrast theme switched on or off
  function liveGone() { clearTimeout(liveEnd); document.body.classList.remove('sg-on'); if (window.LiftlyLive) window.LiftlyLive.close(); if (!bigRest) stayAwake(false); }

  /* ---------- Exercise guidance (Phase 3): effort and rest line, load label, equipment chooser ----------
     Display only. Week, block, reps-in-reserve and rest come from the functions that set aims and the rest timer, so
     they cannot disagree. Load labels never change weights, steps, targets, suggestions, verdicts or records, and
     completed sets and history are never reinterpreted: plates are shown for the next unticked set only. */
  function fmtRest(sec) { return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); }
  function effortLine(e) {
    var block = R.blockInfo(app.goal, research.blockStart), plan = repPlanFor(e), rir = plan.rir, rest = restFor(e.name);
    var txt = 'Week ' + block.week + ' of 4 · ' + block.type + (block.deload ? ' · Deload' : '') + ' · Leave ' + rir + ' in reserve (RPE ' + (10 - rir) + ') · Rest ' + fmtRest(rest);
    var spoken = 'Week ' + block.week + ' of 4, ' + block.type.toLowerCase() + ' block' + (block.deload ? ', deload week' : '') + '. Aim to leave ' + rir + ' reps in reserve, about RPE ' + (10 - rir) + '. Rest ' + fmtRest(rest) + ' between working sets.';
    return '<div class="hl-effort" data-effort="' + esc(e.id) + '" role="note" aria-label="' + esc(spoken) + '">' + esc(txt).replace(/Leave (\d+)/, 'Leave <b>$1</b>').replace(/Rest ([\d:]+)/, 'Rest <b>$1</b>') + '</div>';
  }
  function loadKey(e) { return String(e.name).toLowerCase(); }
  // The load setting in force: your saved choice, else what the name says explicitly, else none (ask once)
  function loadSetting(e) {
    var saved = logger.loads && logger.loads[loadKey(e)];
    if (saved && LOAD_TYPES.indexOf(saved.type) >= 0 && ((saved.type !== 'barbell' && saved.type !== 'smith-total') || num(saved.bar) > 0)) return Object.assign({ source: 'saved' }, saved);
    var c = R.loadClass(e.name);
    if (c.ask || !c.type) return { type: null, source: 'ask' };
    if (c.type === 'barbell') return { type: 'barbell', bar: 20, source: 'auto' };
    if (c.type === 'ezbar' || c.type === 'trapbar') return { type: 'barbell', bar: null, kind: c.type, source: 'auto' };
    return { type: c.type, source: 'auto' };
  }
  function recentWeighIn() {   // a weigh-in from the last 30 days, else nothing
    var lw = latestWeight(), k = lw && R.dateKey(lw.date);
    var age = k ? R.dayCount(today(), k) : Infinity;
    return lw && num(lw.kg) > 0 && age >= 0 && age <= 30 ? { kg: num(lw.kg), date: k } : null;
  }
  function kgShort(v) { return (Math.round(num(v) * 100) / 100) + ' kg'; }
  function platesText(p) {
    if (!p) return '';
    if (p.kind === 'below') return 'below the ' + kgShort(p.bar) + ' bar';
    if (p.kind === 'empty') return 'empty ' + kgShort(p.bar) + ' bar';
    if (p.kind === 'nomatch') return 'per side ' + kgShort(p.perSide) + ' (no exact plate match)';
    return 'per side ' + p.plates.join(' + ');
  }
  function loadLineInner(e, rows) {
    var L = loadSetting(e), txt, plates = '';
    if (L.type === 'barbell') {
      if (L.bar > 0) {
        txt = 'kg = total, including the ' + kgShort(L.bar) + ' bar';
        var next = (rows || []).find(function (x) { return !x.done && num(x.weight) > 0; });
        if (next) plates = 'next set ' + kgShort(next.weight) + ': ' + platesText(R.platesPerSide(num(next.weight), L.bar));
      } else txt = 'kg = total, including the bar · set the bar weight to see plates';
    }
    else if (L.type === 'smith-plates') txt = 'Smith machine · kg = plates you add (bar not counted)';
    else if (L.type === 'smith-total') txt = 'Smith machine · kg = total, including the ' + kgShort(L.bar) + ' bar';
    else if (L.type === 'dumbbell') txt = 'kg per dumbbell';
    else if (L.type === 'dumbbell-pair') txt = 'kg = both dumbbells together';
    else if (L.type === 'kettlebell') txt = 'kg per kettlebell';
    else if (L.type === 'stack') txt = 'kg = the number on the weight stack (stacks differ between machines)';
    else if (L.type === 'plate') txt = 'kg = plates you add, not counting the sled or arm';
    else if (L.type === 'bodyweight') { var bw = recentWeighIn(); txt = 'bodyweight · kg = added weight only (0 = just you' + (bw ? '; latest weigh-in ' + kgShort(bw.kg) + ', ' + fmtDate(bw.date) : '') + ')'; }
    else if (L.type === 'none') txt = 'no load label (you chose “not sure”)';
    var edit = '<button type="button" class="hl-load-edit" data-action="load-open" data-eid="' + esc(e.id) + '" aria-label="' + (L.type === 'barbell' ? 'Change the bar weight or equipment for ' : 'Change equipment for ') + esc(e.name) + '">' + ico('edit') + '</button>';
    if (!L.type) return '<span class="hl-load-k">Load</span><span class="hl-load-txt">not set · how is this exercise loaded?</span><button type="button" class="hl-load-set" data-action="load-open" data-eid="' + esc(e.id) + '" aria-label="Set how ' + esc(e.name) + ' is loaded">Set</button>';
    return '<span class="hl-load-k">Load</span><span class="hl-load-txt">' + esc(txt) + (plates ? ' · <b>' + esc(plates) + '</b>' : '') + '</span>' + edit;
  }
  var LOAD_TYPES = ['stack', 'plate', 'barbell', 'smith-plates', 'smith-total', 'dumbbell', 'dumbbell-pair', 'kettlebell', 'bodyweight', 'none'];
  var LOAD_OPTS = [
    ['stack', 'Weight-stack machine or cable', 'kg = the number on the stack'],
    ['plate', 'Plate-loaded machine', 'kg = plates you add, not the sled or arm'],
    ['barbell', 'Barbell, EZ bar or trap bar', 'kg = total including the bar'],
    ['smith-plates', 'Smith machine, plates only', 'kg = plates you add (bar not counted)'],
    ['smith-total', 'Smith machine, including the bar', 'kg = total including the bar'],
    ['dumbbell', 'Dumbbells, kg per dumbbell', 'one dumbbell’s weight'],
    ['dumbbell-pair', 'Dumbbells, both together', 'the two dumbbells added up'],
    ['kettlebell', 'Kettlebell', 'kg per kettlebell'],
    ['bodyweight', 'Bodyweight', 'kg = added weight only (belt, vest, plate)'],
    ['none', 'Not sure', 'show no load label']
  ];
  function loadChooser(e) {
    var L = loadSetting(e), cur = L.type || '', bar = L.bar > 0 ? L.bar : (L.type ? '' : '');
    var barVal = cur === 'barbell' || cur === 'smith-total' ? (L.bar > 0 ? L.bar : '') : 20;
    return '<form class="hl-chooser" data-load-form="' + esc(e.id) + '" onsubmit="return false"><fieldset><legend>How is <b>' + esc(e.name) + '</b> loaded?</legend>' +
      LOAD_OPTS.map(function (o) {
        var barField = o[0] === 'barbell' || o[0] === 'smith-total' ? '<span class="hl-bar-field">bar weight <input class="hl-input hl-bar-input" type="number" inputmode="decimal" min="1" max="60" step="0.5" data-load-bar="' + o[0] + '" value="' + esc(cur === o[0] ? barVal : (o[0] === 'barbell' ? 20 : '')) + '" aria-label="Bar weight in kg"> kg' + (o[0] === 'barbell' ? ' <small>(20 kg is a standard bar; change it for a different bar)</small>' : '') + '</span>' : '';
        return '<label class="hl-opt' + (cur === o[0] ? ' on' : '') + '"><input type="radio" name="load-' + esc(e.id) + '" value="' + o[0] + '" data-load-opt' + (cur === o[0] ? ' checked' : '') + '><span><b>' + esc(o[1]) + '</b><small>' + esc(o[2]) + '</small>' + barField + '</span></label>';
      }).join('') +
      '<p class="hl-chooser-note">Only changes how kg is labelled. Weight steps, targets, suggestions, verdicts and records stay exactly the same, and no logged numbers are converted.</p><p class="hl-chooser-err" data-load-err="' + esc(e.id) + '" role="alert"></p>' +
      '<div class="hl-chooser-btns"><button type="button" class="hl-btn primary" data-action="load-save" data-eid="' + esc(e.id) + '"' + (cur ? '' : ' disabled') + '>' + (cur ? 'Save' : 'Save · pick one') + '</button><button type="button" class="hl-btn" data-action="load-cancel" data-eid="' + esc(e.id) + '">Cancel</button></div></fieldset></form>';
  }
  function guideBlock(e, rows) {
    return '<div class="hl-guide">' + effortLine(e) + '<div class="hl-load' + (loadSetting(e).type ? '' : ' ask') + '" data-load-line="' + esc(e.id) + '">' + loadLineInner(e, rows) + '</div>' + (ui.loadOpen === e.id ? loadChooser(e) : '') + '</div>';
  }
  function firstTimeText(e, plan) {
    var r = R.repRange(e.reps), L = loadSetting(e);
    if (L.type === 'bodyweight') return 'first time · plan range ' + e.reps + ' · this session sets your baseline';
    return 'first time · plan range ' + e.reps + ' · pick a starting weight you could lift for ' + r[1] + ' with ' + plan.rir + ' left; this session sets your baseline';
  }
  function restLeft(s) { return s && s.restUntil ? Math.max(0, Math.ceil((s.restUntil - Date.now()) / 1000)) : 0; }
  function isCompound(name) { return /squat|deadlift|bench|press|row|pull.?up|chin.?up|lunge|thrust|dip|clean|snatch|jerk/i.test(name); }
  function restFor(name) { return isCompound(name) ? 180 : 90; }   // the rest timer after a working set; shown in the effort line

  /* ---------- Next-set recommendations (see LiftlyResearch.nextSetRecommendation) ----------
     A completed working set keeps what you actually did in weight / reps / rpe. Alongside it:
       target     what the set was meant to be when you ticked it ({reps, rir}),
       rir        the reps you said you had left (or derived from RPE: RIR = 10 − RPE),
       suggestion on the NEXT set: {weight, reps, reason, from, status: pending|accepted|dismissed|matched|overridden|unused}.
     Nothing is applied until you tap “Use it”. Warm-ups and drop sets never get a question or a suggestion. */
  function workingForNext(x) { return x && !/warm/i.test(x.type || '') && x.type !== 'Drop'; }
  function rirOf(x) {
    if (!x) return null;
    if (x.rir != null && x.rir !== '' && isFinite(Number(x.rir))) return Math.max(0, Math.min(5, Number(x.rir)));
    var p = Number(x.rpe); if (x.rpe !== '' && x.rpe != null && isFinite(p) && p >= 1 && p <= 10) return Math.max(0, Math.min(5, 10 - p));
    if (x.type === 'Failure') return 0;
    return null;
  }
  function stepFor(e) { var v = Number(logger.steps[String(e.name).toLowerCase()]); return v > 0 ? v : R.equipmentStep(e.name); }
  function nextWorkingIndex(rows, i) { for (var k = i + 1; k < rows.length; k++) { if (!rows[k].done && workingForNext(rows[k])) return k; } return -1; }
  function clearSuggestionFrom(rows, i) { rows.forEach(function (y) { if (y.suggestion && y.suggestion.from === i && y.suggestion.status === 'pending') delete y.suggestion; }); }
  function suggestNext(e, rows, i) {
    var x = rows[i]; clearSuggestionFrom(rows, i);
    if (!x || !x.done || !workingForNext(x)) return null;
    var rir = rirOf(x), j = nextWorkingIndex(rows, i);
    if (rir == null || j < 0) return null;
    var y = rows[j]; if (y.suggestion && y.suggestion.status === 'accepted') return null;
    var plan = repPlanFor(e), t = x.target || {}, w = num(x.weight);
    var rec = R.nextSetRecommendation({ weight: w, reps: num(x.reps), rir: rir, rirPlus: Number(x.rir) >= 5, targetReps: t.reps || num(x.reps), targetRir: t.rir != null ? t.rir : plan.rir, range: R.repRange(e.reps), step: w > 0 ? stepFor(e) : 0 });
    if (!rec) return null;
    y.suggestion = { weight: rec.weight, reps: rec.reps, reason: rec.reason, change: rec.change, lowerBound: !!rec.lowerBound, from: i, status: 'pending', at: new Date().toISOString(), basis: { weight: w, reps: num(x.reps), rir: rir, targetReps: t.reps || null, targetRir: t.rir != null ? t.rir : plan.rir, step: w > 0 ? stepFor(e) : 0 } };
    return y.suggestion;
  }
  function fmtKg(v) { v = num(v); return v > 0 ? (Math.round(v * 100) / 100) + ' kg' : 'bodyweight'; }
  function rirPromptRow(e, x, i) {
    if (!x.done || !workingForNext(x) || rirOf(x) != null || x.rirSkipped) return '';
    var a = 'data-eid="' + esc(e.id) + '" data-si="' + i + '" data-sid="' + esc(x.id) + '"';
    return '<tr class="hl-rir-row"><td colspan="9"><div class="hl-rir" role="group" aria-label="Reps left after set ' + (i + 1) + ' of ' + esc(e.name) + '"><span>Reps left?</span>' + [0, 1, 2, 3, 4, 5].map(function (n) { return '<button type="button" class="hl-rir-btn" data-action="set-rir" data-rir="' + n + '" ' + a + ' aria-label="' + (n === 5 ? '5 or more' : n) + ' reps left">' + (n === 5 ? '5+' : n) + '</button>'; }).join('') + '<button type="button" class="hl-link hl-rir-skip" data-action="skip-rir" ' + a + '>Skip</button><small>Same as RPE: 2 left = RPE 8. Fill RPE instead and this is not asked.</small></div></td></tr>';
  }
  function suggestionRow(e, rows, j) {
    var y = rows[j], g = y && y.suggestion; if (!g || g.status !== 'pending' || y.done) return '';
    var a = 'data-eid="' + esc(e.id) + '" data-si="' + j + '" data-sid="' + esc(y.id) + '"', same = Math.abs(num(y.weight) - num(g.weight)) < 0.01 && num(y.reps) === num(g.reps);
    var step = g.basis && g.basis.step ? '<label class="hl-step">Step <select class="hl-select" data-step-for="' + esc(e.id) + '" data-si="' + j + '" data-sid="' + esc(y.id) + '" aria-label="Weight step for ' + esc(e.name) + '">' + [1, 1.25, 2, 2.5, 5, 10].map(function (v) { return '<option value="' + v + '"' + (v === g.basis.step ? ' selected' : '') + '>' + v + ' kg</option>'; }).join('') + '</select></label>' : '';
    return '<tr class="hl-sug-row"><td colspan="9"><div class="hl-sug" data-suggestion="' + esc(e.id) + '-' + j + '"><div><span class="dash-kicker">Set ' + (j + 1) + ', suggested</span><b>' + (num(g.weight) > 0 ? fmtKg(g.weight) + ' × ' + g.reps : g.reps + ' reps') + (g.lowerBound ? ' (at least)' : '') + '</b><small>' + esc(g.reason) + '</small></div><div class="hl-sug-actions">' + (same ? '<button type="button" class="hl-btn" data-action="sug-dismiss" ' + a + '>OK</button>' : '<button type="button" class="hl-btn primary" data-action="sug-accept" ' + a + '>Use it</button><button type="button" class="hl-btn" data-action="sug-dismiss" ' + a + '>Keep mine</button>') + step + '</div></div></td></tr>';
  }

  /* ---------- Build split generator ---------- */
  var SPLITS = {
    3: [['Full body A', 'fullA'], ['Full body B', 'fullB'], ['Full body C', 'fullC']],
    4: [['Upper A', 'upperA'], ['Lower A', 'lowerA'], ['Upper B', 'upperB'], ['Lower B', 'lowerB']],
    5: [['Upper', 'upperA'], ['Lower', 'lowerA'], ['Push', 'push'], ['Pull', 'pull'], ['Legs', 'legs']],
    6: [['Push A', 'push'], ['Pull A', 'pull'], ['Legs A', 'legs'], ['Push B', 'pushB'], ['Pull B', 'pullB'], ['Legs B', 'legsB']]
  };
  var SPLIT_DAYS = { 3: ['Monday', 'Wednesday', 'Friday'], 4: ['Monday', 'Tuesday', 'Thursday', 'Friday'], 5: ['Monday', 'Tuesday', 'Wednesday', 'Friday', 'Saturday'], 6: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] };
  var POOLS = {
    fullA: ['Barbell Back Squat', 'Barbell Bench Press', 'Seated Cable Row', 'Romanian Deadlift', 'Dumbbell Lateral Raise', 'Dumbbell Curl', 'Plank'],
    fullB: ['Conventional Deadlift', 'Standing Barbell Overhead Press', 'Lat Pulldown', 'Bulgarian Split Squat', 'Incline Dumbbell Press', 'Lying Leg Curl', 'Hanging Knee Raise'],
    fullC: ['Front Squat', 'Incline Barbell Bench Press', 'One-Arm Dumbbell Row', 'Barbell Hip Thrust', 'Face Pull', 'Triceps Pushdown', 'Standing Calf Raise'],
    upperA: ['Barbell Bench Press', 'Barbell Row', 'Standing Barbell Overhead Press', 'Lat Pulldown', 'Dumbbell Lateral Raise', 'EZ-Bar Curl', 'Triceps Pushdown'],
    lowerA: ['Barbell Back Squat', 'Romanian Deadlift', 'Leg Press', 'Lying Leg Curl', 'Standing Calf Raise', 'Leg Extension', 'Plank'],
    upperB: ['Incline Dumbbell Press', 'Pull-up', 'Seated Dumbbell Shoulder Press', 'Seated Cable Row', 'Standing Cable Fly', 'Hammer Curl', 'Overhead Cable Triceps Extension'],
    lowerB: ['Conventional Deadlift', 'Front Squat', 'Bulgarian Split Squat', 'Seated Leg Curl', 'Barbell Hip Thrust', 'Seated Calf Raise', 'Hanging Leg Raise'],
    push: ['Barbell Bench Press', 'Standing Barbell Overhead Press', 'Incline Dumbbell Press', 'Dumbbell Lateral Raise', 'Triceps Pushdown', 'Standing Cable Fly', 'Overhead Cable Triceps Extension'],
    pull: ['Pull-up', 'Barbell Row', 'Lat Pulldown', 'Seated Cable Row', 'Face Pull', 'EZ-Bar Curl', 'Hammer Curl'],
    legs: ['Barbell Back Squat', 'Romanian Deadlift', 'Leg Press', 'Lying Leg Curl', 'Leg Extension', 'Standing Calf Raise', 'Hanging Leg Raise'],
    pushB: ['Incline Barbell Bench Press', 'Seated Dumbbell Shoulder Press', 'Machine Chest Press', 'Cable Lateral Raise', 'Rope Triceps Pushdown', 'Pec Deck Fly', 'Dumbbell Overhead Triceps Extension'],
    pullB: ['Chin-up', 'Chest-Supported Dumbbell Row', 'Single-Arm Lat Pulldown', 'Reverse Pec Deck', 'Barbell Shrug', 'Incline Dumbbell Curl', 'Hammer Curl'],
    legsB: ['Conventional Deadlift', 'Hack Squat', 'Walking Lunge', 'Seated Leg Curl', 'Barbell Hip Thrust', 'Seated Calf Raise', 'Cable Crunch']
  };
  // Gym movement -> [home gym (dumbbells, bench, pull-up bar), bodyweight]
  var SUBS = {
    'Barbell Back Squat': ['Goblet Squat', 'Bodyweight Squat'], 'Front Squat': ['Goblet Squat', 'Bodyweight Squat'], 'Hack Squat': ['Dumbbell Squat', 'Bodyweight Squat'], 'Leg Press': ['Dumbbell Split Squat', 'Bodyweight Reverse Lunge'],
    'Barbell Bench Press': ['Flat Dumbbell Press', 'Push-up'], 'Incline Barbell Bench Press': ['Incline Dumbbell Press', 'Decline Push-up'], 'Incline Dumbbell Press': ['Incline Dumbbell Press', 'Decline Push-up'], 'Machine Chest Press': ['Dumbbell Floor Press', 'Wide Push-up'],
    'Seated Cable Row': ['One-Arm Dumbbell Row', 'Inverted Row'], 'Barbell Row': ['Dumbbell Row', 'Inverted Row'], 'One-Arm Dumbbell Row': ['One-Arm Dumbbell Row', 'Inverted Row'], 'Chest-Supported Dumbbell Row': ['Chest-Supported Dumbbell Row', 'Inverted Row'],
    'Romanian Deadlift': ['Dumbbell Romanian Deadlift', 'Single-Leg Romanian Deadlift'], 'Conventional Deadlift': ['Dumbbell Romanian Deadlift', 'Single-Leg Romanian Deadlift'],
    'Standing Barbell Overhead Press': ['Seated Dumbbell Shoulder Press', 'Pike Push-up'], 'Seated Dumbbell Shoulder Press': ['Seated Dumbbell Shoulder Press', 'Pike Push-up'],
    'Lat Pulldown': ['Pull-up', 'Inverted Row'], 'Single-Arm Lat Pulldown': ['Chin-up', 'Inverted Row'], 'Pull-up': ['Pull-up', 'Inverted Row'], 'Chin-up': ['Chin-up', 'Inverted Row'],
    'Dumbbell Lateral Raise': ['Dumbbell Lateral Raise', 'Prone Y Raise'], 'Cable Lateral Raise': ['Dumbbell Lateral Raise', 'Prone Y Raise'], 'Face Pull': ['Dumbbell Rear-Delt Fly', 'Prone T Raise'], 'Reverse Pec Deck': ['Dumbbell Rear-Delt Fly', 'Prone T Raise'],
    'Dumbbell Curl': ['Dumbbell Curl', 'Inverted Row'], 'EZ-Bar Curl': ['Dumbbell Curl', 'Chin-up'], 'Hammer Curl': ['Hammer Curl', 'Towel Grip Hang'], 'Incline Dumbbell Curl': ['Incline Dumbbell Curl', 'Chin-up'],
    'Triceps Pushdown': ['Dumbbell Overhead Triceps Extension', 'Diamond Push-up'], 'Rope Triceps Pushdown': ['Dumbbell Triceps Kickback', 'Bench Dip'], 'Overhead Cable Triceps Extension': ['Dumbbell Overhead Triceps Extension', 'Bench Dip'], 'Dumbbell Overhead Triceps Extension': ['Dumbbell Overhead Triceps Extension', 'Bench Dip'],
    'Standing Cable Fly': ['Dumbbell Fly', 'Wide Push-up'], 'Pec Deck Fly': ['Dumbbell Fly', 'Archer Push-up'],
    'Bulgarian Split Squat': ['Bulgarian Split Squat', 'Bulgarian Split Squat'], 'Walking Lunge': ['Dumbbell Lunge', 'Reverse Lunge'], 'Leg Extension': ['Goblet Squat', 'Wall Sit'],
    'Lying Leg Curl': ['Slider Leg Curl', 'Slider Leg Curl'], 'Seated Leg Curl': ['Stability-Ball Leg Curl', 'Glute Bridge March'],
    'Barbell Hip Thrust': ['Dumbbell Hip Thrust', 'Single-Leg Glute Bridge'], 'Barbell Shrug': ['Dumbbell Shrug', 'Scapular Push-up'],
    'Standing Calf Raise': ['Single-Leg Calf Raise', 'Single-Leg Calf Raise'], 'Seated Calf Raise': ['Single-Leg Calf Raise', 'Single-Leg Calf Raise'],
    'Plank': ['Plank', 'Plank'], 'Hanging Knee Raise': ['Hanging Knee Raise', 'Reverse Crunch'], 'Hanging Leg Raise': ['Hanging Leg Raise', 'Dead Bug'], 'Cable Crunch': ['Weighted Sit-up', 'Hollow-Body Hold']
  };
  function makeSplit(b) {
    var n = Math.max(3, Math.min(6, num(b.days) || 3)), len = num(b.sessionLength) || 60;
    var count = len <= 45 ? 4 : len <= 60 ? 5 : len <= 75 ? 6 : 7;
    var equipIndex = b.equipment === 'Home gym' ? 0 : b.equipment === 'Bodyweight' ? 1 : -1;
    var compoundReps = { recomp: '5-8', gain: '6-10', lose: '6-10', fit: '8-12' }[b.goal] || '6-10';
    var accessoryReps = b.goal === 'fit' ? '10-15' : '10-12';
    var type = b.goal === 'recomp' ? 'Strength' : b.goal === 'fit' ? 'General fitness' : 'Hypertrophy';
    var stamp = Date.now().toString(36);
    return SPLITS[n].map(function (pair, i) {
      var seen = {};
      var names = POOLS[pair[1]].map(function (g) { return equipIndex < 0 ? g : ((SUBS[g] || [g, g])[equipIndex]); })
        .filter(function (x) { if (seen[x]) return false; seen[x] = true; return true; }).slice(0, count);
      return {
        id: 'b-' + stamp + '-' + i, name: pair[0], day: SPLIT_DAYS[n][i], type: type, minutes: len, source: 'build',
        exercises: names.map(function (name, j) {
          var compound = j < 2 || (isCompound(name) && j < 4);
          return { id: 'e-' + stamp + '-' + i + '-' + j, name: name, sets: compound && len >= 60 ? 4 : 3, reps: compound ? compoundReps : accessoryReps, weight: '' };
        })
      };
    });
  }

  /* ================= Motion =================
     One idea: everything moves like a loaded bar. It leaves fast, lands still and never bounces. The look of it is in
     liftly-ui.css; this part only says when. Three rules keep logging fast and the battery safe:
     - the screen is already final (and saved) before anything moves, so no tap ever waits for an animation;
     - things move when you arrive or when their value changed, never because a screen was drawn again;
     - nothing loops, and nothing at all runs when the device asks for reduced motion or the app is in the background. */
  var OUT = 'cubic-bezier(.2,0,0,1)', calmMq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var shown = {}, arriving = false, tabAt = null, seen = null, grown = {}, still = 0;
  function canMove() { return !!(!document.hidden && !(calmMq && calmMq.matches) && Element.prototype.animate); }
  function moves() { return !!(ui.inApp && canMove()); }
  // Arriving on a screen. Called once the screen is drawn. It never measures the page and only touches the few pieces that
  // move, so a slow phone pays nothing extra; on a phone the pieces below the first screenful stay still.
  function arrive(from, to) {
    var host = $('#view-' + to); if (!host || !moves()) return;
    var a = VIEWS.indexOf(from), b = VIEWS.indexOf(to), wide = window.innerWidth > 760, dx = a === b ? 0 : b > a ? 28 : -28; // from the side of the tab you pressed
    var up = function (els, y, ms, gap, wait) { els.forEach(function (el, i) { el.animate([{ transform: 'translateY(' + y + 'px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: ms, easing: OUT, delay: (wait || 0) + Math.min(i, 4) * gap, fill: 'backwards' }); }); };
    host.animate([{ transform: 'translateX(' + dx + 'px)', opacity: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 240, easing: OUT });
    up($$('.td-name,.bd-name span', host), 36, 320, 50);
    up($$('.bd-split li', host), 14, 280, 40);
    if (wide) { $$('.td-three>section,.fh-three>section', host).forEach(function (s, i) { up([].slice.call(s.children), 14, 280, 0, i * 40); }); up($$('.bd-set>*', host), 14, 280, 40); }
    up($$('.fh>.fh-now .liftly-food-remaining', host), 36, 320, 0);
    up($$('.pg-big,.cs-name span', host), 36, 320, 50);
    if (wide) up($$('.pg-lift,.cs-facts li', host), 14, 280, 40, 80);
    grown = {}; still = performance.now() + 580; watch(host);
  }
  /* The week's bars and the lines move when you get to them, each once per visit. */
  function watch(host) {
    if (seen) seen.disconnect(); if (!window.IntersectionObserver || !moves()) return;
    seen = new IntersectionObserver(function (list) { list.forEach(function (x) { if (!x.isIntersecting) return; seen.unobserve(x.target); grown[x.target.dataset.grow] = true; if (moves()) { still = Math.max(still, performance.now() + 500); grow(x.target); } }); });
    var n = {}; $$('.week-strip,.td-spark,.fh-14,.pg-mini,.consistency,.muscle-list,.rs-row,.gc-chart,.cs-bars', host).forEach(function (el) { var c = el.classList[0]; n[c] = (n[c] || 0) + 1; el.dataset.grow = c + n[c]; if (!grown[el.dataset.grow]) seen.observe(el); });
  }
  function grow(el) {
    if (el.matches('.gc-chart,.wc-chart')) wipe(el);
    else if (el.matches('.consistency')) el.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 480, easing: 'steps(12)' }); // one week after the other
    else if (el.matches('.muscle-list')) $$('i', el).forEach(function (s, i) { s.animate([{ transform: 'scaleX(0)' }, { transform: s.style.transform }], { duration: 400, easing: OUT, delay: Math.min(i, 8) * 25, fill: 'backwards' }); });
    else if (el.matches('.td-spark,.pg-mini,.pg-big-line')) {
      $$('svg', el).forEach(function (s) { s.animate([{ clipPath: 'inset(-20% 100% -20% 0)' }, { clipPath: 'inset(-20% -5% -20% 0)' }], { duration: 500, easing: OUT }); });
      $$('i', el).forEach(function (s) { s.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, delay: 400, fill: 'backwards' }); });
    } else $$('.day-cell>span>i,span>i', el).forEach(function (s, i) { s.animate([{ transform: 'scaleY(0)' }, { transform: 'none' }], { duration: 400, easing: OUT, delay: i * 20, fill: 'backwards' }); });
  }
  // One red marker travels between the tabs. The tabs are measured when their size changes, never while you press one.
  function measureTabs() {
    var bar = $('.app-sidebar'); if (!bar || !ui.inApp) return;
    tabAt = {}; $$('.tab[data-view]', bar).forEach(function (t) { if (t.offsetWidth) tabAt[t.dataset.view] = [t.offsetLeft, t.offsetWidth]; });
    markTab();
  }
  function markTab() {
    var bar = $('.app-sidebar'), at = tabAt && tabAt[ui.view]; if (!bar || !at || !ui.inApp) return;
    var m = $('.nav-mark', bar), first = !m;
    if (first) { m = document.createElement('i'); m.className = 'nav-mark'; m.setAttribute('aria-hidden', 'true'); bar.appendChild(m); }
    m.style.transform = 'translateX(' + at[0] + 'px) scaleX(' + at[1] / 100 + ')';
    if (first) requestAnimationFrame(function () { requestAnimationFrame(function () { bar.classList.add('marked'); }); }); // the first time it is simply there
  }
  window.addEventListener('resize', measureTabs);
  if (window.ResizeObserver) { var tabSize = new ResizeObserver(measureTabs); $$('.app-sidebar .tab').forEach(function (t) { tabSize.observe(t); }); } // also when the font arrives late
  // Numbers and bars go from the value last shown to the new one. The text itself is final at once: only a copy drawn over it counts.
  function settle(host) {
    var go = moves(), came = arriving;
    $$('[data-roll]', host).forEach(function (el) {
      var k = el.dataset.roll, to = num(el.dataset.to), from = shown[k]; shown[k] = to;
      if (go && from != null && from !== to) roll(el, from, to);
    });
    $$('[data-bar]', host).forEach(function (el) {
      var k = 'bar:' + el.dataset.bar, to = num(el.dataset.to), from = shown[k]; shown[k] = to;
      if (came) from = el.closest('.muscle-list') ? null : 0; // the set bars wait until you get to them
      if (go && from != null && from !== to) el.animate([{ transform: 'scaleX(' + from + ')' }, { transform: 'scaleX(' + to + ')' }], { duration: 450, easing: OUT, delay: came ? 120 : 0, fill: 'backwards' });
    });
    var pl = $('.plate', host); // one notch for every set logged since you last saw it
    if (pl) {
      var n = num(pl.dataset.of) || 1, d = num(pl.dataset.done), was = shown['plate:' + pl.dataset.w]; shown['plate:' + pl.dataset.w] = d;
      var notch = was != null && was < d ? Math.min(90, (d - was) * 360 / n) : came ? 26 : 0;
      if (go && notch) pl.firstElementChild.animate([{ transform: 'rotate(' + -notch + 'deg)' }, { transform: 'none' }], { duration: 500, easing: OUT });
      var bare = pl.classList.contains('steel'), wasBare = shown.bare; shown.bare = bare; // work gone or back: the plate changes, and turns a quarter into place
      if (go && !came && wasBare != null && wasBare !== bare) { pl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'linear' }); pl.firstElementChild.animate([{ transform: 'rotate(' + (bare ? 60 : -60) + 'deg)' }, { transform: 'none' }], { duration: 500, easing: OUT }); }
      if (go && was != null && was < d) $$('.seg', pl).slice(was, d).forEach(function (s) { s.animate([{ stroke: '#6E070F' }, { stroke: '#F4F1ED' }], { duration: 500, easing: 'ease-out' }); });
    }
    $$('[data-bary]', host).forEach(function (el) { // a standing bar, today's calories in the history
      var k = 'bar:' + el.dataset.bary, to = num(el.dataset.to), from = shown[k]; shown[k] = to;
      if (go && !came && from != null && from !== to && to > 0) el.animate([{ transform: 'scaleY(' + from / to + ')' }, { transform: 'none' }], { duration: 450, easing: OUT });
    });
    var db = $('[data-daybar]', host); // a new meal slides onto the day like a plate onto a bar; the others make room
    if (db) {
      var dk = 'day:' + db.dataset.daybar, old = shown[dk], spots = shown[dk] = {};
      $$('.fh-seg', db).forEach(function (el, i) {
        var at = num(el.dataset.at), w = num(el.dataset.w), was = old && old[el.dataset.seg]; spots[el.dataset.seg] = [at, w];
        if (!go || !(w > 0)) return;
        if (came || (old && !was)) el.animate([{ transform: 'translateX(' + ((100 - at) / w * 100).toFixed(1) + '%)' }, { transform: 'none' }], { duration: 420, easing: OUT, delay: came ? 60 + i * 50 : 0, fill: 'backwards' });
        else if (was && (was[0] !== at || was[1] !== w)) {
          el.animate([{ transform: 'translateX(' + ((was[0] - at) / w * 100).toFixed(1) + '%)' }, { transform: 'none' }], { duration: 420, easing: OUT });
          el.firstElementChild.animate([{ transform: 'scaleX(' + (was[1] / w).toFixed(4) + ')' }, { transform: 'none' }], { duration: 420, easing: OUT });
        }
      });
    }
  }
  function come(el, wait) { if (el && moves()) el.animate([{ transform: 'translateY(12px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 240, easing: OUT, delay: wait || 0, fill: 'backwards' }); }
  /* The weight chart keeps one time axis. Another range pulls that axis in or out from today, the way you slide plates along
     a bar, and a new weigh-in carries the dot to its new height. The new drawing starts exactly on top of the old one. */
  function settleChart(host) {
    var box = $('[data-chart]', host); if (!box) { shown.chart = null; return; }
    var c = box.dataset.chart.split(' ').map(Number), was = shown.chart, now = $('.pg-now', box), y = now ? num(now.dataset.y) : null; shown.chart = { c: c, y: y };
    if (!moves()) return; still = performance.now() + 500;
    if (arriving || !was) {
      $('svg', box).animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 500, easing: OUT, delay: 80, fill: 'backwards' });
      if (now) now.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, delay: 400, fill: 'backwards' });
      return;
    }
    var s = c[0] / was.c[0], k = was.c[2] / c[2], ty = was.c[1] - c[1] * k, tx = c[3] * (1 - s);
    if (s !== 1 || Math.abs(k - 1) > 0.001 || Math.abs(ty) > 0.5) $('g', box).animate([{ transform: 'matrix(' + [s, 0, 0, k, tx, ty].map(function (v) { return v.toFixed(5); }).join(',') + ')' }, { transform: 'matrix(1,0,0,1,0,0)' }], { duration: 480, easing: OUT });
    if (now && was.y != null && was.y !== y) now.animate([{ transform: 'translateY(' + was.y + '%)' }, { transform: 'translateY(' + y + '%)' }], { duration: 480, easing: OUT });
  }
  function wipe(el, ms, wait) { el.animate([{ clipPath: 'inset(-20% 100% -20% 0)' }, { clipPath: 'inset(-20% -5% -20% 0)' }], { duration: ms || 500, easing: OUT, delay: wait || 0, fill: 'backwards' }); }
  // Food's list: a new entry settles into place, and what stood below a removed one closes the gap.
  function settleLog(host, day) {
    var k = 'rows:' + day, old = shown[k], now = shown[k] = {}, go = moves() && !arriving, g = ui.gap; ui.gap = null;
    $$('.meal-row[data-row]', host).forEach(function (r) { now[r.dataset.row] = 1; if (go && old && !old[r.dataset.row]) r.animate([{ transform: 'translateY(-8px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: OUT }); });
    if (go && g) $$('.todays-log .fh-line', host).slice(g.i).forEach(function (el) { el.animate([{ transform: 'translateY(' + g.h + 'px)' }, { transform: 'none' }], { duration: 220, easing: OUT }); });
  }
  function noteGap(m) { var all = $$('.todays-log .fh-line'), i = all.findIndex(function (el) { return el.dataset.row === S.recId(m); }); ui.gap = i >= 0 && moves() ? { i: i, h: all[i].offsetHeight } : null; }
  function showDayBar() { var b = $('[data-daybar]'); if (b && ui.inApp && b.getBoundingClientRect().bottom < 100) window.scrollTo({ top: 0, behavior: 'instant' }); } // saved from further down the page: see it land
  function roll(el, from, to) {
    var dec = num(el.dataset.dec), t0 = 0, last = '';
    var fmt = function (v) { return (el.dataset.sign ? (Number(v.toFixed(dec)) > 0 ? '+' : Number(v.toFixed(dec)) < 0 ? '−' : '±') : '') + Math.abs(v).toLocaleString(undefined, { minimumFractionDigits: dec, maximumFractionDigits: dec }); };
    el.classList.add('rolling');
    (function step(t) {
      if (!el.isConnected) return;
      if (t && !t0) t0 = t;
      var p = t ? Math.min(1, (t - t0) / 450) : 0, v = fmt(from + (to - from) * (1 - Math.pow(1 - p, 4)));
      if (v !== last) { el.dataset.show = v; last = v; }
      if (p < 1) requestAnimationFrame(step); else { el.classList.remove('rolling'); delete el.dataset.show; }
    })(0);
  }
  function leave(el) { // a dialog built for one question: out quickly, and gone for keyboard and screen readers at once
    if (!moves()) { el.remove(); return; }
    el.inert = true; el.classList.add('leaving'); setTimeout(function () { el.remove(); }, 170);
  }
  // A dialog that stays in the page: closed for you at once, out of sight a moment later. Opening it again cancels that.
  function shut(el, done) { if (el.shutTimer) return; if (!moves()) { done(); return; } el.inert = true; el.classList.add('leaving'); el.shutTimer = setTimeout(function () { unshut(el); done(); }, 170); }
  function unshut(el) { clearTimeout(el.shutTimer); el.shutTimer = 0; el.inert = false; el.classList.remove('leaving'); }
  // A dialog gives the keyboard back to the button that opened it, and Tab stays inside it while it is open.
  var backTo = null;
  function remember() { var a = document.activeElement; if (a && a !== document.body && !a.closest('[aria-modal=true]')) backTo = a; }
  function giveBack() { var a = backTo; backTo = null; if (a && a.isConnected && a.focus) try { a.focus({ preventScroll: true }); } catch (_) {} }
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab' || e.defaultPrevented) return;
    var open = $$('[aria-modal=true]').filter(function (d) { return d.offsetParent !== null && !d.closest('[inert]'); }), dlg = open[open.length - 1]; if (!dlg) return;
    var f = $$('button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex="0"]', dlg).filter(function (x) { return x.offsetParent !== null && !(x.type === 'radio' && !x.checked && x.form && x.form.querySelector('input[name="' + x.name + '"]:checked')); });
    if (!f.length) return;
    var at = document.activeElement, first = f[0], last = f[f.length - 1];
    if (!dlg.contains(at)) { e.preventDefault(); first.focus(); } else if (e.shiftKey && at === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
  });
  function once(el, name, ms) { if (el && moves()) { el.classList.remove(name); el.classList.add(name); setTimeout(function () { el.classList.remove(name); }, ms || 400); } }
  function landed(sid) { // a finished set: it is already saved and drawn; now the tick draws itself and the rest timer fills
    var host = $('#view-training'); if (!host || !moves()) return;
    $$('.hl-check.done[data-sid="' + sid + '"], .fx-set.done[data-sid="' + sid + '"]', host).forEach(function (b) { once(b, 'ticked', 320); });
    once($('.fx-card', host), 'landed', 340); once($('.hl-rest.on', host), 'begin', 420);
  }

  /* ================= Rendering ================= */
  function render() {
    ui.day = today();
    var a = $('#user-avatar'); if (a) a.textContent = String(app.name || 'A').trim().slice(0, 1).toUpperCase() || 'A';
    var d = $('#app-date'); if (d) d.textContent = 'TODAY · ' + weekdayName().toUpperCase();
    var sub = $('#app-sub'); if (sub) { var bi = R.blockInfo(app.goal, research.blockStart); sub.textContent = bi.type + ' block · wk ' + bi.week + '/4' + (bi.deload ? ' · deload' : '') + ' · readiness ' + app.readiness + readinessNote(); }
    settleVacation(); if (oldSwaps()) save();
    if (ui.view !== 'training') { document.body.classList.remove('fx-on'); if (document.body.classList.contains('sg-on')) liveGone(); }
    if (refreshProposals()) save();
    if (ui.view === 'today') renderToday();
    else if (ui.view === 'build') renderBuild();
    else if (ui.view === 'training') renderTraining();
    else if (ui.view === 'fuel') { renderFuel(); renderPast(); }
    else if (ui.view === 'progress') renderProgress();
    else if (ui.view === 'coach') renderCoach();
    refreshAccount();
  }
  /* ---------- Routing: each area is its own screen at #/today, #/build, #/training, #/fuel, #/progress, #/coach ---------- */
  var VIEWS = ['today', 'build', 'training', 'fuel', 'progress', 'coach'];
  var VIEW_TITLES = { today: 'Today', build: 'Build', training: 'Training', fuel: 'Food & fuel', progress: 'Progress', coach: 'Coach' };
  var LANDING_TITLE = document.title;
  function routeFromHash() {
    var h = location.hash || '', m = /^#\/([a-z]+)/.exec(h);
    if (m && VIEWS.indexOf(m[1]) >= 0) return m[1];
    if (h === '#trainer') return 'today';
    return null;
  }
  // opts.stay: switch the view without opening the full-screen app (landing-page preview).
  // opts.replace: rewrite the address instead of adding a history entry.
  function setView(v, opts) {
    opts = opts || {};
    if (VIEWS.indexOf(v) < 0) v = 'today';
    var changed = ui.view !== v || !ui.inApp;
    if (changed) { closePast(); closeStory(); ui.foodDay = null; ui.added = null; ui.muscle = ui.tower = 0; ui.bodyDay = ''; if (!ui.parse.text && !ui.parse.items.length && !ui.parse.busy) ui.parse.slot = currentSlot(); } // Food always opens on today, at the current meal
    var from = ui.inApp ? ui.view : v;
    ui.view = v; if ($('.app-main')) $('.app-main').dataset.view = v;
    $$('.tab[data-view]').forEach(function (b) { var on = b.dataset.view === v; b.classList.toggle('active', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); b.removeAttribute('aria-selected'); });
    $$('.app-main .view').forEach(function (el) { var on = el.id === 'view-' + v; el.classList.toggle('active', on); el.hidden = !on; });
    if (!opts.stay) {
      ui.inApp = true; ui.landingChosen = false;
      document.documentElement.classList.add('in-app');
      document.title = VIEW_TITLES[v] + ' · Liftly';
      var h = '#/' + v;
      if (location.hash !== h) { try { history[opts.replace ? 'replaceState' : 'pushState'](null, '', location.pathname + location.search + h); } catch (_) { location.hash = h; } }
    }
    arriving = changed && !opts.stay;
    try { render(); } finally { arriving = false; }
    if (!opts.stay) { markTab(); if (changed) arrive(from, v); }
    if (!opts.stay && changed) window.scrollTo(0, 0);
  }
  function leaveApp() {
    if (!ui.inApp) return;
    closeStory(); ui.inApp = false; ui.landingChosen = true;
    document.documentElement.classList.remove('in-app');
    document.title = LANDING_TITLE;
  }
  function onRoute() {
    var v = routeFromHash();
    if (v) { if (v !== ui.view || !ui.inApp) setView(v, { replace: true }); }
    else leaveApp();
  }
  window.addEventListener('popstate', onRoute);
  window.addEventListener('hashchange', onRoute);

  var READY_TEXT = { 'Low energy': 'Rep targets are set about 2.5% lighter.', 'Ready': 'Rep targets use your normal strength.', 'Feeling great': 'Rep targets are set about 2.5% heavier.' };
  // The choice stays in force until you change it, so say so when it was not made today.
  function readinessNote() { var d = readinessDay(); return d === today() ? '' : d ? ' (from ' + fmtDate(d) + ')' : ' (not set today)'; } // shown beside the value; never changes it
  function readinessBlock() {
    var day = readinessDay(), fresh = day === today(), v = app.readiness || 'Ready';
    var note = fresh ? READY_TEXT[v] || '' : v === 'Ready' ? 'Not checked in today. ' + READY_TEXT.Ready : 'Still using “' + v + '”' + (day ? ' from ' + fmtDate(day) : '') + '. Tap to update it for today.';
    return '<div class="liftly-readiness' + (fresh ? '' : ' stale') + '"><span id="ready-q">How do you feel today?</span><div class="ready-opts" role="group" aria-labelledby="ready-q">' + ['Low energy', 'Ready', 'Feeling great'].map(function (r) {
      return '<button type="button" data-action="readiness" data-value="' + r + '" class="' + (v === r ? 'selected' : '') + '" aria-pressed="' + (v === r) + '">' + r + '</button>';
    }).join('') + '</div><p>' + esc(note) + '</p></div>';
  }
  /* How you feel, as a heart: your answer fills it and sets how fast it beats (your answer, not your real pulse), and the list
     beside it shows what that does to today's rep targets. Not asked yet today: an empty heart. */
  var HEART = { 'Low energy': { word: 'Low', full: 0.3, every: 1.35 }, 'Ready': { word: 'Ready', full: 0.64, every: 1.05 }, 'Feeling great': { word: 'Great', full: 1, every: 0.8 } };
  function heartScene() { var h = HEART[app.readiness] || HEART.Ready, fresh = readinessDay() === today(); return { kind: 'heart', full: fresh ? h.full : 0, every: fresh ? h.every : 1.35 }; }
  function feelBand(t, both) {
    var day = readinessDay(), fresh = day === today(), v = app.readiness || 'Ready', w = t.w && t.w.exercises.length ? t.w : null, now = ['going', 'today', 'left'].indexOf(t.kind) >= 0;
    var note = fresh ? '<b>' + (HEART[v] || HEART.Ready).word + '</b><span>for ' + (w && now ? esc(w.name) + ' today' : 'today') + '<small>' + (READY_TEXT[v] || '') + '</small></span>' :
      '<span>' + (v === 'Ready' ? 'Not checked in today<small>' + READY_TEXT.Ready + '</small>' : 'Still using “' + esc(v) + '”' + (day ? ' from ' + esc(fmtDate(day)) : '') + '<small>Tap to update it for today.</small>') + '</span>';
    var ask = '<div class="ready-opts" role="group" aria-labelledby="ready-q">' + ['Low energy', 'Ready', 'Feeling great'].map(function (r) {
      return '<button type="button" data-action="readiness" data-value="' + r + '" class="' + (v === r ? 'selected' : '') + '" aria-pressed="' + (v === r) + '">' + r + '</button>';
    }).join('') + '</div>';
    return '<section class="dt-band td-feel' + (w ? '' : ' one') + '">' + dotPane('heart', '<div class="dt-top"><h4 id="ready-q">How do you feel today?</h4></div>', note, 'Turn the heart', ask, 'liftly-readiness' + (fresh ? '' : ' stale')) +
      (w ? '<div class="dt-list"><h4>' + (now ? esc(w.name) + ' today' : 'Next: ' + esc(w.name)) + '</h4>' + liftTiles(w) + (both.length ? '<p class="td-both">Also trained since yesterday: <b>' + esc(both.join(', ')) + '</b>.</p>' : '') + '</div>' : '') + '</section>';
  }
  function latestWeight() {
    var dated = R.datedWeights(app.weights);
    if (dated.length) return dated[dated.length - 1];
    var last = app.weights[app.weights.length - 1];
    return last ? { kg: num(last.kg), date: last.date } : null;
  }

  /* ---------- Today ----------
     The workout first, on its plate; then food, weight and the week; then each exercise; then how you feel, steps and
     records. Only one button is solid red: the next thing to do. */
  function recentPrCard() {
    var from = daysAgoKey(13), prs = prRecords().prs.filter(function (p) { var k = R.dateKey(p.date); return k && k >= from; });
    if (!prs.length) return '';
    var top = prs[0], line = function (p) { return esc(kgTxt(p.weight) + ' × ' + p.reps + ' · e1RM ' + kgTxt(p.e1rm)); };
    return '<section class="today-prs"><details><summary><span class="td-top"><span class="dash-kicker">Newest record</span><b class="hl-pr-badge">' + (prs.length === 1 ? '1 PR' : prs.length + ' PRs') + '</b></span><span class="td-rec" aria-hidden="true">' + esc(num(top.weight)) + ' × ' + esc(top.reps) + '</span><span><strong>' + esc(top.exercise) + '</strong><small>' + line(top) + ' · ' + esc(shortDate(top.date)) + '</small></span></summary><ul class="pr-list">' +
      prs.slice(0, 6).map(function (p) { return '<li><span><strong>' + esc(p.exercise) + '</strong> ' + line(p) + '<small>' + prLabel(p.types) + ' · ' + esc(shortDate(p.date) + ' · ' + prDetail(p)) + '</small></span></li>'; }).join('') +
      '</ul><button class="text-link" type="button" data-go="progress">' + (prs.length > 6 ? (prs.length - 6) + ' more, and all records' : 'All records') + '</button></details></section>';
  }
  function sessionRows(w) { var ss = logger.sessions[w.id]; return function (e) { return ss && ss.sets && ss.sets[e.id] || []; }; }
  function setsDone(w) { var rows = sessionRows(w); return w.exercises.reduce(function (n, e) { return n + rows(e).filter(function (x) { return x.done; }).length; }, 0); }
  function setsPlanned(w) { var rows = sessionRows(w); return w.exercises.reduce(function (n, e) { return n + (rows(e).length || Math.max(1, e.sets || 3)); }, 0); }
  // What Today should put first: a workout under way, today's planned one, then what comes next.
  function todaySession() {
    var open = logger.workouts.filter(setsDone).sort(function (a, b) { return num((logger.sessions[b.id] || {}).startedAt) - num((logger.sessions[a.id] || {}).startedAt); })[0];
    var started = open && num(logger.sessions[open.id].startedAt);
    if (open && (!started || Date.now() - started < 18 * 36e5)) return { kind: 'going', w: open };
    if (vacationState().active) return { kind: 'away' };
    var finished = logger.history.filter(function (h) { return R.dateKey(h.date) === today(); }), next = weekStatus().next, planned = todaysWorkout();
    if (planned && !finished.some(function (h) { return h.workoutId === planned.id || h.name === planned.name; })) return { kind: 'today', w: planned };
    if (open) return { kind: 'left', w: open, since: R.localDay(new Date(started)) };
    if (finished.length) return { kind: 'done', h: finished[0], w: next };
    if (next) return { kind: 'next', w: next };
    return activeWorkout() ? { kind: 'any', w: activeWorkout() } : { kind: 'none' };
  }
  function whenDay(w) { return !w.day ? '' : w.day === weekdayName() ? 'today' : w.day === weekdayName(new Date(Date.now() + 864e5)) ? 'tomorrow' : w.day; }
  // Muscles in this workout that were also trained today or yesterday: a fact to weigh against how you feel.
  function recentlyTrained(w) {
    var from = daysAgoKey(1), hit = {}, mine = {};
    w.exercises.forEach(function (e) { mine[group(e.name)] = 1; });
    logger.history.some(function (h) { var k = R.dateKey(h.date); if (k && k < from) return true; (h.exercises || []).forEach(function (e) { var g = group(e.name); if (mine[g] && workingSets(e).length) hit[g] = 1; }); return false; });
    return Object.keys(hit);
  }
  /* The plate is the workout: one segment for each set. Red when there is work on it, bare steel when nothing is loaded
     (a vacation, no plan yet). Each drawing gets its own ids, because two plates can be on one page. */
  var plateNo = 0, STEEL = { '#A60B16': '#2B2B30', '#DB101E': '#3A3A41', '#C20D1A': '#313137', '#7C0710': '#1F1F23', '#3D0408': '#121214', '#FF6A72': '#B9B9C2', '#9A0A14': '#29292E', '#62050C': '#18181B', '#6E070F': '#19191C' };
  function plateHtml(w, done, all, steel) {
    var id = 'plate-' + (++plateNo), n = Math.max(1, Math.min(48, all || 1)), T = Math.PI * 2 / n, gap = Math.min(0.035, T * 0.12), at = function (a) { return (460 * Math.sin(a)).toFixed(1) + ' ' + (-460 * Math.cos(a)).toFixed(1); }, seg = '';
    for (var i = 0; i < n; i++) seg += '<path class="seg" d="M' + at(i * T + gap) + 'A460 460 0 ' + (T > Math.PI ? 1 : 0) + ' 1 ' + at((i + 1) * T - gap) + '" stroke="' + (i < done ? '#F4F1ED' : '#6E070F') + '"/>';
    var out = '<div class="plate' + (steel ? ' steel' : '') + '" aria-hidden="true" data-w="' + esc(w ? w.id : '') + '" data-done="' + Math.min(n, done) + '" data-of="' + n + '"><svg viewBox="-500 -500 1000 1000"><defs><radialGradient id="' + id + 'red"><stop offset=".3" stop-color="#A60B16"/><stop offset=".72" stop-color="#DB101E"/><stop offset=".9" stop-color="#C20D1A"/><stop offset="1" stop-color="#7C0710"/></radialGradient><path id="' + id + 'top" d="M-352 0A352 352 0 0 1 352 0"/><path id="' + id + 'low" d="M-424 0A424 424 0 0 0 424 0"/></defs><circle r="498" fill="#3D0408"/><circle r="490" fill="url(#' + id + 'red)"/><circle r="432" fill="none" stroke="#7C0710" stroke-width="5"/><circle r="428" fill="none" stroke="#FF6A72" stroke-opacity=".35" stroke-width="2"/><circle r="308" fill="#9A0A14"/><circle r="308" fill="none" stroke="#62050C" stroke-width="6"/><circle r="302" fill="none" stroke="#FF6A72" stroke-opacity=".28" stroke-width="2"/><g fill="none" stroke-width="26">' + seg + '</g><g class="plate-name" fill="#F4F1ED" text-anchor="middle"><text font-size="98"><textPath href="#' + id + 'top" startOffset="50%">LIFTLY</textPath></text><text font-size="82"><textPath href="#' + id + 'low" startOffset="50%">25 KG</textPath></text></g></svg><i class="hub"></i></div>';
    return steel ? out.replace(/#[0-9A-F]{6}/g, function (c) { return STEEL[c] || c; }) : out;
  }
  function minutesText(m) { return 'about ' + num(m) + ' min'; }
  var SETUP_ACT = '<button class="button lime td-go" type="button" data-go="build">Set up Build</button><button class="button ghost td-go" type="button" data-action="new-workout">Create a workout</button>';
  function heroHtml(o) { // kind, title, act and facts; kicker, top, w, done, all, steel and quiet when they apply
    var words = String(o.title).split(/\s+/), long = words.reduce(function (n, x) { return Math.max(n, x.split('').reduce(function (k, c) { return k + (/[mw]/i.test(c) ? 0.69 : /[i1.,'!|-]/i.test(c) ? 0.3 : 0.5); }, 0)); }, 2.3); // widest word, in letter heights
    return '<section class="today-session-card is-' + o.kind + (o.quiet ? ' quiet' : '') + '">' + plateHtml(o.w, o.done || 0, o.all, o.steel) + (o.top || '') + (o.kicker ? '<span class="dash-kicker">' + esc(o.kicker) + '</span>' : '') +
      '<h4 class="td-name" style="--long:' + long.toFixed(2) + ';--fit:' + (o.title.length > 26 ? 0.5 : o.title.length > 16 ? 0.72 : 1) + '">' + esc(o.title) + '</h4><div class="td-act">' + o.act + '<p>' + o.facts + '</p></div></section>';
  }
  function heroCard(t, solid, top) {
    var w = t.w, open = function (label) { return '<button class="button ' + (solid ? 'lime' : 'ghost') + ' td-go" type="button" data-action="open-workout" data-id="' + esc(w.id) + '">' + label + '</button>'; };
    var out = function (kicker, title, act, facts, done, all) { return heroHtml({ kind: t.kind, title: title, act: act, facts: facts, kicker: kicker, top: top, w: w || (t.h && { id: 'h' }), done: done, all: all, quiet: !solid }); };
    if (t.kind === 'none') return heroHtml({ kind: 'none', title: 'Build your week', kicker: logger.history.length ? 'No workouts planned' : 'Welcome to Liftly', top: top, act: SETUP_ACT, facts: 'A few answers give you a weekly split and your targets.', all: 1, steel: true });
    if (t.kind === 'away') { var v = vacationState(); return heroHtml({ kind: 'away', title: v.until ? 'Back on ' + new Date(v.until + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'long' }) : 'Vacation', kicker: 'Vacation, day ' + v.days, top: top, act: '<button class="button ghost td-go" type="button" data-action="vac-end">End vacation now</button>', facts: 'Training is paused and missed sessions don’t count. Log food and weight if you like.', all: 1, steel: true, quiet: true }); }
    if (t.kind === 'done') {
      var h = t.h, prs = prRecords().prs.filter(function (p) { return p.date === h.date; }).length, sets = Math.max(1, num(h.sets));
      return out('Done today', h.name, '<button class="button ghost td-go" type="button" data-go="progress">See your progress</button>', '<b>' + num(h.sets) + ' sets, ' + num(h.volume).toLocaleString() + ' kg' + (num(h.duration) ? ', ' + Math.max(1, Math.round(num(h.duration) / 60)) + ' min' : '') + (prs ? ', ' + prs + ' PR' + (prs === 1 ? '' : 's') : '') + '</b><br>' + (w ? 'Next: ' + esc(w.name) + (whenDay(w) ? ', ' + esc(whenDay(w)) : '') : 'All planned workouts are done this week.'), sets, sets);
    }
    var done = setsDone(w), all = setsPlanned(w), going = t.kind === 'going' || t.kind === 'left', n = w.exercises.length;
    var kicker = t.kind === 'going' ? 'In progress' : t.kind === 'left' ? 'Unfinished · started ' + fmtDate(t.since) : t.kind === 'today' ? 'Today’s workout' : t.kind === 'next' ? 'Rest day · next' + (whenDay(w) ? ' ' + whenDay(w) : '') : 'Ready when you are';
    return out(kicker, w.name, open(going ? 'Continue workout' : solid ? 'Start workout' : 'Start it now'), '<b>' + (going ? done + ' of ' + all + ' sets done' : n + ' exercise' + (n === 1 ? '' : 's') + ', ' + all + ' sets') + '</b>, ' + minutesText(w.minutes), done, all);
  }
  function liftTiles(w) { // every exercise with the weight you will start on and the reps to aim for
    var rows = sessionRows(w), now = false;
    return '<ol class="tm-ex-list td-lifts">' + w.exercises.map(function (e) {
      var r = rows(e), d = r.filter(function (x) { return x.done; }).length, ok = r.length && d === r.length, cur = !ok && !now && setsDone(w) > 0; if (cur) now = true;
      var next = r.find(function (x) { return !x.done; }) || r[r.length - 1], kg = num(next && next.weight) || num(lastWeightFor(e.name)) || num(e.weight), plan = (r.length || e.sets || 3) + ' × ' + e.reps, at = next ? Math.max(0, r.indexOf(next)) : 0;
      var aim = ok || (next && /warm/i.test(next.type || '')) ? 0 : num((setTarget(e, at, kg, 'Normal') || {}).reps);
      return '<li class="' + (ok ? 'done' : cur ? 'cur' : '') + '"><span>' + esc(e.name) + '</span><b>' + (kg ? esc(kg) : '–') + (kg ? '<i class="sr-only"> kg</i>' : '<i class="sr-only">no weight yet</i>') + (aim && kg ? '<i aria-hidden="true">×' + aim + '</i><i class="sr-only">, aim for ' + aim + ' reps</i>' : '') + '</b><small>' + (ok ? 'Done' : d ? d + ' of ' + r.length + ' done' : esc(plan)) + '</small></li>';
    }).join('') + '</ol>';
  }
  function meter(key, share) { share = Math.max(0, Math.min(1, share)); return '<div class="track"><i data-bar="' + key + '" data-to="' + share.toFixed(3) + '" style="transform:scaleX(' + share.toFixed(3) + ')"></i></div>'; }
  function fuelCard(solid) {
    var food = mealTotals(todayMeals()), t = targets(), n = todayMeals().length;
    var big = function (key, left, unit, eaten, target) {
      return '<div class="td-read"><strong data-roll="' + key + '" data-to="' + Math.round(left) + '">' + Math.abs(Math.round(left)).toLocaleString() + '<i>' + unit + (left < 0 ? ' over' : '') + '</i></strong>' + meter(key, eaten / Math.max(1, target)) + '<small>' + Math.round(eaten).toLocaleString() + ' of ' + target.toLocaleString() + ' ' + unit + '</small></div>';
    };
    return '<section class="today-fuel-card"><div class="td-top"><span class="dash-kicker">' + (t.calories - food.kcal < 0 ? 'Over today' : 'Left to eat') + '</span><button class="button ' + (solid ? 'lime' : 'ghost') + ' small" type="button" data-go="fuel">Log food</button></div><div class="td-reads">' +
      big('kcal-left', t.calories - food.kcal, 'kcal', food.kcal, t.calories) + big('protein-left', t.protein - food.p, 'g protein', food.p, t.protein) + '</div>' +
      '<p class="td-macros">Carbs <b>' + Math.round(food.c) + '</b> of ' + t.carbs + ' g, fat <b>' + Math.round(food.f) + '</b> of ' + t.fat + ' g</p>' +
      '<ul class="td-slots">' + SLOTS.map(function (x) { var k = mealTotals(todayMeals().filter(function (m) { return m.slot === x[0]; })).kcal; return '<li><span>' + x[1] + '</span>' + (k ? '<b>' + Math.round(k).toLocaleString() + '</b>' : '<span>–</span>') + '</li>'; }).join('') + '</ul>' +
      (app.build ? '' : '<p class="td-sub">A placeholder until you set up Build.</p>') + '<button class="text-link" type="button" data-go="fuel">' + (n ? n + ' entr' + (n === 1 ? 'y' : 'ies') : 'Open Food') + '</button></section>';
  }
  function sparkLine(v) {
    if (v.length < 2) return '';
    var lo = Math.min.apply(null, v), hi = Math.max.apply(null, v), sp = hi - lo || 1, y = function (x) { return 46 - (x - lo) / sp * 38; };
    return '<div class="td-spark" aria-hidden="true"><svg viewBox="0 0 300 54" preserveAspectRatio="none"><polyline points="' + v.map(function (x, i) { return (i * 300 / (v.length - 1)).toFixed(1) + ',' + y(x).toFixed(1); }).join(' ') + '"/></svg><i style="top:' + (y(v[v.length - 1]) / 54 * 100).toFixed(1) + '%"></i></div>';
  }
  function weightCard() {
    var lw = latestWeight(), a = bwAnalysis(), mine = app.weights.filter(function (x) { return R.dateKey(x.date) === today(); }).slice(-1)[0], due = !mine, early = new Date().getHours() < 12;
    return '<section class="today-weight-card' + (due ? ' due' : '') + (lw ? '' : ' first') + '"><div class="td-top"><span class="dash-kicker">' + (due && early ? 'Morning weigh-in' : 'Bodyweight') + '</span><button class="text-link" type="button" data-go="progress">Trend</button></div>' +
      '<div class="weight-current' + (lw ? '' : ' none') + '"><strong' + (lw ? ' data-roll="weight" data-dec="1" data-to="' + num(lw.kg).toFixed(1) + '"' : '') + '>' + (lw ? num(lw.kg).toFixed(1) + '<i>kg</i>' : '–') + '</strong><span>' + (mine ? 'today' + (mine.at ? ' at ' + esc(mine.at) : '') : lw ? 'last weigh-in ' + esc(fmtDate(lw.date)) : 'no weigh-in yet') + '</span></div>' + sparkLine(a.days.slice(-14).map(function (d) { return d.kg; })) +
      '<p class="td-sub">' + (a.avg7.kg != null ? '7-day average <b>' + a.avg7.kg.toFixed(1) + ' kg</b>' + (a.rate ? ' · <b>' + signed(a.rate.kgWeek, 2) + '</b> kg a week' : '') : 'Weigh in on most mornings to see your average and trend.') + '</p>' +
      '<form class="quick-weight-form" data-form="weight"><input name="weight" type="number" inputmode="decimal" min="30" max="300" step="0.1" placeholder="' + (!lw ? '0.0' : mine ? 'Weigh in again' : 'Weight in kg') + '" aria-label="Bodyweight in kilograms" required><button class="button ghost" type="submit">Log</button></form>' +
      (due ? '<p class="weigh-tip">' + (early ? 'Best after the bathroom, before food or water.' : 'Mornings before food give the steadiest number.') + '</p>' : '') + '</section>';
  }
  /* Steps are the day's running total from a phone or watch: a new reading replaces the day's steps. One record per day with
     a fixed id, so readings from two devices become one (the later). Days logged before this keep their entries, summed. */
  function isSteps(a) { return a.kind === 'steps'; }
  function stepsOn(day) { return app.activities.reduce(function (n, a) { return n + (isSteps(a) && a.date === day ? num(a.value) : 0); }, 0); }
  function setSteps(day, value) {
    app.activities = app.activities.filter(function (a) { return !(isSteps(a) && a.date === day); });
    app.activities.push({ id: 'steps-' + day, kind: 'steps', value: Math.round(value), date: day, updatedAt: new Date().toISOString() });
  }
  function activityCard() {
    var acts = app.activities.filter(function (a) { return a.date === today(); }), sum = function (list, key) { return list.reduce(function (n, a) { return n + num(a[key]); }, 0); };
    var cardio = acts.filter(function (a) { return !isSteps(a); }), steps = stepsOn(today()), mins = sum(cardio, 'value'), kcal = sum(cardio, 'kcal');
    var by = {}; app.activities.forEach(function (a) { if (isSteps(a) && a.date >= daysAgoKey(7) && a.date < today()) by[a.date] = (by[a.date] || 0) + num(a.value); });
    var days = Object.keys(by), avg = days.length ? Math.round(days.reduce(function (n, k) { return n + by[k]; }, 0) / days.length) : 0;
    return '<section class="today-activity-card"><div class="td-top"><span class="dash-kicker">Steps today</span><button class="text-link" type="button" data-go="progress">History</button></div>' +
      '<div class="weight-current"><strong>' + (steps ? steps.toLocaleString() : '–') + '</strong></div>' +
      '<p class="td-sub">' + (mins ? '<b>' + mins + ' min</b> cardio' + (kcal ? ', ' + kcal + ' kcal' : '') + (avg ? ' · ' : '') : '') + (avg ? 'Usual day <b>' + avg.toLocaleString() + '</b> steps' : mins ? '' : 'Enter the total your phone or watch shows.') + '</p>' +
      '<form class="quick-activity-form" data-form="activity"><select name="kind" aria-label="Activity"><option value="steps">Steps</option><option value="cardio">Cardio min</option></select><input name="value" type="number" inputmode="numeric" min="1" max="200000" step="1" placeholder="Amount" aria-label="Amount: steps, or minutes of cardio" required><button class="button ghost" type="submit">Log</button></form>' +
      (steps ? '<p class="weigh-tip">A new steps total replaces this one. Cardio minutes are added.</p>' : '') + '</section>';
  }
  function weekRow() { // a bar for each day, as tall as the workout is long
    var ws = weekStatus(), doneDays = {}, mon = mondayKey(0), away = vacationState().active, longest = 45;
    logger.history.forEach(function (h) { var k = R.dateKey(h.date); if (k && k >= mon) (doneDays[k] = doneDays[k] || []).push(h); });
    var days = DAYS.map(function (day, i) {
      var key = dayStep(mon, i), planned = away ? [] : logger.workouts.filter(function (x) { return x.day === day; }), did = doneDays[key];
      var mins = did ? did.reduce(function (n, h) { return n + (Math.round(num(h.duration) / 60) || 45); }, 0) : planned.reduce(function (n, x) { return n + (num(x.minutes) || 45); }, 0);
      longest = Math.max(longest, mins);
      return { day: day, key: key, planned: planned, did: did, mins: mins };
    });
    var cells = days.map(function (c) {
      var now = c.key === today(), part = now && !c.did && c.planned.length ? setsDone(c.planned[0]) / Math.max(1, setsPlanned(c.planned[0])) : 0;
      var say = c.did ? c.did.map(function (h) { return h.name; }).join(', ') + ', done' : c.planned.length ? c.planned.map(function (x) { return x.name; }).join(', ') + (c.key < today() ? ', not logged' : ', planned') : 'Rest';
      return '<li class="day-cell' + (now ? ' today' : '') + (c.did ? ' done' : c.planned.length ? ' plan' + (c.key < today() ? ' miss' : '') : '') + '" title="' + esc(say) + '"><span aria-hidden="true"><i style="--h:' + (c.mins ? Math.round(24 + 76 * c.mins / longest) : 8) + '">' + (part ? '<u style="height:' + Math.round(part * 100) + '%"></u>' : '') + '</i><b>' + c.day.slice(0, 1) + '</b><small>' + Number(c.key.slice(8)) + '</small></span><span class="sr-only">' + c.day + ': ' + esc(say) + '</span></li>';
    }).join('');
    return '<section class="today-week"><div class="td-top"><span class="dash-kicker">This week</span><button class="text-link" type="button" data-go="training">' + ws.done + (ws.planned ? ' of ' + ws.planned : '') + ' workout' + ((ws.planned || ws.done) === 1 ? '' : 's') + '</button></div><ol class="week-strip' + (away || !logger.workouts.length && !ws.done ? ' flat' : '') + '">' + cells + '</ol>' + (away ? '<p class="td-sub">Nothing planned while you’re away.</p>' : !logger.workouts.length ? '<p class="td-sub">Your training days show here once you have a split.</p>' : '') + '<button class="button ghost small" type="button" data-action="new-workout">Add workout</button></section>';
  }
  function renderToday() {
    var host = $('#view-today'); if (!host) return; var back = dotFocus(host);
    var now = new Date(), hour = now.getHours(), greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening', bi = R.blockInfo(app.goal, research.blockStart);
    var t = todaySession(), first = ['going', 'today', 'left', 'none'].indexOf(t.kind) >= 0, wait = pendingProposals(['maintenance', 'rate']).length; // on a rest day the red button is for food
    var top = '<header class="today-heading"><h3>' + greet + ', ' + esc(app.name || 'Athlete') + '</h3><p>' + esc(now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })) + '</p><small>' + esc(bi.type) + ' block, week ' + bi.week + ' of 4' + (bi.deload ? ', deload' : '') + '</small></header>';
    var both = t.w && ['today', 'next', 'any'].indexOf(t.kind) >= 0 ? recentlyTrained(t.w) : [], vac = vacationCard(t.kind);
    host.innerHTML = '<div class="today-dashboard">' + vac + heroCard(t, first, top) + vacationOffers() +
      (wait ? '<div class="td-notice"><button type="button" class="today-alert" data-go="fuel"><span><b>A target change is waiting for you.</b> Nothing changes unless you accept it.</span></button></div>' : '') +
      '<div class="td-band td-three">' + fuelCard(!first && !pendingProposals(['vacation', 'vacation-end']).length) + weightCard() + weekRow() + '</div>' +
      feelBand(t, both) + '<div class="td-band td-tail">' + activityCard() + recentPrCard() + briefCard() + '</div></div>';
    if (back && $(back, host)) $(back, host).focus({ preventScroll: true });
    settle(host); showDots(host);
  }

  /* ---------- Build ---------- */
  var LOOKS = [
    { id: 'event', label: 'Event ready', note: 'A date to peak for', set: { goal: 'lose', pace: 'aggressive', protein: 'extra', eventEnabled: true } },
    { id: 'lean', label: 'Lean & strong', note: 'Recomposition', set: { goal: 'recomp', pace: 'balanced', protein: 'high' } },
    { id: 'athletic', label: 'Athletic', note: 'Gradual fat loss', set: { goal: 'lose', pace: 'steady', protein: 'high' } },
    { id: 'cut', label: 'Cut', note: 'Fat loss first', set: { goal: 'lose', pace: 'balanced', protein: 'extra' } },
    { id: 'size', label: 'Size', note: 'Muscle gain first', set: { goal: 'gain', pace: 'balanced', protein: 'high' } },
    { id: 'fit', label: 'Get fit', note: 'Build the habit', set: { goal: 'fit', pace: 'steady', protein: 'moderate' } }
  ];
  var OLD_LOOKS = { 'Peak Day': 'event', 'Lean & Toned': 'lean', 'Athletic': 'athletic', 'Shredded': 'cut', 'Bodybuilder': 'size', 'Just Get Fit': 'fit' };
  function opt(value, label, current) { return '<option value="' + esc(value) + '"' + (String(current) === String(value) ? ' selected' : '') + '>' + esc(label) + '</option>'; }
  function optVal(form, k) { var f = form.elements[k]; return f ? String(f.value) : ''; }
  // Short answers as buttons. The real field is the hidden select beside them, so saving works exactly as before.
  function pickRow(name, label, list, current) {
    var on = list.some(function (o) { return String(o[0]) === String(current); }) ? current : list[0][0];
    return '<div class="bd-pick"><p id="pick-' + name + '">' + esc(label) + '</p><div class="bd-opts" role="group" aria-labelledby="pick-' + name + '">' + list.map(function (o) { var y = String(o[0]) === String(on); return '<button type="button" class="' + (y ? 'selected' : '') + '" data-action="build-pick" data-field="' + name + '" data-value="' + esc(o[0]) + '" aria-pressed="' + y + '">' + esc(o[1]) + '</button>'; }).join('') + '</div><select name="' + name + '" hidden>' + list.map(function (o) { return opt(o[0], o[2] || o[1], on); }).join('') + '</select></div>';
  }
  var DAY_WORDS = { 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six' };
  /* The way to your goal weight as a stair, from the weight you started Build with. You stand on the step your weight trend has
     reached, so one heavy morning moves nobody. The dates are the projection of Progress, mark by mark. */
  function farDate(d) { return shortDate(d) + (d > R.localDay(new Date(Date.now() + 320 * 864e5)) ? ' ' + d.slice(0, 4) : ''); } // next year's March says so
  function climbData() {
    var a = bwAnalysis(), goal = num(a.inputs.target), now = a.trendNow != null ? a.trendNow : a.current ? a.current.kg : num(a.currentMeasured), p = a.projection; if (!goal || !now || !a.start) return null;
    var from = a.start.kg, dir = goal < from ? -1 : 1, one = function (v) { return Math.round(v * 10) / 10; }, since = a.start.date, there = p.status === 'reached';
    if ((now - from) * dir < 0) { from = now; since = null; } // further from the goal than at the start: the stair begins where you are
    var total = Math.abs(goal - from), size = [0.1, 0.25, 0.5, 1, 2.5, 5, 10].find(function (s) { return total / s <= 18.001; }) || 20, steps = Math.max(1, Math.ceil(total / size - 1e-6)), gone = Math.min(total, Math.max(0, (now - from) * dir));
    var at = there ? steps : Math.min(steps - 1, Math.floor(gone / size + 1e-6)), rate = p.rates ? p.rates.mid : 0, line = (a.smooth || []).filter(function (x) { return !since || x.date >= since; });
    var every = [0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10, 20].find(function (s) { return s >= size - 1e-9 && total / s <= 6; }) || 50, kgs = [], marks = [], next = true;
    for (var k = dir < 0 ? Math.ceil(from / every - 1e-6) - 1 : Math.floor(from / every + 1e-6) + 1; (goal - k * every) * dir > size * 0.6; k += dir) kgs.push(Math.round(k * every * 100) / 100);
    kgs.concat(goal).forEach(function (kg) {
      var last = kg === goal, step = last ? steps : Math.max(1, Math.floor(Math.abs(kg - from) / size + 1e-6)), done = last ? there : (now - kg) * dir >= 0, hit = done && line.find(function (x) { return (x.kg - kg) * dir >= 0; }), weeks = !done && rate * dir > 0.0001 ? (kg - now) / rate : null;
      if (marks.length && marks[marks.length - 1].step >= step) { if (!last) return; marks.pop(); }
      var d = hit ? hit.date : last && !done && p.central && p.central.date ? p.central.date : weeks != null && weeks <= 104 ? R.localDay(new Date(Date.now() + Math.ceil(weeks * 7) * 864e5)) : '', day = !d ? '' : done ? shortDate(d) : farDate(d);
      marks.push({ id: marks.length + 1, kg: kg, step: step, done: done, label: [one(kg).toLocaleString(), 'kg'], text: done ? (last ? 'Goal reached' : 'Reached') + (day ? ' ' + day : '') : (last ? 'Goal' : next ? 'Next' : day ? 'Around ' + day : 'To come') + (day && (last || next) ? ', around ' + day : '') }); if (!done) next = false;
    });
    marks.forEach(function (m, i) { var a0 = i ? marks[i - 1].kg : from; m.part = Math.max(0, Math.min(1, (now - a0) / (m.kg - a0 || dir))); });
    return { from: one(from), goal: one(goal), now: one(now), dir: dir, steps: steps, at: at, size: size, marks: marks, moved: one(Math.abs(one(now) - one(from))), left: there ? 0 : one(Math.abs(one(goal) - one(now))), since: since, there: there, p: p, pick: marks.find(function (m) { return m.id === ui.mark; }) };
  }
  function climbSay(d) {
    var m = d.pick, kg = function (v) { return v.toLocaleString(); }, way = d.dir < 0 ? 'down' : 'up', c = d.p.central;
    if (m) return '<b>' + m.label[0] + '</b><span>kg. ' + esc(m.text) + '<small>' + (m.done ? kg(Math.round(Math.abs(m.kg - d.from) * 10) / 10) + ' kg ' + way + ' from ' + kg(d.from) : kg(Math.round(Math.abs(m.kg - d.now) * 10) / 10) + ' kg to go') + '</small></span>';
    var when = c === 'beyond' ? ', over 2 years at this pace' : c && c.date ? ', most likely ' + esc(farDate(c.date)) : d.p.status === 'paused' ? '. Weigh in more often for a date' : '. No date at the pace of the last 4 weeks';
    if (d.there) return '<b>' + kg(d.goal) + '</b><span>kg, goal reached<small>Set the next target below when you are ready</small></span>';
    return d.moved ? '<b>' + kg(d.moved) + '</b><span>kg ' + way + (d.since ? ' since ' + esc(shortDate(d.since)) : '') + '<small>' + kg(d.left) + ' kg to go' + when + '</small></span>' : '<b>' + kg(d.left) + '</b><span>kg to go<small>You stand at the start' + when + '</small></span>';
  }
  function climbBand() {
    var d = climbData(); if (!d) return ''; var size = d.size < 1 ? Math.round(d.size * 1000) + ' g' : d.size + ' kg';
    return '<section class="dt-band bd-climb">' + dotPane('climb', '<div class="dt-top"><h4>Your way to ' + d.goal.toLocaleString() + ' kg</h4></div>', climbSay(d), 'Turn the stairs') + '<div class="dt-list"><h4>Step by step</h4><ul class="dt-rows">' + d.marks.map(function (m) {
      return '<li><button type="button" class="muscle-row' + (m.part > 0 ? '' : ' none') + '" data-action="mark" data-mark="' + m.id + '" aria-pressed="' + (d.pick === m) + '" aria-label="' + esc(m.label[0] + ' kg. ' + m.text) + '"><span>' + esc(m.text) + '</span><div><i style="transform:scaleX(' + m.part.toFixed(3) + ')"></i></div><b>' + m.label[0] + '</b></button></li>'; }).join('') +
      '</ul><p class="fh-dim">One step is ' + size + ' of your weight trend, so one heavy morning does not set you back.</p></div></section>';
  }
  function pickMark(id) {
    var band = $('#view-build .bd-climb'), d; ui.mark = ui.mark === id ? 0 : id; if (!band || !(d = climbData())) return;
    $$('[data-mark]', band).forEach(function (b) { b.setAttribute('aria-pressed', Number(b.dataset.mark) === ui.mark); });
    tell($('.dt-say', band), climbSay(d)); drawAgain('climb');
  }
  function renderBuild() {
    var host = $('#view-build'); if (!host) return;
    var was = $('#build-form'), draft = was && was.dataset.dirty && !arriving ? buildFormData(was) : null; // a redraw never loses what you just chose
    var b = draft || app.build || {}, lw = latestWeight(), look = OLD_LOOKS[b.look] || b.look || '', isNew = !app.build, save = isNew ? 'Build my Liftly setup' : 'Save and rebuild my split';
    var name = draft ? draft.name : app.name === 'Athlete' ? '' : app.name;
    var about = '<section class="bd-about"><h4>About you</h4><p>For the starting calorie and macro estimate (adults 18–80).</p><div class="build-fields"><label class="build-field">Your name <small>optional</small><input name="name" maxlength="40" value="' + esc(name) + '" placeholder="Athlete"></label>' +
      '<label class="build-field">Sex <small>for the energy formula</small><select name="sex" required>' + opt('', 'Choose one', b.sex || '') + opt('female', 'Female', b.sex) + opt('male', 'Male', b.sex) + '</select></label>' +
      '<label class="build-field">Age <small>18–80</small><input name="age" type="number" inputmode="numeric" min="18" max="80" value="' + esc(b.age || '') + '" required></label>' +
      '<label class="build-field">Height <small>cm</small><input name="height" type="number" inputmode="decimal" min="130" max="220" step="0.5" value="' + esc(b.height || '') + '" required></label>' +
      '<label class="build-field">Current weight <small>kg</small><input name="weight" type="number" inputmode="decimal" min="35" max="250" step="0.1" value="' + esc(b.weight || (lw && !draft ? lw.kg : '')) + '" required></label>' +
      '<label class="build-field">Typical steps a day<input name="steps" type="number" inputmode="numeric" min="0" max="50000" step="500" value="' + esc(b.steps != null && b.steps !== '' ? b.steps : draft ? '' : 6000) + '"></label>' +
      '<label class="build-field">Lifting experience<select name="experience">' + opt('new', 'New to lifting', b.experience || 'new') + opt('some', 'Under 1 year', b.experience) + opt('regular', '1–3 years', b.experience) + opt('experienced', '3+ years', b.experience) + '</select></label></div></section>';
    host.innerHTML = '<div class="build-page"><form class="build-form' + (isNew ? ' is-new' : '') + '" id="build-form" novalidate' + (draft ? ' data-dirty="1"' : '') + '><div class="bd-top">' +
      '<section class="bd-week"><h3 class="bd-name"><span data-word></span> <span>days</span> <span>a week</span></h3>' + pickRow('days', 'Training days', [3, 4, 5, 6].map(function (n) { return [n, n + ' days']; }), b.days || 3) + '<div class="bd-split"></div>' +
      '<div class="bd-train"><p>Rename sessions, change days and swap exercises in Training.</p><button type="button" class="button ghost small" data-go="training">Open Training</button></div></section>' +
      '<div class="bd-set">' + (isNew ? about : '') +
      pickRow('goal', 'Goal', [['lose', 'Lose fat', 'Lose body fat'], ['recomp', 'Recomp', 'Build strength & recomposition'], ['gain', 'Build muscle'], ['fit', 'Get fitter', 'Get fitter / maintain']], b.goal || 'recomp') +
      pickRow('pace', 'Pace', [['steady', 'Steady'], ['balanced', 'Balanced'], ['aggressive', 'Faster']], b.pace || 'balanced') +
      pickRow('sessionLength', 'Session', [45, 60, 75, 90].map(function (n) { return [n, n + ' min']; }), b.sessionLength || 60) +
      pickRow('equipment', 'Where', ['Full gym', 'Home gym', 'Bodyweight'].map(function (x) { return [x, x]; }), b.equipment || app.equipment || 'Full gym') +
      '<div class="build-results" id="build-result" aria-live="polite"></div>' +
      '<p class="build-error" id="build-error" role="alert"></p><button class="button lime build-submit" type="submit">' + save + '</button><p class="build-save-note">Saving replaces only the workouts Build made. Your own workouts and logged history stay.</p></div></div>' + climbBand() +
      '<div class="bd-more">' + '<section class="bd-start"><h4>Quick start</h4><p>One tap sets goal, pace and protein. Fine-tune anything after.</p><div class="build-looks" role="group" aria-label="Quick start">' + LOOKS.map(function (l) { return '<button type="button" class="build-look' + (look === l.id ? ' selected' : '') + '" data-action="look" data-look="' + l.id + '" aria-pressed="' + (look === l.id) + '"><b>' + esc(l.label) + '</b><small>' + esc(l.note) + '</small></button>'; }).join('') + '</div><input type="hidden" name="look" value="' + esc(look) + '"></section>' +
      (isNew ? '' : about) +
      '<section class="bd-fine"><h4>Fine-tune</h4><p>All optional.</p><div class="build-fields"><label class="build-field">Protein target<select name="protein">' + opt('low', 'Low, 1.2 g per kg', b.protein || 'moderate') + opt('moderate', 'Moderate, 1.5 g per kg', b.protein || 'moderate') + opt('high', 'High, 1.8 g per kg', b.protein || 'moderate') + opt('extra', 'Extra, 2.0 g per kg', b.protein || 'moderate') + '</select></label>' +
      '<label class="build-field">Daily step goal<select name="stepGoal">' + [5000, 7000, 8000, 10000, 12000, 15000].map(function (n) { return opt(n, n.toLocaleString() + ' steps', b.stepGoal || 8000); }).join('') + '</select></label>' +
      '<label class="build-field">Target weight <small>kg</small><input name="targetWeight" type="number" inputmode="decimal" min="35" max="250" step="0.1" placeholder="Optional" value="' + esc(b.targetWeight || '') + '"></label>' +
      '<label class="build-field">Body fat <small>%</small><input name="bodyFat" type="number" inputmode="decimal" min="3" max="70" step="0.5" placeholder="If you know it" value="' + esc(b.bodyFat || '') + '"></label>' +
      '<label class="build-field">Flexible meals a week<select name="flexMeals">' + [0, 1, 2, 3].map(function (n) { return opt(n, String(n), b.flexMeals || 0); }).join('') + '</select></label>' +
      '<label class="build-field build-date-field">Goal date<input name="eventDate" type="date" value="' + esc(b.eventDate || '') + '"' + (b.eventEnabled ? '' : ' disabled') + '></label></div>' +
      '<label class="build-switch"><input type="checkbox" name="eventEnabled"' + (b.eventEnabled ? ' checked' : '') + '><span class="build-switch-ui"></span><span><b>I’m working toward a date</b><small>Compares your pace with an event or goal date.</small></span></label></section></div>' +
      '<div class="bd-end"><button class="button build-submit" type="submit">' + save + '</button></div></form>' +
      '<section class="bd-away">' + vacationControl() + '</section></div>';
    ui.splitShown = null;
    refreshBuild(); showDots(host);
  }
  // The split you have, or the one saving would make: the same generator, nothing stored.
  function splitFor(d) {
    var mine = logger.workouts.filter(function (w) { return w.source === 'build'; }), b = app.build, base = { days: 3, sessionLength: 60, equipment: 'Full gym', goal: 'recomp' };
    var same = !!b && mine.length > 0 && Object.keys(base).every(function (k) { return String(b[k] || base[k]) === String(d[k] || base[k]); });
    return { same: same, list: same ? mine : makeSplit(d) };
  }
  function refreshBuild() {
    var form = $('#build-form'); if (!form) return;
    $$('[data-action="build-pick"]', form).forEach(function (x) { var on = optVal(form, x.dataset.field) === x.dataset.value; x.classList.toggle('selected', on); x.setAttribute('aria-pressed', on); });
    var d = buildFormData(form), sp = splitFor(d), word = $('[data-word]', form), say = DAY_WORDS[d.days] || String(d.days), key = sp.same + '|' + d.days + '|' + d.sessionLength + '|' + d.equipment, was = ui.splitShown;
    if (word.textContent !== say) { word.textContent = say; if (was) once(word, 'swap', 340); }
    if (was !== key) {
      var ul = $('.bd-split', form); ui.splitShown = key;
      ul.innerHTML = '<p>' + (sp.same ? 'Your split, in Training now' : app.build ? 'Your split if you save this' : 'What saving will build') + '</p><ol>' + sp.list.map(function (w) { return '<li><span>' + esc((w.day || '').slice(0, 3) || 'Any') + '</span><b>' + esc(w.name) + '</b><small>' + w.exercises.length + ' lift' + (w.exercises.length === 1 ? '' : 's') + '</small></li>'; }).join('') + '</ol>';
      if (was) once(ul, 'swap', 480);
    }
    $('#pick-pace', form).textContent = 'Pace' + (num(d.targetWeight) ? ', to ' + num(d.targetWeight) + ' kg' : '');
    updateBuildResult(); settle($('#build-result'));
  }
  function buildFormData(form) {
    var f = new FormData(form), o = {};
    f.forEach(function (v, k) { o[k] = String(v).trim(); });
    o.eventEnabled = !!form.elements.eventEnabled.checked;
    ['age', 'height', 'weight', 'steps', 'days', 'sessionLength', 'targetWeight', 'stepGoal', 'flexMeals', 'bodyFat'].forEach(function (k) { o[k] = o[k] === '' || o[k] == null ? '' : Number(o[k]); });
    o.equipment = o.equipment || 'Full gym';
    return o;
  }
  function updateBuildResult() {
    var form = $('#build-form'), out = $('#build-result');
    if (!form || !out) return;
    var d = buildFormData(form), t = R.buildTargets(d);
    var date = form.elements.eventDate; if (date) date.disabled = !d.eventEnabled;
    if (!t.valid) { out.innerHTML = '<div class="build-result-empty"><span class="dash-kicker">Your daily target</span><p>Enter sex, age (18–80), height (130–220 cm) and weight (35–250 kg) to see a personal estimate.</p></div>'; return; }
    // The target in use (Today, Food and Coach show this one). The form's own numbers only apply once the setup is saved.
    var a = approvedTargets(), now = a || t, same = !a || ['calories', 'protein', 'carbs', 'fat'].every(function (k) { return a[k] === t[k]; });
    var tl = R.timeline(d, t);
    var focus = d.goal === 'lose' ? 'about ' + t.weeklyKg + ' kg/week loss (' + t.weeklyPct + '% bodyweight)' : d.goal === 'gain' ? 'about ' + t.weeklyKg + ' kg/week gain' : d.goal === 'recomp' ? 'slow recomposition near maintenance' : 'maintenance and fitness';
    var hours = Math.round((num(d.days) || 3) * (num(d.sessionLength) || 60) / 60 * 10) / 10;
    var effortScore = (num(d.days) || 3) * (num(d.sessionLength) || 60) / 60 + ({ steady: 0, balanced: 1, aggressive: 2.5 }[d.pace] || 0) + Math.max(0, (num(d.stepGoal) - num(d.steps)) / 3000);
    var effort = effortScore < 4 ? 'Easy' : effortScore < 6 ? 'Moderate' : effortScore < 8 ? 'Hard' : 'Very hard';
    var tlHtml = '';
    if (tl) {
      if (!tl.goalMatches) tlHtml = '<div class="build-result-note">Your target weight is a ' + tl.direction + ' of ' + tl.change + ' kg, but your goal is “' + esc(form.elements.goal.selectedOptions[0].textContent) + '”. Choose a matching goal to get a timeline.</div>';
      else if (tl.weeks) tlHtml = '<div class="build-result-note">Target ' + num(d.targetWeight).toFixed(1) + ' kg: about ' + tl.weeks + ' weeks at this pace (around ' + esc(fmtDate(tl.eta)) + ', if the estimate holds).</div>';
      if (tl.requiredKgWeek) tlHtml += '<div class="build-result-note' + (tl.requiredPct > 1 ? ' warn' : '') + '">To reach it by ' + esc(fmtDate(d.eventDate)) + ' needs about ' + tl.requiredKgWeek + ' kg/week (' + tl.requiredPct + '% of bodyweight).' + (tl.requiredPct > 1 ? ' That is faster than about 1%/week, which is hard to sustain and risks muscle loss. Consider a later date or a smaller change.' : ' That is within a commonly recommended range.') + '</div>';
      if (tl.datePassed) tlHtml += '<div class="build-result-note warn">The goal date is today or in the past.</div>';
    }
    var roll = function (k, v, u) { return '<strong data-roll="build-' + k + '" data-to="' + v + '">' + v.toLocaleString() + (u ? '<i>' + u + '</i>' : '') + '</strong>'; }, how = $('.bd-how', out), open = how && how.open;
    out.innerHTML = '<div class="build-result-top"><span class="dash-kicker">' + (a ? 'Your target now' : 'Starting estimate') + '</span><span class="build-chip">' + esc(effort) + ' effort</span></div>' +
      '<div class="build-stat build-stat-hot">' + roll('kcal', now.calories, '') + '<span>kcal a day</span></div>' +
      '<div class="build-result-grid"><div class="build-stat">' + roll('protein', now.protein, 'g') + '<span>protein</span></div><div class="build-stat">' + roll('carbs', now.carbs, 'g') + '<span>carbs</span></div><div class="build-stat">' + roll('fat', now.fat, 'g') + '<span>fat</span></div></div>' +
      (same ? '' : '<div class="build-if-saved"><span class="dash-kicker">If you save this setup</span><b>' + t.calories.toLocaleString() + ' kcal, with ' + t.protein + ' g protein, ' + t.carbs + ' g carbs, ' + t.fat + ' g fat</b><p>' + (a.learned ? 'Your target now is learned from your own log. Saving replaces it with this fresh estimate.' : 'Saving replaces your target now with this estimate.') + '</p></div>') + tlHtml +
      '<details class="bd-how"' + (open ? ' open' : '') + '><summary>How this is worked out</summary><div><div class="build-result-details"><div><span>Resting energy (Mifflin–St Jeor)</span><b>' + t.rmr.toLocaleString() + ' kcal</b></div><div><span>Estimated maintenance</span><b>' + t.maintenance.toLocaleString() + ' kcal, steps factor ×' + t.factor + '</b></div>' + (a && a.learned ? '<div><span>Maintenance from your own log</span><b>' + a.maintenance.toLocaleString() + ' kcal</b></div>' : '') + '<div><span>Training</span><b>' + esc(d.days) + ' days, ' + esc(d.sessionLength) + ' min, ' + hours + ' h a week</b></div><div><span>Walk</span><b>' + num(d.stepGoal || 8000).toLocaleString() + ' steps a day</b></div><div><span>Focus</span><b>' + esc(focus) + '</b></div>' + (t.leanMass ? '<div><span>Lean mass (from your body-fat estimate)</span><b>≈ ' + t.leanMass + ' kg</b></div>' : '') + (num(d.flexMeals) ? '<div><span>Flexible meals</span><b>' + num(d.flexMeals) + ' a week within ' + (t.calories * 7).toLocaleString() + ' kcal weekly</b></div>' : '') + '</div>' +
      '<p class="build-disclaimer">Formula estimates of energy needs can be off by a few hundred kcal for an individual. Compare your logged intake with your weight trend over 2–3 weeks. Once you have 14 confirmed food days and 14 weigh-in days, Food & Fuel recalibrates from your own data.</p><div class="build-sources"><a href="science.html#nutrition">How these are calculated</a><a href="https://pubmed.ncbi.nlm.nih.gov/2305711/" target="_blank" rel="noopener">Mifflin–St Jeor</a><a href="https://pubmed.ncbi.nlm.nih.gov/28698222/" target="_blank" rel="noopener">Protein meta-analysis</a></div></div></details>' +
      '<p class="bd-care">An estimate for healthy adults, not medical advice.</p>';
  }
  function saveBuild(form, opts) {
    opts = opts || {};
    var d = buildFormData(form), t = R.buildTargets(d), err = $('#build-error');
    if (!t.valid) { if (err) { err.textContent = 'Check sex, age (18–80), height (130–220 cm) and weight (35–250 kg).'; if (err.scrollIntoView) err.scrollIntoView({ block: 'center' }); } return; }
    var replacing = logger.workouts.filter(function (w) { return w.source === 'build'; });
    var inProgress = replacing.filter(function (w) { var s = logger.sessions[w.id]; return s && Object.keys(s.sets || {}).some(function (k) { return (s.sets[k] || []).some(function (x) { return x.done; }); }); });
    if (inProgress.length && !opts.confirmed) { askConfirm('Build a new split?', 'Unfinished logged sets in ' + inProgress.map(function (w) { return w.name; }).join(', ') + ' will be discarded. Finished workouts in your history are kept.', 'Build new split').then(function (ok) { if (ok) saveBuild(form, { confirmed: true }); }); return; }
    var split = commitBuild(d, {});
    toast('Build saved · ' + split.length + '-day split added to Training · ' + t.calories.toLocaleString() + ' kcal target');
    setView('training');
    scrollToApp();
  }
  // Writes a Build setup into app state. Shared by the Build form and first-run onboarding.
  // opts.keepSplit: keep the current workouts instead of generating a new split.
  function commitBuild(d, opts) {
    opts = opts || {};
    d = Object.assign({}, d);
    var t = R.buildTargets(d);
    var replacing = opts.keepSplit ? [] : logger.workouts.filter(function (w) { return w.source === 'build'; });
    var name = d.name; delete d.name;
    app.name = name || app.name || 'Athlete';
    var isNew = !app.build;
    app.build = Object.assign({}, d, { savedAt: new Date().toISOString(), targets: { calories: t.calories, protein: t.protein, carbs: t.carbs, fat: t.fat } });
    app.goal = d.goal === 'gain' ? 'Build muscle' : d.goal === 'lose' ? 'Lose body fat' : d.goal === 'fit' ? 'General fitness' : 'Build strength';
    app.days = d.days; app.equipment = d.equipment;
    if (isNew) research.blockStart = today();
    if (R.datedWeights(app.weights).every(function (w) { return w.date !== today(); })) app.weights.push({ id: uid('b'), date: today(), kg: d.weight });
    var split = opts.keepSplit ? logger.workouts.filter(function (w) { return w.source === 'build'; }) : makeSplit(d);
    if (!opts.keepSplit) {
      replacing.forEach(function (w) { delete logger.sessions[w.id]; });
      logger.workouts = split.concat(logger.workouts.filter(function (w) { return w.source !== 'build'; }));
      var tw = todaysWorkout(); logger.activeId = (tw || split[0]).id;
    }
    save();
    return split;
  }

  /* ---------- Training ---------- */
  function cueClass(n) {
    n = n.toLowerCase();
    if (/squat|lunge|leg press|step.?up|split squat/.test(n)) return 'motion-squat';
    if (/deadlift|hinge|good morning|romanian|rdl|hip thrust|back extension/.test(n)) return 'motion-hinge';
    if (/row|pull.?up|chin.?up|pulldown|pull.?down/.test(n)) return 'motion-pull';
    if (/curl|triceps|pushdown|push.?down|extension/.test(n)) return 'motion-curl';
    if (/raise|lateral|fly|flye/.test(n)) return 'motion-raise';
    if (/press|push.?up|dip|bench/.test(n)) return 'motion-push';
    return 'motion-basic';
  }
  function cueText(n) {
    n = n.toLowerCase();
    if (/squat|lunge|leg press|step.?up/.test(n)) return 'Lower under control, keep your balance, then drive through your feet to stand.';
    if (/deadlift|hinge|good morning|romanian|rdl|hip thrust/.test(n)) return 'Move through your hips with a steady trunk, then return to a tall position.';
    if (/row|pull.?up|chin.?up|pulldown|pull.?down/.test(n)) return 'Pull your elbows toward your sides, pause briefly, then return with control.';
    if (/curl|triceps|pushdown|push.?down|extension/.test(n)) return 'Move at the elbow while keeping your upper arm steady.';
    if (/raise|lateral|fly|flye/.test(n)) return 'Lift smoothly through the shoulder and lower without swinging.';
    if (/press|push.?up|dip|bench/.test(n)) return 'Lower with control, then press away smoothly while keeping your body stable.';
    return 'Move through a comfortable range, control both directions, and keep each repetition steady.';
  }
  /* Which of the man's movements (liftly-moves.js) an exercise is: first the names that are that movement, then those that
     differ only in grip, stance or what you hold; for these the window says which one he shows. All others keep the figure. */
  var MAN_SHOWS = {
    squat: ['Barbell Back Squat, High-Bar Back Squat, Paused Back Squat, Back Squat, Squat', 'Low-Bar Back Squat, Safety-Bar Squat, Smith Machine Squat'],
    legpress: ['Leg Press, 45-Degree Leg Press', 'Close-Stance Leg Press, Wide-Stance Leg Press'],
    lunge: ['Reverse Lunge', 'Bodyweight Reverse Lunge, Deficit Reverse Lunge'],
    bulgarian: ['Bulgarian Split Squat, Rear-Foot-Elevated Split Squat'],
    legext: ['Leg Extension'],
    rdl: ['Romanian Deadlift', 'Dumbbell Romanian Deadlift, Stiff-Leg Deadlift'],
    legcurl: ['Lying Leg Curl'],
    thrust: ['Barbell Hip Thrust, Hip Thrust', 'Dumbbell Hip Thrust, Smith Machine Hip Thrust, Machine Hip Thrust'],
    calf: ['Standing Calf Raise, Calf Raise', 'Smith Machine Calf Raise'],
    abduct: ['Hip Abduction Machine'],
    bench: ['Barbell Bench Press, Paused Bench Press, Bench Press', 'Wide-Grip Bench Press, Smith Machine Bench Press, Flat Dumbbell Press'],
    incline: ['Incline Dumbbell Press', 'Incline Barbell Bench Press, Smith Machine Incline Press'],
    pushup: ['Push-up', 'Wide Push-up, Deficit Push-up, Ring Push-up'],
    dip: ['Chest Dip, Weighted Dip, Dip', 'Ring Dip'],
    fly: ['Standing Cable Fly, Cable Fly'],
    deadlift: ['Conventional Deadlift, Paused Deadlift, Deadlift', 'Snatch-Grip Deadlift'],
    row: ['Barbell Row, Bent-Over Row'],
    pulldown: ['Lat Pulldown, Wide-Grip Lat Pulldown', 'Close-Grip Lat Pulldown, Neutral-Grip Lat Pulldown, Underhand Lat Pulldown'],
    pullup: ['Pull-up, Weighted Pull-up', 'Chin-up, Weighted Chin-up, Neutral-Grip Pull-up, Assisted Pull-up'],
    cablerow: ['Seated Cable Row, Close-Grip Cable Row', 'Wide-Grip Cable Row'],
    dbrow: ['One-Arm Dumbbell Row, Dumbbell Row'],
    straightarm: ['Straight-Arm Pulldown', 'Cable Pullover'],
    backext: ['Back Extension, 45-Degree Back Extension'],
    facepull: ['Face Pull, Face Pull with External Rotation'],
    shrug: ['Barbell Shrug, Shrug', 'Dumbbell Shrug'],
    press: ['Standing Barbell Overhead Press, Overhead Press', 'Seated Barbell Overhead Press'],
    dbpress: ['Seated Dumbbell Shoulder Press', 'Dumbbell Shoulder Press'],
    lateral: ['Dumbbell Lateral Raise, Lateral Raise'],
    rearfly: ['Dumbbell Rear-Delt Fly'],
    curl: ['Barbell Curl', 'EZ-Bar Curl, Dumbbell Curl, Alternating Dumbbell Curl'],
    hammer: ['Hammer Curl'],
    pushdown: ['Triceps Pushdown, Straight-Bar Pushdown', 'Rope Triceps Pushdown'],
    overhead: ['Overhead Cable Triceps Extension, Rope Overhead Extension'],
    skull: ['EZ-Bar Skull Crusher, Skull Crusher', 'Lying Dumbbell Triceps Extension'],
    plank: ['Plank, RKC Plank', 'Weighted Plank'],
    crunch: ['Cable Crunch, Kneeling Cable Crunch'],
    kneeraise: ['Hanging Knee Raise'],
    frontsquat: ['Front Squat, Paused Front Squat'],
    goblet: ['Goblet Squat, Kettlebell Goblet Squat'],
    dbsquat: ['Dumbbell Squat'],
    bwsquat: ['Bodyweight Squat'],
    hack: ['Hack Squat'],
    wallsit: ['Wall Sit'],
    forwardlunge: ['Dumbbell Lunge, Forward Lunge', 'Walking Lunge, Barbell Lunge'],
    splitsquat: ['Dumbbell Split Squat', 'Barbell Split Squat'],
    stepup: ['Step-up', 'High Box Step-up'],
    seatedcurl: ['Seated Leg Curl'],
    seatedcalf: ['Seated Calf Raise'],
    onecalf: ['Single-Leg Calf Raise'],
    presscalf: ['Leg Press Calf Raise'],
    gluteback: ['Cable Glute Kickback'],
    pullthrough: ['Cable Pull-Through'],
    adduct: ['Hip Adduction Machine'],
    slidercurl: ['Slider Leg Curl'],
    ballcurl: ['Stability-Ball Leg Curl'],
    bridge: ['Barbell Glute Bridge, Weighted Glute Bridge', 'Banded Glute Bridge'],
    bridgeone: ['Single-Leg Glute Bridge'],
    bridgemarch: ['Glute Bridge March'],
    rdlone: ['Single-Leg Romanian Deadlift'],
    morning: ['Good Morning'],
    nordic: ['Nordic Hamstring Curl', 'Assisted Nordic Curl'],
    hipext: ['45-Degree Hip Extension'],
    sumo: ['Sumo Deadlift'],
    trapbar: ['Trap Bar Deadlift'],
    swing: ['Kettlebell Swing'],
    chestpress: ['Machine Chest Press', 'Plate-Loaded Chest Press, Hammer Strength Chest Press'],
    pecdeck: ['Pec Deck Fly'],
    dbfly: ['Dumbbell Fly'],
    declinebench: ['Decline Barbell Bench Press', 'Decline Dumbbell Press'],
    floorpress: ['Dumbbell Floor Press', 'Floor Press'],
    cablepress: ['Cable Chest Press'],
    highfly: ['High-to-Low Cable Fly'],
    lowfly: ['Low-to-High Cable Fly'],
    declinepush: ['Decline Push-up'],
    inclinepush: ['Incline Push-up'],
    archer: ['Archer Push-up'],
    scappush: ['Scapular Push-up'],
    invrow: ['Inverted Row'],
    csrow: ['Chest-Supported Dumbbell Row'],
    tbar: ['T-Bar Row', 'Landmine Row'],
    machinerow: ['Machine Row, Chest-Supported Machine Row'],
    onepulldown: ['Single-Arm Lat Pulldown'],
    pullover: ['Dumbbell Pullover', 'Barbell Pullover'],
    cablelat: ['Cable Lateral Raise', 'Lean-Away Cable Lateral Raise'],
    reversepec: ['Reverse Pec Deck'],
    frontraise: ['Dumbbell Front Raise', 'Barbell Front Raise'],
    upright: ['Upright Row', 'Wide-Grip Upright Row'],
    arnold: ['Arnold Press'],
    machpress: ['Machine Shoulder Press', 'Smith Machine Shoulder Press'],
    pushpress: ['Push Press'],
    pikepush: ['Pike Push-up'],
    pronet: ['Prone T Raise'],
    proney: ['Prone Y Raise'],
    inclinecurl: ['Incline Dumbbell Curl'],
    preacher: ['Preacher Curl, EZ-Bar Preacher Curl', 'Dumbbell Preacher Curl'],
    concentration: ['Concentration Curl'],
    spider: ['Spider Curl'],
    cablecurl: ['Cable Curl'],
    reversecurl: ['Reverse Curl'],
    closebench: ['Close-Grip Bench Press'],
    dbover: ['Dumbbell Overhead Triceps Extension', 'French Press'],
    kickback: ['Dumbbell Triceps Kickback'],
    benchdip: ['Bench Dip'],
    diamond: ['Diamond Push-up', 'Close-Grip Push-up'],
    tridip: ['Parallel-Bar Dip'],
    wristcurl: ['Barbell Wrist Curl'],
    farmer: ['Farmer Carry', 'Trap Bar Farmer Carry'],
    deadhang: ['Dead Hang'],
    towelhang: ['Towel Grip Hang'],
    legraise: ['Hanging Leg Raise'],
    crunchfloor: ['Crunch'],
    situp: ['Weighted Sit-up', 'Sit-up'],
    revcrunch: ['Reverse Crunch'],
    hollow: ['Hollow-Body Hold'],
    deadbug: ['Dead Bug'],
    birddog: ['Bird Dog'],
    rollout: ['Ab Wheel Rollout', 'Barbell Rollout'],
    pallof: ['Pallof Press'],
    russian: ['Russian Twist, Medicine-Ball Russian Twist'],
    woodchop: ['Cable Woodchop, High-to-Low Woodchop']
  };
  var manKnows = null;
  function manKey(n) { return n.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/([^s])s$/, '$1'); } // "Pull ups" is a pull-up
  function manMove(n) { // [his movement, 0 or 1: 1 is a near relative], or nothing
    if (!manKnows) { manKnows = Object.create(null); Object.keys(MAN_SHOWS).forEach(function (id) { MAN_SHOWS[id].forEach(function (names, close) { names.split(', ').forEach(function (x) { manKnows[manKey(x)] = [id, close]; }); }); }); }
    return manKnows[manKey(n)] || null;
  }
  function estimateCard(w) {
    var block = R.blockInfo(app.goal, research.blockStart);
    var rows = w.exercises.map(function (e) {
      var est = R.estimateFor(e, logger.history, app.readiness, block);
      var L = loadSetting(e), plan = repPlanFor(e), rr = R.repRange(e.reps), detail, unit = '';
      if (est.count) detail = 'Estimate from ' + est.count + ' session' + (est.count === 1 ? '' : 's') + ': smoothed e1RM ' + est.e1rm + ' kg. Not a tested max.';
      else if (est.load) detail = 'Estimate: the starting load in your plan. Not learned from your log yet.';
      else if (L.type === 'bodyweight') detail = 'Bodyweight: no load to estimate. When you pass the top of the range, Liftly suggests adding weight.';
      else detail = 'No estimate yet. Pick a weight you could lift for ' + rr[1] + ' reps with ' + plan.rir + ' left; your first session sets the baseline.';
      if (est.load) unit = L.type === 'dumbbell' ? 'per dumbbell' : L.type === 'dumbbell-pair' ? 'both dumbbells together' : L.type === 'kettlebell' ? 'per kettlebell' : L.type === 'stack' ? 'on the stack' : L.type === 'plate' ? 'plates added' : L.type === 'barbell' && L.bar > 0 ? platesText(R.platesPerSide(est.load, L.bar)) : '';
      return '<div class="fuel-ex-row"><div><div class="fuel-ex-name">' + esc(e.name) + '</div><div class="fuel-ex-prev">' + esc(detail) + '</div></div><div class="fuel-suggest">' + (est.load ? est.load + ' kg' + (function () { var t = setTarget(e, 0, est.load, 'Normal'); return t ? ' × ' + t.reps : ''; })() : '—') + (unit ? '<small class="fuel-unit">' + esc(unit) + '</small>' : '') + '<small>' + (est.e1rm ? 'e1RM ≈ ' + est.e1rm + ' kg' : L.type === 'bodyweight' ? 'no load' : 'needs history') + '</small>' + (est.load ? '<span class="fuel-est-tag">Estimate</span>' : '') + '</div></div>';
    }).join('');
    return '<details class="fuel-estimate"' + (ui.estimateOpen ? ' open' : '') + ' data-estimate><summary><span><b>Suggested working loads</b><small>' + esc(block.type) + ' block · week ' + block.week + ' of 4 · readiness: ' + esc(app.readiness + readinessNote()) + '</small></span><span class="fuel-badge">Estimate</span></summary><div class="fuel-sub">' + esc(block.guidance) + '</div>' + readinessBlock() + (rows || '<div class="fuel-ex-prev">Add an exercise to see a suggestion.</div>') + '<div class="fuel-foot">Suggestions come from your completed sets (Epley estimate, 1–10 reps, RPE as reps-in-reserve), smoothed across sessions. They are a starting point. Adjust by how the first set feels. <a href="science.html#loads">Method ↗</a></div></details>';
  }
  /* ---------- Personal records, top sets (see LiftlyResearch.strengthRecords) ----------
     Worked out from workout history each time; nothing extra is stored, so they follow history through
     sync, backup and restore. They never change targets, loads or suggestions. */
  function prRecords() { return R.strengthRecords(logger.history); }
  function kgTxt(v) { return (Math.round(num(v) * 10) / 10) + ' kg'; }
  function shortDate(d) { if (d === 'today') return 'today'; var k = R.dateKey(d); return k ? fmtDate(k) : ''; }
  function prLabel(types) { return types.indexOf('e1rm') >= 0 ? 'New e1RM PR' + (types.indexOf('reps') >= 0 ? ', rep PR' : '') : 'Rep PR'; }
  function prDetail(pr) {
    var bits = [];
    if (pr.prev.e1rm) bits.push('previous best e1RM ' + kgTxt(pr.prev.e1rm.e1rm) + ' (' + kgTxt(pr.prev.e1rm.weight) + ' × ' + pr.prev.e1rm.reps + ', ' + shortDate(pr.prev.e1rm.date) + ')');
    if (pr.prev.reps) bits.push('heaviest for ' + (pr.reps || pr.prev.reps.reps) + '+ reps was ' + kgTxt(pr.prev.reps.weight) + ' (' + shortDate(pr.prev.reps.date) + ')');
    return bits.join(' · ');
  }
  function topSetText(t) { return t ? (t.bodyweight ? 'bodyweight × ' + t.reps : kgTxt(t.weight) + ' × ' + t.reps) + (t.rpe ? ' @' + t.rpe : '') + (t.e1rm ? ' · e1RM ' + kgTxt(t.e1rm) : '') : ''; }
  /* ---------- Set verdicts (see LiftlyResearch.setVerdict / verdictHints) ----------
     The workout in progress only, worked out on screen each render and never stored, so history, sync and PRs are
     untouched. A verdict appears once reps left is known (answer, RPE or Failure) or skipped. No verdicts in a deload
     week. PR status and verdict are independent: a PR keeps its note and badge whatever the verdict. */
  function exerciseVerdicts(e, rows, recs) {
    var plan = repPlanFor(e), out = { by: {}, latest: -1, hints: null };
    if (plan.deload) return out;
    var st = recs.exercises[R.exerciseKey(e.name)], best = st && st.best ? st.best.e1rm : 0;
    rows.forEach(function (x) { if (R.prQualifies(x)) best = Math.max(best, Math.round(R.setE1rm(x) * 10) / 10); });
    var hasHistory = plan.prev.length > 0 || plan.e1rmBase != null;
    rows.forEach(function (x, i) {
      if (!x.done || !workingForNext(x) || (rirOf(x) == null && !x.rirSkipped)) return;
      var v = R.setVerdict({ set: x, rir: rirOf(x), estimate: plan.e1rmBase, hasHistory: hasHistory, deload: plan.deload });
      if (v) { out.by[i] = v; out.latest = i; }
    });
    if (out.latest >= 0) out.hints = R.verdictHints({ verdict: out.by[out.latest], best: best || null, step: stepFor(e), range: R.repRange(e.reps) });
    return out;
  }
  var VERDICT_LABEL = { stronger: 'Stronger', onplan: 'On plan', under: 'Under today, no penalty', baseline: 'First record' };
  function verdictWord(kind) { return esc(VERDICT_LABEL[kind]).replace(/, no penalty/, '<i><span class="cm">, </span>no penalty</i>'); }
  function verdictInner(v, h, range) {
    var kg2 = function (x) { return (Math.round(num(x) * 100) / 100) + ' kg'; };
    var did = (v.weight > 0 ? kg2(v.weight) : 'Bodyweight') + ' × ' + v.reps + (v.rir != null ? ' with ' + (v.rirPlus ? '5+' : v.rir) + ' left' : ' (reps left skipped)');
    var aim = 'aim ' + v.targetReps + ' with ' + v.targetRir + ' left', lines = [], main;
    if (v.kind === 'baseline') main = 'This sets your baseline for this exercise. Verdicts start next session.';
    else if (v.kind === 'stronger') main = 'e1RM ' + kgTxt(v.e1rm) + ' · at least a full rep above your estimate ' + kgTxt(v.estimate) + ' (needed ' + kgTxt(v.need) + ')';
    else main = did + ' · ' + aim + (v.kind === 'under' ? '. On plan needed ' + v.onPlanReps + '+ reps with ' + v.targetRir + ' left.' : '');
    if (v.kind === 'under') lines.push(v.closeToUsual == null ? 'Off sets happen (sleep, food, exercise order). No penalty.' : v.closeToUsual ? 'Close to your usual strength: off sets happen (sleep, food, exercise order). Your estimate uses each session’s best set, so this one barely moves it.' : 'Below your usual today. Your estimate uses each session’s best set, so one off set barely moves it.');
    if (v.kind !== 'baseline' && v.kind !== 'stronger' && v.rirPlus && v.weight > 0 && v.reps <= 10) lines.push('With 5+ reps left the set doesn’t count for strength records (the same rule as PRs).');
    var sh = h && h.stronger;
    if (sh) {
      if (sh.reason === 'bodyweight') lines.push('Bodyweight sets have no load, so they can be On plan but not Stronger.');
      else if (sh.reason === 'range') lines.push('Your ' + range[0] + '–' + range[1] + ' range is above the 10-rep limit for strength records, so these sets can be On plan but not Stronger.');
      else if (sh.reason === 'noEstimate') lines.push('No strength estimate for this exercise yet (earlier sets were over 10 reps or had no load), so sets can be On plan but not Stronger.');
      else {
        var what = kg2(sh.weight) + ' × ' + sh.reps + ' with ' + sh.rir + ' left (e1RM ' + kgTxt(sh.e1rm) + ')';
        if (sh.overTen) lines.push('Sets over 10 reps don’t count toward strength records. <b>Stronger:</b> ' + esc(what) + '.');
        else if (sh.sameWeight && v.rir != null && sh.rir > v.rir && sh.reps <= v.reps) lines.push('<b>Stronger:</b> ' + esc((sh.reps === v.reps ? 'the same ' + sh.reps + ' reps' : sh.reps + ' reps') + ' at ' + kg2(sh.weight) + ', but finished with ' + sh.rir + ' reps left in reserve instead of ' + v.rir + ' (e1RM ' + kgTxt(sh.e1rm) + '). The same work feeling easier means you have got stronger.'));
        else if (sh.sameWeight) lines.push('<b>Stronger:</b> ' + esc(sh.reps + ' reps at ' + kg2(sh.weight) + ' with ' + sh.rir + ' left (e1RM ' + kgTxt(sh.e1rm) + ')') + '.');
        else if (sh.capByTen) lines.push('<b>Stronger:</b> ' + esc('at ' + kg2(v.weight) + ' the record formula counts at most 10 reps (e1RM ' + kgTxt(sh.sameMax) + '), so it takes ' + what) + '.');
        else lines.push('<b>Stronger:</b> ' + esc('at ' + kg2(v.weight) + ' your range tops out at e1RM ' + kgTxt(sh.sameMax) + ', so it takes ' + what) + '.');
      }
    }
    if (h && h.best) lines.push('<b>To beat your best (' + esc(kgTxt(h.best.target)) + '):</b> ' + esc(kg2(h.best.weight) + ' × ' + h.best.reps + ' with ' + h.best.rir + ' left (e1RM ' + kgTxt(h.best.e1rm) + ')') + '.');
    return '<span class="hl-v-title">' + verdictWord(v.kind) + '</span><span class="hl-v-main">' + esc(main) + '</span>' + lines.map(function (l) { return '<span class="hl-v-line">' + (/<b>/.test(l) ? l : esc(l)) + '</span>'; }).join('');
  }
  function verdictRow(e, i, vs, live) {
    if (vs.latest !== i || (live && live[i])) return '';
    return '<tr class="hl-verdict-row"><td colspan="9"><div class="hl-verdict hl-v-' + vs.by[i].kind + '" data-verdict="' + esc(e.id) + '-' + i + '" data-verdict-kind="' + vs.by[i].kind + '">' + verdictInner(vs.by[i], vs.hints, R.repRange(e.reps)) + '</div></td></tr>';
  }
  function prSetRow(e, x, i, live, vs) {
    var p = live && live[i]; if (!p) return '';
    var r = { reps: num(x.reps), prev: p.prev }, v = vs && vs.latest === i ? vs.by[i] : null;
    return '<tr class="hl-pr-row"><td colspan="9"><div class="hl-pr" data-pr="' + esc(e.id) + '-' + i + '"><b class="hl-pr-badge">' + prLabel(p.types) + '</b><span>' + esc(kgTxt(x.weight) + ' × ' + num(x.reps) + (x.rpe ? ' @' + x.rpe : '') + ' · e1RM ' + kgTxt(p.e1rm)) + '</span><small>' + esc(prDetail(r)) + '</small>' +
      (v ? '<div class="hl-verdict-in hl-v-' + v.kind + '" data-verdict="' + esc(e.id) + '-' + i + '" data-verdict-kind="' + v.kind + '">' + verdictInner(v, vs.hints, R.repRange(e.reps)) + '</div>' : '') + '</div></td></tr>';
  }
  function exerciseBestLine(e, rows, recs, live) {
    var st = recs.exercises[R.exerciseKey(e.name)], t = R.topSet(rows), bits = [];
    if (t) bits.push('<span class="hl-topset-sum"><b class="hl-topset">Top set</b> ' + esc(topSetText(t)) + '</span>');
    var newBest = Object.keys(live || {}).map(function (k) { return live[k]; }).filter(function (p) { return p.types.indexOf('e1rm') >= 0; }).reduce(function (m, p) { return Math.max(m, p.e1rm); }, 0);
    if (st && st.best && newBest) bits.push('<span class="hl-best-sum">All-time best e1RM <b>' + esc(kgTxt(newBest)) + '</b> <small>(new today · was ' + esc(kgTxt(st.best.e1rm) + ', ' + kgTxt(st.best.weight) + ' × ' + st.best.reps + ', ' + shortDate(st.best.date)) + ')</small></span>');
    else if (st && st.best) bits.push('<span class="hl-best-sum">All-time best e1RM <b>' + esc(kgTxt(st.best.e1rm)) + '</b> <small>(' + esc(kgTxt(st.best.weight) + ' × ' + st.best.reps + ', ' + shortDate(st.best.date)) + ')</small></span>');
    else if (rows.some(function (x) { return R.prQualifies(x); })) bits.push('<span class="hl-best-sum">First record for this exercise: it becomes your baseline.</span>');
    return bits.length ? '<div class="hl-records" data-records="' + esc(e.id) + '">' + bits.join('') + '</div>' : '';
  }
  function acceptedHere(x) { return !!(x && x.suggestion && x.suggestion.status === 'accepted' && Math.abs(num(x.weight) - num(x.suggestion.weight)) < 0.01); }
  function targetHtml(e, x, i) { return acceptedHere(x) ? '<span class="hl-target adj" title="Adjusted from your last set: ' + esc(x.suggestion.reason) + '">' + x.suggestion.reps + '<i aria-hidden="true">' + ico('swap') + '</i><span class="sr-only"> reps target, adjusted from your last set</span></span>' : targetCell(setTarget(e, i, x.weight, x.type)); }
  function setRow(e, x, i, live, top, vs) {
    var prev = previousSet(e.name, i), isPr = !!(live && live[i]), isTop = !!(top && top.i === i), v = vs && vs.by[i];
    var a = 'data-eid="' + esc(e.id) + '" data-si="' + i + '" data-sid="' + esc(x.id) + '"';
    return '<tr class="' + (x.done ? 'hl-row-done' : '') + (isPr ? ' hl-row-pr' : '') + (isTop ? ' hl-row-top' : '') + (v ? ' hl-v-' + v.kind : '') + '"><td>' + (x.type === 'Warm-up' ? 'W' : i + 1) + (isTop ? '<span class="hl-topset" title="Strongest completed set of this exercise today, by estimated 1RM">Top set</span>' : '') + (v ? '<span class="sr-only"> ' + esc(VERDICT_LABEL[v.kind]) + '</span>' : '') + '</td><td class="hl-prev">' + (prev ? esc(prev.weight || '—') + ' × ' + esc(prev.reps || '—') : '—') + '</td>' +
      '<td class="hl-target-cell" data-target="' + esc(e.id) + '-' + i + '">' + targetHtml(e, x, i) + '</td>' +
      '<td><input class="hl-input" type="number" inputmode="decimal" min="0" step="0.5" aria-label="' + esc(e.name) + ' set ' + (i + 1) + ' weight in kg" data-set-field="weight" ' + a + ' value="' + esc(x.weight) + '" placeholder="kg"></td>' +
      '<td><input class="hl-input" type="number" inputmode="numeric" min="0" step="1" aria-label="' + esc(e.name) + ' set ' + (i + 1) + ' reps" data-set-field="reps" ' + a + ' value="' + esc(x.reps) + '" placeholder="reps"></td>' +
      '<td><input class="hl-input" type="number" inputmode="decimal" min="1" max="10" step="0.5" aria-label="' + esc(e.name) + ' set ' + (i + 1) + ' RPE" data-set-field="rpe" ' + a + ' value="' + esc(x.rpe) + '" placeholder="—"></td>' +
      '<td><select class="hl-select" aria-label="' + esc(e.name) + ' set ' + (i + 1) + ' type" data-set-field="type" ' + a + '>' + ['Normal', 'Warm-up', 'Drop', 'Failure'].map(function (t) { return '<option' + (x.type === t ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select></td>' +
      '<td><button type="button" class="hl-check' + (x.done ? ' done' : '') + '" data-action="toggle-set" ' + a + ' aria-pressed="' + !!x.done + '">' + (x.done ? ico('check') : '') + '<span class="sr-only">' + (x.done ? 'Done' : 'Log set') + '</span></button></td>' +
      '<td><button type="button" class="hl-row-remove" data-action="remove-set" ' + a + ' aria-label="Remove set ' + (i + 1) + '">' + ico('x') + '</button></td></tr>';
  }
  function exerciseCard(w, s, e, idx, recs) {
    var rows = s.sets[e.id] || [], live = R.liveRecords(recs, e.name, rows), top = R.topSet(rows), vs = exerciseVerdicts(e, rows, recs);
    return '<article class="hl-exercise" data-ex="' + esc(e.id) + '"><div class="hl-ex-head"><div><h4 class="hl-ex-name">' + esc(e.name) + '</h4><div class="hl-ex-sub"><span data-ex-count="' + esc(e.id) + '">' + rows.filter(function (x) { return x.done; }).length + '/' + rows.length + '</span> sets done, target <input class="hl-input hl-target" aria-label="Target reps for ' + esc(e.name) + '" data-ex-field="reps" data-eid="' + esc(e.id) + '" value="' + esc(e.reps) + '"> reps, ' + esc(group(e.name).toLowerCase()) + '</div>' + swapNote(w, s, e) + '</div>' +
      '<div class="hl-ex-tools"><button type="button" class="hl-icon" data-action="cue" data-name="' + esc(e.name) + '" title="Movement cue" aria-label="Movement cue for ' + esc(e.name) + '">' + ico('play') + '</button><button type="button" class="hl-icon" data-action="move-ex" data-dir="-1" data-eid="' + esc(e.id) + '" aria-label="Move ' + esc(e.name) + ' up"' + (idx === 0 ? ' disabled' : '') + '>' + ico('up') + '</button><button type="button" class="hl-icon" data-action="move-ex" data-dir="1" data-eid="' + esc(e.id) + '" aria-label="Move ' + esc(e.name) + ' down"' + (idx === w.exercises.length - 1 ? ' disabled' : '') + '>' + ico('down') + '</button><button type="button" class="hl-icon" data-action="replace-ex" data-eid="' + esc(e.id) + '" title="Swap" aria-label="Swap ' + esc(e.name) + ' for something else">' + ico('swap') + '</button><button type="button" class="hl-icon" data-action="remove-ex" data-eid="' + esc(e.id) + '" aria-label="Remove ' + esc(e.name) + '">' + ico('x') + '</button></div></div>' +
      guideBlock(e, rows) +
      '<div data-target-line="' + esc(e.id) + '">' + exerciseTargetLine(e, rows) + '</div>' +
      '<div class="hl-table-wrap"><table class="hl-table"><thead><tr><th>Set</th><th>Previous</th><th><span class="th-long">Target</span><span class="th-short" aria-hidden="true">Aim</span></th><th>kg</th><th>Reps</th><th>RPE</th><th>Type</th><th>Done</th><th><span class="sr-only">Remove</span></th></tr></thead><tbody>' + rows.map(function (x, i) { return suggestionRow(e, rows, i) + setRow(e, x, i, live, top, vs) + prSetRow(e, x, i, live, vs) + verdictRow(e, i, vs, live) + rirPromptRow(e, x, i); }).join('') + '</tbody></table></div>' + exerciseBestLine(e, rows, recs, live) +
      '<div class="hl-ex-foot"><button type="button" class="hl-link" data-action="add-set" data-eid="' + esc(e.id) + '">Add set</button><textarea class="hl-input hl-textarea hl-notes" data-note="' + esc(e.id) + '" rows="1" placeholder="Notes, saved with this workout" aria-label="Notes for ' + esc(e.name) + '">' + esc(s.notes[e.id] || '') + '</textarea></div>' + lastNoteHtml(e) + '</article>';
  }
  function workoutPick(w) {
    var options = logger.workouts.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === w.id ? ' selected' : '') + '>' + esc((x.day ? x.day.slice(0, 3) + ' · ' : '') + x.name) + '</option>'; }).join('');
    return '<div class="hl-actions"><select class="hl-select" data-action-change="select-workout" aria-label="Choose workout">' + options + '</select><button type="button" class="hl-btn" data-action="new-workout">New workout</button></div>';
  }
  function workoutEdit(w) {
    return '<details class="hl-edit"><summary>Edit this workout</summary><div class="hl-edit-row"><label>Name<input class="hl-input" data-w-field="name" value="' + esc(w.name) + '" maxlength="60"></label><label>Day<select class="hl-select" data-w-field="day">' + opt('', 'Any day', w.day) + DAYS.map(function (d) { return opt(d, d, w.day); }).join('') + '</select></label><label>Minutes<input class="hl-input" type="number" min="10" max="180" data-w-field="minutes" value="' + esc(w.minutes) + '"></label><button type="button" class="hl-btn danger" data-action="delete-workout">Delete workout</button></div></details>';
  }
  function workoutTools(w) { return workoutPick(w) + workoutEdit(w); }
  function renderTraining() {
    var host = $('#view-training'); if (!host) return;
    var w = activeWorkout();
    if (!w) {
      document.body.classList.remove('fx-on'); liveGone(); closeBigRest();
      host.innerHTML = '<div class="today-dashboard tr-none">' + heroHtml({ kind: 'none tall', title: 'Nothing planned yet', steel: true, act: SETUP_ACT, facts: 'Build makes a weekly split from your goal, days and equipment.', all: 1 }) + '</div>' + (logger.history.length ? historyHtml(5) : '') + '<div class="tr-three">' + (logger.history.length ? '' : historyHtml()) + treadmillPanel() + awayCard() + '</div>';
      settle(host);
      return;
    }
    var s = session(w);
    if (trainMode() === 'live') { renderLive(host, w, s); return; }
    if (document.body.classList.contains('sg-on')) liveGone();
    if (focusMode()) { renderFocus(host, w, s); trainingDots(host, w, s); return; }
    document.body.classList.remove('fx-on');
    var st = sessionStats(w, s), going = st.sets || s.startedAt; // sets come first once you have started
    var recs = prRecords();
    var cards = w.exercises.map(function (e, idx) { return exerciseCard(w, s, e, idx, recs); }).join('');
    var progress = '<ul class="hl-prog" aria-hidden="true">' + w.exercises.map(function (e) { var r = s.sets[e.id] || [], d = r.filter(function (x) { return x.done; }).length; return '<li' + (d && d === r.length ? ' class="done"' : '') + '><span>' + esc(e.name) + '</span><b>' + d + '/' + r.length + '</b></li>'; }).join('') + '</ul>';
    host.innerHTML = '<div class="hl-wrap">' + sessionBar(w, s, 'table') + '<div class="hl-gym"><div class="hl-side">' + restPanel(s, progress, w) + '</div><div class="hl-lifts"><div class="hl-top"><h3 class="hl-title">' + esc(w.name) + '</h3>' + workoutPick(w) + '</div>' + workoutEdit(w) +
      (going ? '' : weekCard(w)) + estimateCard(w) + (cards || '<div class="hl-empty">This workout has no exercises yet. Add one to get started.</div>') +
      '<div class="hl-actions hl-bottom"><button type="button" class="hl-btn" data-action="add-exercise">Add exercise</button>' + (st.sets || s.startedAt ? '<button type="button" class="hl-btn ghost" data-action="discard-session">Discard session</button>' : '') + '<button type="button" class="hl-btn primary" data-action="finish">Finish workout</button></div></div></div>' + '<div class="hl-rest-of">' + (going ? weekCard(w) : '') + '<div class="tr-three">' + treadmillPanel() + awayCard() + '</div>' + historyHtml(5) + '</div></div>';
    trainingDots(host, w, s);
  }
  // The rest clock, and ahead of time the man who shows after Finish what you trained: he is loaded during the workout, so that nothing waits later
  var manAsked = false;
  function trainingDots(host, w, s) {
    showDots(host); if (bigRest) drawBigRest(w, s), restOn(w, s);
    var going = function () { var now = logger.sessions[w.id]; return !story && !!now && Object.keys(now.sets || {}).some(function (k) { return now.sets[k].some(function (x) { return x.done; }); }); };
    if (manAsked || ui.noDots || (sharpMq && sharpMq.matches) || !going()) return;
    manAsked = true; setTimeout(function () { if (!going()) { manAsked = false; return; } dotsFile().then(function () { return window.LiftlyDots.warm('body'); }).catch(function () {}); }, 2000);
  }
  function lastNoteHtml(e, cls) { var n = lastNote(e.name); return n ? '<p class="' + (cls || 'hl-lastnote') + '"><b>Your note, ' + esc(fmtDate(n.date)) + '</b> ' + esc(n.text) + '</p>' : ''; }
  function weekCard(w) {
    var ws = weekStatus(), block = R.blockInfo(app.goal, research.blockStart);
    var next = ws.next && ws.next.id !== w.id ? '<button type="button" class="hl-btn primary" data-action="open-workout" data-id="' + esc(ws.next.id) + '">Start next: ' + esc(ws.next.name) + '</button>' : (ws.next ? '<span class="hl-week-next">Up next: this workout' + (ws.next.day ? ' (' + esc(ws.next.day) + ')' : '') + '</span>' : (ws.planned ? '<span class="hl-week-next">All planned workouts done this week</span>' : ''));
    return '<section class="hl-week"><div class="hl-week-main"><span class="hl-eyebrow">This week</span><strong>' + ws.done + (ws.planned ? ' / ' + ws.planned : '') + ' <small>workouts</small></strong><div class="session-progress"><span style="--w:' + (ws.planned ? Math.min(100, Math.round(ws.done / ws.planned * 100)) : 0) + '%"></span></div></div><div class="hl-week-goal"><span class="hl-eyebrow">' + esc(block.type) + ' block · week ' + block.week + ' of 4</span><p>' + esc(block.guidance) + '</p></div><div class="hl-week-action">' + next + '</div></section>';
  }
  // One row for each finished workout: the day, the name and what it weighed. Opened, it shows the best set of every exercise.
  function historyHtml(limit) {
    var list = logger.history.slice(0, limit || logger.history.length), month = '', byDate = {}, months = {}, thisYear = today().slice(0, 4);
    prRecords().prs.forEach(function (p) { (byDate[p.date] = byDate[p.date] || []).push(p); });
    var prsOf = function (h) { return byDate[h.date] || []; };
    var monthOf = function (key) { var k = key.slice(0, 7); return months[k] || (months[k] = new Date(key + 'T12:00:00').toLocaleDateString(undefined, key.slice(0, 4) === thisYear ? { month: 'long' } : { month: 'long', year: 'numeric' })); }; // one per month: a long history opens as fast as a short one
    var line = function (h, e, prs) {
      var t = R.topSet(e.sets), note = e.note ? '<p class="hx-note">' + esc(e.note) + '</p>' : ''; if (!t) return note ? '<li><span>' + esc(e.name) + '</span>' + note + '</li>' : '';
      var mine = prs.filter(function (p) { return p.key === R.exerciseKey(e.name); });
      return '<li><span>' + esc(e.name) + '</span><b class="lx-n"><i class="sr-only">Best set </i>' + (t.bodyweight ? 'Body' : esc(num(t.weight))) + ' × ' + t.reps + '</b><small>' + [t.e1rm ? 'Est. max ' + kgTxt(t.e1rm) : '', t.rpe ? 'RPE ' + t.rpe : ''].filter(Boolean).join(', ') + mine.map(function (p) { return ' <b class="hx-pr" title="' + esc(prDetail(p)) + '">' + prLabel(p.types) + '</b>'; }).join('') + '</small>' + note + '</li>';
    };
    var row = function (h, i) {
      var key = R.dateKey(h.date) || '', prs = prsOf(h), lines = (h.exercises || []).map(function (e) { return line(h, e, prs); }).join(''), noted = (h.exercises || []).some(function (e) { return e.note; });
      var day = esc(fmtDate(key)), kilos = num(h.volume).toLocaleString(), m = key ? monthOf(key) : 'No date', head = m === month ? '' : '<div class="hx-month"><span>' + esc(m) + '</span>' + (month ? '' : '<small>Kilograms lifted</small>') + '</div>'; month = m;
      var facts = num(h.sets) + ' set' + (num(h.sets) === 1 ? '' : 's') + (num(h.duration) ? ', ' + Math.max(1, Math.round(num(h.duration) / 60)) + ' min' : '') + (noted ? ', with notes' : '');
      return head + '<details class="hl-history-item" data-keep="hist:' + esc(S.recId(h)) + '"' + (ui['hist:' + S.recId(h)] ? ' open' : '') + '><summary><span class="lx-n hx-day" aria-hidden="true">' + (key ? Number(key.slice(8)) : '–') + '</span><span class="hx-what"><span class="sr-only">' + day + ' </span><b>' + esc(h.name) + '</b><small>' + facts + '<i class="hx-kg">, ' + kilos + '&nbsp;kg</i></small></span>' + (prs.length ? '<b class="hx-pr">' + prs.length + ' PR' + (prs.length === 1 ? '' : 's') + '</b>' : '') + '<span class="lx-n hx-vol" aria-hidden="true">' + kilos + '</span><svg class="hx-v" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9l7 7 7-7"/></svg></summary>' +
        '<ul>' + (lines || '<li><span>No sets were saved with this workout.</span></li>') + '</ul><button type="button" class="lx-a" data-action="delete-history" data-index="' + i + '" ' + keyAttr(h) + ' aria-label="Delete ' + esc(h.name) + ', ' + day + '">Delete this workout</button></details>';
    };
    if (!list.length) return '<section class="hl-history none"><h4>Recent workouts</h4><p>Finished workouts appear here.</p></section>';
    var head = list.slice(0, 6).map(row).join(''), rest = list.slice(6).map(function (h, i) { return row(h, i + 6); }).join('');
    return '<section class="hl-history"><h4>Recent workouts</h4>' + head + (rest ? '<details class="progress-more" data-keep="histAll"' + (ui.histAll ? ' open' : '') + '><summary><span>Show all ' + list.length + ' workouts</span></summary>' + rest + '</details>' : '') + (limit && logger.history.length > limit ? '<button type="button" class="lx-b quiet hx-all" data-go="progress">All ' + logger.history.length + ' in Progress</button>' : '') + '</section>';
  }
  function refreshTrainingStats() {
    var w = activeWorkout(), host = $('#view-training'); if (!w || !host) return;
    var s = session(w), st = sessionStats(w, s);
    var a = $('[data-stat="sets"]', host), b = $('[data-stat="volume"]', host);
    if (a) a.textContent = st.sets;
    if (b) b.textContent = st.volume.toLocaleString();
  }
  function finishWorkout() {
    var w = activeWorkout(); if (!w) return;
    var s = session(w), st = sessionStats(w, s);
    if (!st.sets) { toast('Complete at least one set before finishing.'); return; }
    var entry = { id: uid('h'), name: w.name, workoutId: w.id, run: s.startedAt || 0, date: new Date().toISOString(), duration: s.startedAt ? Math.round((Date.now() - s.startedAt) / 1000) : 0, sets: st.sets, volume: st.volume, exercises: w.exercises.map(function (e) { var out = { id: e.id, name: e.name, sets: (s.sets[e.id] || []).map(function (x) { var c = Object.assign({}, x); if (c.suggestion) { c.suggestion = Object.assign({}, c.suggestion); if (c.suggestion.status === 'pending') c.suggestion.status = 'unused'; } return c; }) }, note = String(s.notes[e.id] || '').trim(); if (note) out.note = note; return out; }) };
    logger.history.unshift(entry);
    var n = logger.history.length; logger.history = S.foldHistory(logger.history, historyStats); // already finished on another device: one entry
    delete logger.sessions[w.id]; endSwaps(w);
    clearFocus(w); liveShut(); live.look = false;
    save(); renderTraining();
    var joined = logger.history.length < n, said = joined ? 'Added to the workout you finished on another device.' : 'Workout saved to your history.';
    var h = logger.history.find(function (x) { return x.id === entry.id; }) || logger.history.find(function (x) { return x.run && x.run === entry.run && x.workoutId === entry.workoutId; }) || logger.history[0];
    if (!openStory(h, joined ? said : '')) toast(said);
  }

  /* ---------- The moment after a workout ----------
     Everything is saved before this opens. Your best set fills the screen, then the picture pulls back: the set is one block in
     the workout, the workout one in the week, the week one in the year. Once, four seconds, and a tap goes straight to the end.
     Each screen is drawn 390 wide and as tall as yours, and every block has the shape of the screen, so one fits into the next.
     With less motion the screens simply follow each other. Too little height to read it (a phone on its side): the short note. */
  var story = null;
  function storyBox(s, extra) { return '<i class="fz-b ' + (extra || '') + '" style="left:' + s[0].toFixed(2) + 'px;top:' + s[1].toFixed(2) + 'px;width:' + s[2].toFixed(2) + 'px;height:' + s[3].toFixed(2) + 'px">' + (s[4] || '') + '</i>'; }
  function storyAt(cls, top, html, tag) { return '<' + (tag || 'p') + ' class="' + cls + '" style="top:' + Math.round(top) + 'px">' + html + '</' + (tag || 'p') + '>'; }
  function plural(n, w) { return n.toLocaleString() + ' ' + w + (n === 1 ? '' : 's'); }
  function openStory(h, after) {
    var W = 390, H = Math.max(640, Math.min(900, Math.round(W * innerHeight / innerWidth))), f = Math.min(innerWidth / W, innerHeight / H);
    if (f < 0.8 || !h) return false;
    var d = R.finishStory(logger.history, h, today(), prRecords().prs), b = d.hero, A = H / W, tall = H - 640, spots = [], sc = []; if (!b) return false;
    var kg = function (v) { return String(Math.round(v * 100) / 100); }, big = b.kind === 'sets' ? String(d.sets) : b.weight > 0 ? kg(b.weight) : String(b.reps);
    var label = { record: 'New record', heaviest: 'Heaviest set today', reps: 'Most reps today', sets: 'Done today' }[b.kind], unit = b.kind === 'sets' ? (d.sets === 1 ? 'set' : 'sets') : b.weight > 0 ? 'kg × ' + b.reps : 'reps';
    // 1. the set
    sc.push(storyAt('fz-t', 56, 'Workout saved') + storyAt('fz-t', H * 0.245, label) + storyAt('fz-n', H * 0.3, big, 'b').replace('<b', '<b data-fit="350,250"') + storyAt('fz-t fz-u', H * 0.3 + 224, unit) + storyAt('fz-t fz-w', H * 0.3 + 280, esc(b.kind === 'sets' ? h.name : b.name)));
    // 2. the workout: up to ten exercises, a block for every set done
    var rows = d.rows.slice(0, 10), at = b.row; if (at > 9) { rows[9] = d.rows[at]; at = 9; }
    var rh = Math.min(130, (H - 320) / rows.length), most = Math.min(12, Math.max.apply(null, rows.map(function (r) { return r.n; }))), gap = most > 6 ? 4 : 8, bw = Math.min(44, rh * 0.74 / A, (176 - (most - 1) * gap) / most), bh = bw * A, mins = Math.round(num(h.duration) / 60);
    var s2 = storyAt('fz-n', 52, esc(h.name), 'b').replace('<b', '<b data-fit="342,72"') + storyAt('fz-t fz-dim', 128, '<b>' + plural(d.sets, 'set') + '</b>' + (d.volume ? ', ' + d.volume.toLocaleString() + ' kg' : '') + (mins ? ', ' + mins + ' min' : '') + (d.more > 0 ? '<br>' + d.more.toLocaleString() + ' kg more than last time' : ''));
    rows.forEach(function (r, i) {
      var y = 204 + i * rh, n = Math.min(12, r.n), hot = i === at ? Math.min(11, b.at) : -1;
      s2 += '<p class="fz-l' + (rh < 62 ? ' one' : '') + '" style="top:' + (y + bh / 2 - rh / 2).toFixed(1) + 'px;height:' + rh.toFixed(1) + 'px"><b>' + esc(r.name) + '</b>' + (rh < 46 ? '' : '<small>' + (r.top > 0 ? kg(r.top) + ' kg' : plural(r.reps, 'rep')) + '</small>') + '</p>';
      for (var j = 0; j < n; j++) { var q = [190 + j * (bw + gap), y, bw, bh]; if (j === hot) spots[0] = q; s2 += storyBox(q, j === hot ? 'hot' : ''); }
    });
    sc.push(s2);
    // 3. the week
    var ahead = {}, left = 0, done = {}; logger.history.forEach(function (x) { if (R.dateKey(x.date) >= mondayKey(0)) { done[x.workoutId] = done[x.name] = 1; } });
    if (!vacationState().active) logger.workouts.forEach(function (w) { var i = DAYS.indexOf(w.day); if (i > d.today && !done[w.id] && !done[w.name]) { ahead[i] = 1; left++; } });
    var ch = 44 * A, cy = 190 + tall * 0.25, ny = cy + ch + 66 + tall * 0.3, s3 = storyAt('fz-n', 52, 'This week', 'b').replace('<b', '<b data-fit="342,72"') + storyAt('fz-t fz-dim', 128, '<b>' + plural(d.weekCount, 'workout') + '</b> done' + (left ? ', ' + left + ' to go' : ''));
    DAYS.forEach(function (n, i) { var q = [24 + i * 49.6, cy, 44, ch], now = i === d.today; if (now) spots[1] = q; if (now || d.days[i] || ahead[i]) s3 += storyBox(q, now ? 'hot' : d.days[i] ? '' : 'plan'); s3 += '<p class="fz-d' + (now ? ' on' : '') + '" style="--x:' + q[0].toFixed(1) + 'px;top:' + (cy + ch + 8).toFixed(1) + 'px">' + n.slice(0, 3) + '</p>'; });
    s3 += storyAt('fz-n', ny, d.weekVolume ? d.weekVolume.toLocaleString() : String(d.weekCount), 'b').replace('<b', '<b data-fit="342,140"') + storyAt('fz-t', ny + 144, d.weekVolume ? 'kg lifted this week' : (d.weekCount === 1 ? 'workout' : 'workouts') + ' this week');
    sc.push(s3);
    // 4. the year
    var big4 = 140 + tall * 0.3, gy = 104 + big4 + tall * 0.1, yw = 294 / 13, yh = yw * A, step = yh + 8, s4 = storyAt('fz-n', 52, d.total.toLocaleString(), 'b').replace('<b', '<b data-fit="342,' + big4 + '"') + storyAt('fz-t', 56 + big4 * 0.95, d.first ? 'Your first workout is in' : (d.total === 1 ? 'workout' : 'workouts') + (d.full ? ' in the last 52 weeks' : ' since you started'));
    d.weeks.forEach(function (n, i) { var q = [24 + i % 13 * (yw + 4), gy + Math.floor(i / 13) * step, yw, yh]; if (i === d.now) { spots[2] = q; s4 += storyBox(q, 'hot'); } else s4 += storyBox(q.concat(n ? '<u style="height:' + Math.max(20, Math.round(n / d.max * 100)) + '%"></u>' : ''), 'wk'); });
    sc.push(s4 + storyAt('fz-t fz-dim fz-key', gy + 4 * step + 4, d.first ? 'Each block is a week. Red is this one.' : 'Each block is a week. Fuller means more workouts.'));

    closeStory();
    var el = document.createElement('div'); el.className = 'fz';
    el.innerHTML = '<div class="fz-in" role="dialog" aria-modal="true" aria-label="Workout saved" aria-describedby="fz-say"><p class="sr-only" id="fz-say">' + esc(label + ': ' + (b.kind === 'sets' ? '' : b.name + ', ') + big + ' ' + unit + '. ' + h.name + ': ' + plural(d.sets, 'set') + (d.volume ? ', ' + d.volume.toLocaleString() + ' kg' : '') + '. This week: ' + plural(d.weekCount, 'workout') + '. ' + (d.full ? 'Last 52 weeks: ' : 'Since you started: ') + plural(d.total, 'workout') + '.') + '</p>' +
      '<div class="fz-stage" aria-hidden="true" style="width:' + W + 'px;height:' + H + 'px">' + sc.map(function (x, i) { return '<div class="fz-s" data-s="' + i + '">' + x + '</div>'; }).reverse().join('') + '</div><button type="button" class="lx-b fz-go">Skip</button></div>';
    document.body.appendChild(el); document.documentElement.classList.add('fz-on');
    $$('[data-fit]', el).forEach(function (n) { var v = n.dataset.fit.split(','); n.style.fontSize = v[1] + 'px'; var size = Math.min(+v[1], Math.floor(v[1] * v[0] / n.offsetWidth * 0.99)); if (size < 42) n.classList.add('two'); n.style.fontSize = Math.max(36, size) + 'px'; if (v[1] === '250') n.style.top = Math.round(H * 0.3 + (250 - size) * 0.9) + 'px'; }); // a long name takes two lines
    var me = story = { el: el, z: 0, run: 0, W: W, H: H, spots: spots, sc: $$('.fz-s', el).reverse(), go: $('.fz-go', el), after: after, born: performance.now() };
    fitStory(); drawStory(0); me.go.focus({ preventScroll: true });
    el.addEventListener('click', function (e) { if (story !== me || performance.now() - me.born < 300) return; if (me.z < 3) { me.run++; manGone(me); drawStory(3); } else if (e.target.closest('.fz-go')) closeStory(true); }); // the first moment belongs to the tap that finished the workout
    el.addEventListener('mousedown', function (e) { e.preventDefault(); }); // a stray tap never takes the keyboard off the button
    if (!playMan(me, h, b)) playStory(me); return true;
  }
  /* First the man of Progress: the sets of each exercise fly into the muscle they trained, and the picture goes on into the muscle
     of your best set, where its red becomes the first screen. Three seconds or so, and a tap skips it. Only if he is loaded. */
  function manGone(me) { if (me.man) { me.man.remove(); me.man = null; } }
  function playMan(me, h, b) {
    var acts = (h.exercises || []).map(function (e) { return { name: e.name, n: workingSets(e).length, id: BODY_MUSCLES.indexOf(group(e.name)) + 1 }; }).filter(function (a) { return a.n && a.id; }), behind = function (a) { return [2, 5, 7, 8, 9].indexOf(a.id) >= 0 ? 1 : 0; }, best = acts.find(function (a) { return a.name === b.name; }) || acts.slice().sort(function (x, y) { return y.n - x.n; })[0];
    if (!best || !canDots() || !window.LiftlyDots || !window.LiftlyDots.ready('body')) return false;
    acts = acts.filter(function (a) { return behind(a) !== behind(best); }).concat(acts.filter(function (a) { return behind(a) === behind(best); })); // he turns round once at most, and ends with the side of your best set
    var run = ++me.run, calm = !moves(), sets = BODY_MUSCLES.map(function () { return 0; }), el = document.createElement('div'), each = Math.min(440, 2200 / acts.length); el.className = 'fz-man'; el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<p class="fz-man-top">Workout saved</p><div class="dt-turn"></div><p class="fz-man-say"></p>'; $('.fz-in', me.el).insertBefore(el, me.go); me.man = el;
    var on = function () { return story === me && me.run === run; }, hold = function (ms, then) { setTimeout(function () { if (on()) then(); }, ms); };
    var draw = function (more) { return window.LiftlyDots.show(el, Object.assign({ kind: 'body', sets: sets.slice(), pick: 0, soft: true }, more)); }, end = function () { if (!on()) return; manGone(me); playStory(me); };
    var say = function (n, t) { $('.fz-man-say', el).innerHTML = '<b>' + n + '</b><span>' + (n === 1 ? 'set' : 'sets') + '<small>' + esc(t) + '</small></span>'; };
    if (calm) { acts.forEach(function (a) { sets[a.id - 1] += a.n; }); say(acts.reduce(function (n, a) { return n + a.n; }, 0), h.name); draw({ face: best.id }).then(function () { hold(1400, end); }).catch(end); return true; }
    var step = function (i) {
      var a = acts[i]; if (!a) { hold(600, function () { draw({ into: best.id }).catch(end); el.classList.add('in'); hold(480, end); }); return; }
      sets[a.id - 1] += a.n; say(a.n, a.name); draw({ land: [a.id] }).catch(end); hold(each, function () { step(i + 1); });
    };
    draw({ face: acts[0].id }).then(function () { hold(520, function () { step(0); }); }).catch(end); return true;
  }
  function fitStory() { var s = story; if (!s) return; var f = Math.min(innerWidth / s.W, innerHeight / s.H), st = $('.fz-stage', s.el); st.style.transform = 'translate(-50%,-50%) scale(' + f + ')'; s.go.style.width = Math.round(342 * f) + 'px'; s.go.style.bottom = 'calc(' + Math.round(Math.max(0, innerHeight - s.H * f) / 2 + 24) + 'px + env(safe-area-inset-bottom))'; }
  // z: 0 the set, 1 the workout, 2 the week, 3 the year. In between, the smaller picture shrinks around one fixed point into its block.
  function drawStory(z) {
    var s = story; if (!s) return; s.z = z;
    var i = Math.min(2, Math.floor(z)), q = s.spots[i], K = s.W / q[2], k = Math.pow(K, 1 - (z - i)), tx = q[0] * K / (K - 1) * (1 - k), ty = q[1] * K / (K - 1) * (1 - k), w = k * q[2];
    s.sc.forEach(function (e, j) { e.style.visibility = j === i || j === i + 1 ? 'visible' : 'hidden'; });
    s.sc[i + 1].style.transform = 'matrix(' + [k, 0, 0, k, tx, ty].join(',') + ')'; s.sc[i].style.transform = 'matrix(' + [w / s.W, 0, 0, w / s.W, tx + k * q[0], ty + k * q[1]].join(',') + ')';
    s.sc[i].style.setProperty('--o', i ? Math.max(0, Math.min(1, (170 - w) / 110)).toFixed(3) : 0); s.sc[i + 1].style.setProperty('--o', 0);
    s.el.classList.toggle('end', z === 3); var word = z === 3 ? 'Done' : 'Skip'; if (s.go.textContent !== word) s.go.textContent = word;
  }
  function playStory(me) {
    var run = ++me.run, calm = !moves(), on = function () { return story === me && me.run === run; };
    var hold = function (ms, then) { setTimeout(function () { if (on()) then(); }, ms); };
    var next = function () {
      var from = me.z; if (from >= 3) return;
      if (calm) { drawStory(from + 1); hold(1100, next); return; }
      var t0 = 0, step = function (now) { if (!on()) return; t0 = t0 || now; var t = Math.min(1, (now - t0) / 850), e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(2 - 2 * t, 3) / 2; drawStory(t === 1 ? from + 1 : from + e); if (t < 1) requestAnimationFrame(step); else hold(350, next); };
      requestAnimationFrame(step);
    };
    hold(calm ? 1100 : 700, next);
  }
  function closeStory(back) {
    var s = story; if (!s) return; story = null; s.el.remove(); document.documentElement.classList.remove('fz-on'); if (s.after) toast(s.after);
    if (back) { var b = $$('#view-training [data-action="finish"], .tab[data-view="training"]').find(function (x) { return x.offsetParent !== null; }); if (b) b.focus({ preventScroll: true }); }
  }
  window.addEventListener('resize', fitStory);

  /* ---------- Exercise picker (search filters an array and renders one list only) ---------- */
  function libraryNames() {
    var seen = {}, out = [];
    logger.customExercises.concat(exercises).forEach(function (n) { var k = n.toLowerCase(); if (!seen[k]) { seen[k] = true; out.push(n); } });
    return out;
  }
  var LIB_INDEX = null;
  function libIndex() {
    if (!LIB_INDEX || LIB_INDEX.length !== libraryNames().length) LIB_INDEX = libraryNames().map(function (n) { var g = group(n); return { name: n, group: g, hay: (n + ' ' + g).toLowerCase() }; });
    return LIB_INDEX;
  }
  function openPicker(mode, replaceId) {
    ui.picker = { mode: mode, replaceId: replaceId || null };
    ui.pickerQuery = ''; ui.pickerGroup = '';
    var el = $('#exercise-picker'), swap = mode === 'replace';
    if (!el) { el = document.createElement('div'); el.id = 'exercise-picker'; el.className = 'lp-backdrop'; document.body.appendChild(el); }
    var w = activeWorkout(), target = replaceId && w ? w.exercises.find(function (e) { return e.id === replaceId; }) : null;
    el.innerHTML = '<div class="lp-modal lx-dr' + (swap ? ' swap' : '') + '" role="dialog" aria-modal="true" aria-labelledby="lp-title"><div class="lx-dh"><h3 id="lp-title" class="lx-n">' + (swap ? 'Swap ' + esc(target ? target.name : 'exercise') : 'Add to ' + esc(w ? w.name : 'workout')) + '</h3><button type="button" class="lx-x" data-action="picker-close" aria-label="Close">' + ico('x') + '</button></div>' +
      (swap && target ? '<div class="lp-body"><div class="lp-when" role="group" aria-label="For how long"><button type="button" data-action="swap-when" data-when="today">Only today</button><button type="button" data-action="swap-when" data-when="plan">From now on</button></div><p class="lp-what" aria-live="polite"></p>' + similarHtml() : '') +
      '<input class="lp-search" type="search" data-picker-search placeholder="Search ' + libraryNames().length + ' exercises" aria-label="Search exercises by name or muscle group" autocomplete="off">' +
      '<div class="lp-chips" role="group" aria-label="Filter by muscle group"><button type="button" class="selected" aria-pressed="true" data-action="picker-group" data-group="">All</button>' + groups.map(function (g) { return '<button type="button" aria-pressed="false" data-action="picker-group" data-group="' + esc(g) + '">' + esc(g) + '</button>'; }).join('') + '</div>' +
      '<div class="lp-count" aria-live="polite"></div><div class="lp-list"></div>' + (swap && target ? '</div>' : '') +
      '<form class="lp-custom" data-form="custom-exercise"><input name="name" maxlength="60" placeholder="Not listed? Name your own" aria-label="Custom exercise name"><button class="lx-b quiet small" type="submit">Add custom</button></form></div>';
    remember();
    unshut(el); el.classList.add('open');
    if (swap && target) drawWhen();
    renderPickerList();
    setTimeout(function () { var i = (swap && $('.lp-near button', el)) || $('[data-picker-search]', el); if (i) i.focus({ preventScroll: true }); }, 30); // no keyboard over the suggestions
  }
  function pickerTarget() { var w = activeWorkout(); return ui.picker && ui.picker.replaceId && w ? w.exercises.find(function (e) { return e.id === ui.picker.replaceId; }) : null; }
  function drawWhen() { // for how long, and what that means for the one you leave
    var el = $('#exercise-picker'), w = activeWorkout(), t = pickerTarget(); if (!t) return;
    var keep = !!ui.picker.keep, f = standsFor(w, t) || t, n = (session(w).sets[t.id] || []).filter(function (x) { return x.done; }).length;
    $$('.lp-when button', el).forEach(function (b) { b.setAttribute('aria-pressed', (b.dataset.when === 'plan') === keep); });
    $('.lp-what', el).textContent = (n ? 'The ' + (n === 1 ? 'set' : n + ' sets') + ' you did stay' + (n === 1 ? 's' : '') + ' in this workout. ' : '') + (keep ? f.name + ' leaves your plan from now on.' : 'Next time ' + f.name + ' is back.');
  }
  // What can stand in for it: the same movement first, with what you last lifted
  function similarHtml() {
    var w = activeWorkout(), t = pickerTarget(); if (!t) return '';
    var f = standsFor(w, t), done = {}; logger.history.forEach(function (h) { (h.exercises || []).forEach(function (e) { if ((e.sets || []).some(function (x) { return x.done; })) done[String(e.name).toLowerCase()] = 1; }); });
    var eq = (app.build && app.build.equipment) || app.equipment, list = R.standIns(t.name, libIndex(), { done: done, group: group(t.name), only: eq, max: f ? 5 : 6, skip: w.exercises.map(function (e) { return e.name; }).concat(f ? f.name : []) });
    if (f) list.unshift({ name: f.name, gear: 'From your plan', done: false });
    if (!list.length) return '';
    return '<div class="lp-near"><h4 class="lp-h">Similar exercises</h4>' + list.map(function (x) {
      var p = x.done && previousSet(x.name, 0), last = p ? 'last ' + (num(p.weight) ? num(p.weight) + ' kg × ' : '') + p.reps : '';
      return pickRowHtml(x.name, [x.gear, last].filter(Boolean).join(', ').replace(/^l/, 'L'), 'Use');
    }).join('') + '</div><h4 class="lp-h">All exercises</h4>';
  }
  function pickRowHtml(name, small, word) { return '<div class="lp-item"><span><strong>' + esc(name) + '</strong><small>' + esc(small) + '</small></span><button type="button" data-action="pick-exercise" data-name="' + esc(name) + '"><span class="sr-only">' + esc(name) + ': </span>' + word + '</button></div>'; }
  function closePicker() { if (ui.picker) giveBack(); ui.picker = null; var el = $('#exercise-picker'); if (el) shut(el, function () { el.classList.remove('open'); el.innerHTML = ''; }); }
  function renderPickerList() {
    var el = $('#exercise-picker'); if (!el || !ui.picker) return;
    var q = ui.pickerQuery.trim().toLowerCase(), g = ui.pickerGroup;
    var terms = q.split(/\s+/).filter(Boolean);
    var w = activeWorkout(), inWorkout = {};
    if (w) w.exercises.forEach(function (e) { inWorkout[e.name.toLowerCase()] = true; });
    var tg = ui.picker.mode === 'replace' ? pickerTarget() : null;
    var found = libIndex().filter(function (x) { return (!g || x.group === g) && !(tg && x.name === tg.name) && terms.every(function (t) { return x.hay.indexOf(t) >= 0; }); });
    var LIMIT = 80, shown = found.slice(0, LIMIT);
    $('.lp-count', el).textContent = found.length ? (found.length > LIMIT ? 'Showing ' + LIMIT + ' of ' + found.length + '. Keep typing to narrow it down.' : found.length + ' exercise' + (found.length === 1 ? '' : 's')) : '';
    $('.lp-list', el).innerHTML = shown.map(function (x) {
      var added = inWorkout[x.name.toLowerCase()] && ui.picker.mode === 'add';
      return pickRowHtml(x.name, x.group, ui.picker.mode === 'replace' ? 'Use' : added ? 'Add again' : 'Add');
    }).join('') || '<p class="lp-empty">No matching exercises. Add it as a custom exercise below.</p>';
    $$('.lp-chips button', el).forEach(function (b) { var on = b.dataset.group === g; b.classList.toggle('selected', on); b.setAttribute('aria-pressed', on); });
  }
  // Swapping: the suggestions come first, and the search goes to the top once you use it
  document.addEventListener('focusin', function (e) { if (e.target.matches && e.target.matches('.swap [data-picker-search]')) { var b = e.target.closest('.lp-body'); setTimeout(function () { var h = b.querySelector('.lp-search'); b.scrollTop += h.nextElementSibling.getBoundingClientRect().top - h.offsetHeight - 14 - b.getBoundingClientRect().top; }, 0); } });
  var pickerSearch = debounce(function (v) { ui.pickerQuery = v; renderPickerList(); }, 70);
  // After a swap: Focus goes to its first open set, the Table shows its card, and the keyboard is there
  function focusOn(w, id) { var k = (session(w).sets[id] || []).findIndex(function (x) { return !x.done; }), e = w.exercises.find(function (q) { return q.id === id; }); if (e && trainMode() === 'live') { liveShut(); live.look = false; live.touch = true; } if (e && trainMode() !== 'table') setFocus(w, { e: e, si: Math.max(0, k), x: session(w).sets[id][Math.max(0, k)] }); }
  function landOn(id) {
    if (trainMode() === 'live') { var nb = $('.sg-name button') || $('.sg-act button'); if (nb) nb.focus({ preventScroll: true }); return; }
    var c = $('#view-training [data-ex="' + id + '"]'), b = $('#view-training [data-action="replace-ex"][data-eid="' + id + '"]');
    if (c && c.scrollIntoView) c.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); if (b) b.focus({ preventScroll: true });
  }
  function pickExercise(name) {
    var w = activeWorkout(); if (!w || !name) return;
    if (ui.picker && ui.picker.mode === 'replace' && pickerTarget()) {
      var t = pickerTarget(), f = standsFor(w, t) || t, keep = !!ui.picker.keep, now = swapExercise(w, t.id, name, keep); closePicker(); if (!now) return;
      save(); focusOn(w, now.id); renderTraining(); landOn(now.id);
      toast(now.name === f.name ? now.name + ' is back.' : keep ? now.name + ' is in your plan now.' : now.name + ' for today. Your plan keeps ' + f.name + '.');
      return;
    }
    var s = session(w), item = { id: uid('e'), name: name, sets: 3, reps: isCompound(name) ? '6-10' : '10-12', weight: '' };
    var lw = lastWeightFor(name);
    w.exercises.push(item);
    s.sets[item.id] = Array.from({ length: item.sets }, function () { return blankSet(item, lw); });
    closePicker(); save(); if (trainMode() === 'live') focusOn(w, item.id); renderTraining(); if (trainMode() === 'live') landOn(item.id);
    toast(name + ' added to ' + w.name + '.');
    var card = $('[data-ex="' + item.id + '"]'); if (card && card.scrollIntoView) card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  /* ---------- Movement cue overlay (kept from the original illustration) ---------- */
  function openCue(name) {
    var o = $('#liftly-exercise-demo'); if (!o) return;
    $('#led-title', o).textContent = name;
    $('.led-tip', o).textContent = cueText(name);
    remember(); unshut(o); restMan(); o.className = 'is-open ' + cueClass(name);
    var c = $('.led-close', o), move = manMove(name); if (c) c.focus();
    if (move) showMove(o, name, move);
  }
  /* The man in place of the figure, for the exercises he knows. The figure and its line of text come back when his files do not
     load, and stay when he cannot be drawn (an old browser, no 3D, a contrast theme); what to do is in words either way. */
  var noMan = false;
  function restMan() { if (window.LiftlyMoves) window.LiftlyMoves.close(); }
  function showMove(o, name, move) {
    var run = o.run = {}, open = function () { return o.run === run && o.classList.contains('is-open'); }, late, can = canDots() && !noMan;
    if (can) { o.classList.add('man'); late = setTimeout(function () { if (open()) o.classList.remove('man'); }, 2500); }
    loadFile('liftly-moves.js', 'LiftlyMoves').then(function () {
      if (!open()) return; window.LiftlyMoves.words(o, move[0], move[1]); o.classList.add('steps'); if (!can) return;
      return dotsFile().then(function () { return window.LiftlyDots.body(); }).then(function (body) {
        clearTimeout(late); if (!open()) return; $('.led-turn', o).setAttribute('aria-label', 'Turn the man: ' + name);
        try { window.LiftlyMoves.open(o, move[0], body); } catch (e) { noMan = true; throw e; } o.classList.add('man', 'lit');
      });
    }).catch(function (e) { clearTimeout(late); if (open()) o.classList.remove('man'); console.warn('Liftly: no picture,', e && e.message); });
  }
  function closeCue() { var o = $('#liftly-exercise-demo'); giveBack(); if (o) shut(o, function () { o.className = ''; o.run = null; restMan(); }); }

  /* ---------- Food & fuel ---------- */
  function foodChoices(q) {
    var terms = norm(q).split(' ').filter(Boolean);
    var list = foods.map(function (f, i) { return { f: f, i: i, hay: norm(f.name + ' ' + (f.aliases || []).join(' ')) }; }).filter(function (x) { return terms.every(function (t) { return x.hay.indexOf(t) >= 0; }); });
    var shown = list.slice(0, 40);
    return shown.map(function (x) { return '<div class="food-choice"><span>' + esc(x.f.name) + '<small>' + esc(x.f.detail) + ' · ' + x.f.kcal + ' kcal · ' + x.f.p + ' g protein</small></span><button type="button" data-action="food-pick" data-index="' + x.i + '">Use</button></div>'; }).join('') + (list.length > 40 ? '<div class="empty">' + (list.length - 40) + ' more. Keep typing to narrow.</div>' : '') || '<div class="empty">No foods match. Enter it by name and add macros from the label.</div>';
  }
  /* ---------- Food: one question on top ("how much is left?"), the answer to "what did you eat?" beside it ---------- */
  // Meals in the order of the day; entries from before meals had names come last.
  function slotGroups(meals) {
    return SLOTS.concat([['', 'Earlier entries']]).map(function (g) {
      var list = meals.filter(function (m) { return g[0] ? m.slot === g[0] : SLOTS.every(function (s) { return s[0] !== m.slot; }); });
      return { key: g[0] || 'other', name: g[1], list: list, t: mealTotals(list) };
    });
  }
  // The day as a bar: every meal is a block, as wide as its share of the target (or of what you ate, once you are over it).
  function dayBar(day, meals, target) {
    var all = mealTotals(meals).kcal, scale = Math.max(target, all, 1), at = 0;
    var groups = slotGroups(meals).filter(function (g) { return g.t.kcal > 0; });
    return '<div class="fh-load" data-daybar="' + day + '" role="img" aria-label="' + (groups.length ? groups.map(function (g) { return g.name + ' ' + Math.round(g.t.kcal).toLocaleString(); }).join(', ') : 'Nothing logged') + '. Target ' + target.toLocaleString() + ' kcal.">' + groups.map(function (g) {
      var w = g.t.kcal / scale * 100, h = '<div class="fh-seg" data-seg="' + g.key + '" data-at="' + at.toFixed(2) + '" data-w="' + w.toFixed(2) + '" style="left:' + at.toFixed(2) + '%;width:' + w.toFixed(2) + '%"><i></i><span><b>' + (g.key === 'other' ? 'Other' : g.name) + '</b>' + Math.round(g.t.kcal).toLocaleString() + '</span></div>';
      at += w; return h;
    }).join('') + (all > target ? '<u style="left:' + (target / scale * 100).toFixed(2) + '%"></u>' : '') + '</div>';
  }
  function fuelMacro(day, key, label, v, goal) {
    var k = 'f:' + day + ':' + key;
    return '<div class="fh-macro ' + key + '"><strong data-roll="' + k + '" data-to="' + Math.round(v) + '">' + Math.round(v).toLocaleString() + '</strong>' + meter(k, v / Math.max(1, goal)) + '<small><b>' + label + '</b> of ' + goal + ' g</small></div>';
  }
  function fuelNow(day, past, meals, tt, t) {
    var left = Math.round(t.calories - tt.kcal), over = !past && left < 0, shows = past ? Math.round(tt.kcal) : left, fib = Math.round(t.calories / 1000 * 14);
    return '<section class="liftly-todays-intake fh-now"><div class="fh-head"><h4>' + (past ? 'Eaten ' + (day === daysAgoKey(1) ? 'yesterday' : 'on ' + esc(fmtDate(day))) : over ? 'Calories over today' : 'Calories left today') + '</h4>' + dayNav(day) + '</div>' +
      '<div class="liftly-food-remaining' + (over ? ' over' : '') + '" data-roll="f:' + day + ':left" data-to="' + shows + '">' + Math.abs(shows).toLocaleString() + '<small class="sr-only"> kcal</small></div>' +
      dayBar(day, meals, t.calories) +
      '<p class="intake-state"><span><b>' + Math.round(tt.kcal).toLocaleString() + '</b> eaten</span><span>' + (past ? Math.abs(left).toLocaleString() + (left < 0 ? ' over' : ' under') + ' today’s target' : '<b>' + t.calories.toLocaleString() + '</b> target') + '</span></p>' +
      (t.source === 'default' ? '<p class="fh-setup">This is a placeholder target. <button type="button" class="hl-link" data-go="build">Set up Build</button></p>' : '') +
      '<div class="fh-macros">' + fuelMacro(day, 'protein', 'Protein', tt.p, t.protein) + fuelMacro(day, 'carbs', 'Carbs', tt.c, t.carbs) + fuelMacro(day, 'fat', 'Fat', tt.f, t.fat) + fuelMacro(day, 'fibre', 'Fibre', tt.fib, fib) + '</div></section>';
  }
  function presetsHtml() {
    return '<button type="button" class="fh-quick" data-action="preset" data-preset="bowl"><span>Breakfast bowl</span><small>Greek yogurt, oats and banana, 355 kcal</small><em>Add</em></button><button type="button" class="fh-quick" data-action="preset" data-preset="chicken"><span>Chicken &amp; rice</span><small>Chicken breast and rice, 393 kcal</small><em>Add</em></button>';
  }
  function manualPanel(day, editing) {
    return '<details class="fh-fold manual-food" data-manual-food' + (editing || ui.manualOpen ? ' open' : '') + '><summary>' + (editing ? 'Editing an entry' : HOSTED ? 'Label, photo or exact values' : 'Label or exact values') + '</summary>' +
      '<form id="fix-custom-food" class="liftly-portion-form' + (editing ? ' is-editing' : '') + '" novalidate>' +
      '<label class="liftly-food-label">Food name<input name="name" list="liftly-food-name-options" placeholder="e.g. paneer, 150 g rice, 2 eggs" autocomplete="off" required></label><datalist id="liftly-food-name-options">' + foods.map(function (f) { return '<option value="' + esc(f.name) + '">'; }).join('') + '</datalist>' +
      '<div class="liftly-portion-row"><label class="liftly-food-label">Amount<input name="amount" type="number" min="0.1" step="any" value="100" required></label><label class="liftly-food-label">Unit<select name="unit"><option value="g">grams (g)</option><option value="ml">milliliters (ml)</option><option value="piece">piece</option><option value="cup">cup</option><option value="tbsp">tablespoon</option><option value="tsp">teaspoon</option><option value="serving">serving</option></select></label><label class="liftly-food-label">Meal<select name="slot">' + SLOTS.map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === currentSlot() ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select></label></div>' +
      '<div class="liftly-food-estimate" id="fix-food-estimate"><strong>0 kcal</strong><span>0P · 0C · 0F</span></div><div class="liftly-food-match" id="fix-food-match" aria-live="polite">Type a food name and portion to estimate macros.</div>' +
      '<details class="liftly-manual-macros" open><summary>Macros for this portion <span class="macro-hint">editable</span></summary><p id="fix-macro-source" class="liftly-food-match"></p><div class="liftly-manual-grid"><label>Calories<input name="kcal" type="number" min="0" step="any" placeholder="kcal"></label><label>Protein (g)<input name="p" type="number" min="0" step="any" placeholder="g"></label><label>Carbs (g)<input name="c" type="number" min="0" step="any" placeholder="g"></label><label>Fat (g)<input name="f" type="number" min="0" step="any" placeholder="g"></label><label>Fibre (g)<input name="fib" type="number" min="0" step="any" placeholder="g"></label></div><button type="button" class="hl-link" data-action="food-reset" hidden>Reset to catalog values</button></details>' +
      (HOSTED ? '<section class="liftly-ai-box claude-food" aria-label="Estimate with Claude"><div class="liftly-ai-head"><b>Not in the list?</b></div><div class="claude-food-actions"><button class="button small ghost" type="button" data-action="claude-food">Estimate with Claude</button><label class="button small ghost photo-label">From a photo<input type="file" accept="image/*" data-food-photo hidden></label></div><p id="claude-food-status" aria-live="polite">' + (CLOUD ? 'Uses Claude AI.' : 'Uses Claude through your claude.ai account.') + ' Always check the values before adding.</p></section>'
        : '<section class="liftly-ai-box" aria-label="Optional on-device AI"><div class="liftly-ai-head"><b>On-device AI estimate</b></div><button class="button small ghost" id="liftly-ai-estimate" type="button">Estimate an unlisted food with AI</button><p id="liftly-ai-status" aria-live="polite">Free and private. Needs HTTPS + WebGPU. The first use downloads several hundred MB, and later use can work offline. The catalog works without it.</p></section>') +
      '<div class="food-form-actions"><button class="button lime" id="confirm-food-meal" type="submit">Add to ' + esc(dayName(day)) + '</button>' + (editing ? '<button class="button ghost" type="button" data-action="food-cancel">Cancel edit</button>' : '') + '</div><p class="food-save-notice" aria-live="polite"></p></form></details>';
  }
  function allFoodsPanel() {
    return '<details class="fh-fold fh-foods" data-keep="foodsOpen"' + (ui.foodsOpen ? ' open' : '') + '><summary>All ' + foods.length + ' foods</summary><div class="form-row"><input id="fix-food-search" type="search" placeholder="Search foods…" aria-label="Search foods" autocomplete="off" value="' + esc(ui.foodQuery) + '"></div><div id="fix-food-options" class="food-list">' + foodChoices(ui.foodQuery) + '</div>' +
      (usualFoods(ui.parse.slot).length ? '<h5>Saved meal ideas</h5>' + presetsHtml() : '') +
      '<p class="food-note">Values are typical estimates. Brands, recipes, cooking methods and portion weights vary, so use the label for packaged food. <a href="https://fdc.nal.usda.gov/" target="_blank" rel="noopener noreferrer">USDA FoodData Central</a></p></details>';
  }
  function targetPanel(day, t) {
    var l = learning(), trend = weightTrend28(), w = app.build && num(app.build.targetWeight) && t.valid;
    return '<section class="liftly-adaptive-fuel fh-target"><div class="fh-head"><h4>' + (t.source === 'default' ? 'Placeholder target' : 'Approved target') + '</h4></div><strong class="fh-big" data-roll="f:target" data-to="' + t.calories + '">' + t.calories.toLocaleString() + '</strong>' +
      '<p><b>' + t.protein + ' g</b> protein, <b>' + t.carbs + ' g</b> carbs, <b>' + t.fat + ' g</b> fat</p>' +
      (w ? '<p class="target-source">Goal: ' + num(app.build.weight).toFixed(1) + ' → ' + num(app.build.targetWeight).toFixed(1) + ' kg</p>' : '') +
      (t.source === 'default' ? '' : '<p class="fh-dim">' + (l.ready ? 'Learned from your complete days.' : 'An estimate from your Build setup.') + ' It changes only when you accept.</p>') +
      proposalsHtml() + microPanel() +
      '<details class="fh-fold" data-keep="targetOpen"' + (ui.targetOpen ? ' open' : '') + '><summary>How it is worked out</summary><p class="fh-dim">Complete food days and dated weigh-ins can suggest a change. Liftly proposes it with the reason; one day never changes anything. <a href="science.html#nutrition">Method</a></p>' +
      '<div class="liftly-research-stats"><div><small>Maintenance</small><strong>' + (t.maintenance ? t.maintenance.toLocaleString() + ' kcal' : '—') + '</strong><span>' + (l.ready ? 'Learned from your log' : t.valid ? 'Formula estimate, still learning' : 'Needs a Build setup') + '</span></div><div><small>Calibration</small><strong>' + Math.min(14, l.confirmedCount) + '/14</strong><span>Complete food days, and ' + Math.min(14, l.weighIns) + '/14 weigh-in days</span></div><div><small>Weight trend</small><strong>' + (trend == null ? 'Collecting' : signed(trend, 2) + ' kg/wk') + '</strong><span>Last 28 days</span></div></div>' + targetLogHtml() + '</details></section>';
  }
  /* ---------- Eaten and burned, as two towers of dots ----------
     Eaten is what you logged. Burned is an estimate and always called one: your daily burn (the same number as on Progress),
     for the part of the day that has passed. It changes no target and is saved nowhere. */
  function towerData(day) {
    var maint = energyBalance().maint, now = new Date(), part = day === today() ? (now.getHours() * 60 + now.getMinutes()) / 1440 : 1;
    var meals = slotGroups(dayMeals(day)).map(function (g, i) { return { id: i + 1, name: g.key === 'other' ? 'Earlier entries' : g.name, kcal: Math.round(g.t.kcal) }; }).filter(function (m) { return m.kcal > 0; });
    var eaten = Math.round(mealTotals(dayMeals(day)).kcal), burned = maint ? Math.round(maint * part) : null;
    return { day: day, meals: meals, eaten: eaten, burned: burned, whole: maint ? Math.round(maint) : null, burnId: 99, target: targets().calories, unit: Math.max(1, Math.ceil(Math.max(eaten, burned || 0) / 4600)) };
  }
  function towerSay(d) {
    var n = function (v) { return Math.round(v).toLocaleString(); }, now = d.day === today(), gap = d.eaten - d.burned, left = d.target - d.eaten, m = d.meals.filter(function (x) { return x.id === ui.tower; })[0], big, text, more;
    var goal = left < 0 ? n(-left) + ' over your target of ' + n(d.target) : n(left) + ' left of your ' + n(d.target) + ' target';
    if (m) { big = m.kcal; text = 'kcal, ' + m.name.toLowerCase(); more = Math.round(m.kcal / d.target * 100) + '% of today’s target'; }
    else if (ui.tower === d.burnId && d.burned != null) { big = d.burned; text = 'kcal burned' + (now ? ' so far' : ''); more = now ? 'An estimate, from ' + n(d.whole) + ' for a whole day' : 'An estimate for a whole day'; }
    else if (!d.eaten) { big = d.burned || 0; text = d.burned == null ? 'kcal eaten' : 'kcal burned' + (now ? ' so far' : ''); more = now ? 'Log a meal and the red tower grows.' : 'Nothing is logged for this day.'; }
    else if (d.burned == null) { big = d.eaten; text = 'kcal eaten'; more = 'Set up Build to see what you burn.'; }
    else { big = Math.abs(gap); text = gap ? (gap > 0 ? 'more eaten than burned' : 'more burned than eaten') : 'Eaten and burned are even'; more = now ? goal : n(d.eaten) + ' eaten, about ' + n(d.burned) + ' burned' + (dayState(d.day).state === 'incomplete' ? '. You marked this day as not fully logged.' : ''); }
    return '<b>' + n(big) + '</b><span>' + text + '<small>' + esc(more) + '</small></span>';
  }
  function towerList(d) {
    var top = Math.max.apply(null, [1, d.burned || 0].concat(d.meals.map(function (m) { return m.kcal; }))), now = d.day === today();
    var row = function (id, name, kcal, cls) { return '<li><button type="button" class="muscle-row' + cls + '" data-action="tower" data-tower="' + id + '" aria-pressed="' + (ui.tower === id) + '" aria-label="' + esc(name) + ', ' + kcal.toLocaleString() + ' kcal"><span>' + esc(name) + '</span><div><i style="transform:scaleX(' + (kcal / top).toFixed(3) + ')"></i></div><b>' + kcal.toLocaleString() + '</b></button></li>'; };
    return '<h4>Eaten' + (now ? ' today' : '') + '</h4>' + (d.meals.length ? '<ul class="dt-rows">' + d.meals.map(function (m) { return row(m.id, m.name, m.kcal, ''); }).join('') + '</ul>' : '<p class="fh-dim">Nothing logged' + (now ? ' yet' : '') + '.</p>') +
      '<h4>Burned' + (now ? ' so far' : '') + '</h4>' + (d.burned != null ? '<ul class="dt-rows">' + row(d.burnId, 'Estimate', d.burned, ' white') + '</ul>' : '<p class="fh-dim">Liftly estimates this from your Build setup. <button type="button" class="hl-link" data-go="build">Set up Build</button></p>') +
      '<p class="fh-dim">One dot is ' + (d.unit > 1 ? d.unit + ' calories' : 'one calorie') + ' and a ring is ' + d.unit * 100 + '. The part lifted off is the difference.' + (d.burned != null ? ' Burned is an estimate: your daily burn of ' + d.whole.toLocaleString() + (now ? ', for the part of the day that has passed.' : '.') : '') + '</p>';
  }
  function towerBand(day) {
    var d = towerData(day);
    return '<section class="dt-band fh-burn" data-at="' + (d.burned || 0) + '">' + dotPane('towers', '<div class="dt-top"><h4>Eaten and burned</h4></div>', towerSay(d), 'Turn the towers') + '<div class="dt-list">' + towerList(d) + '</div></section>';
  }
  function pickTower(id) {
    var host = $('#view-fuel'), band = $('.fh-burn', host); ui.tower = ui.tower === id ? 0 : id; if (!band) return;
    $$('[data-tower]', band).forEach(function (b) { b.setAttribute('aria-pressed', Number(b.dataset.tower) === ui.tower); });
    tell($('.dt-say', band), towerSay(towerData(foodDay()))); drawAgain('towers');
  }
  // The day goes on while Food stays open: now and then the burned side catches up, in place.
  function burnOn() {
    var band = $('#view-fuel .fh-burn'); if (ui.view !== 'fuel' || !band || !onToday() || document.visibilityState === 'hidden') return;
    var d = towerData(today()); if (d.burned == null || Math.abs(d.burned - num(band.dataset.at)) < 10) return;
    band.dataset.at = d.burned; var say = $('.dt-say', band), list = $('.dt-list', band); say.removeAttribute('aria-live'); say.innerHTML = towerSay(d); if (!list.contains(document.activeElement)) list.innerHTML = towerList(d); showDots($('#view-fuel'));
  }
  function renderFuel() {
    var host = $('#view-fuel'); if (!host) return;
    var day = foodDay(), past = !onToday(), meals = dayMeals(day), tt = mealTotals(meals), t = targets();
    if (refreshProposals()) save();
    var editing = ui.food.editIndex != null, back = dotFocus(host);
    host.innerHTML = '<div class="fuel-page"><h3 class="sr-only">Food & fuel</h3>' + (past ? '<p class="past-day" role="status"><span>You are looking at <b>' + esc(longDay(day)) + '</b>. Anything you add or change here is saved to that day.</span><button type="button" class="button small ghost" data-action="food-day" data-day="">Back to today</button></p>' : '') +
      '<div class="fh">' + fuelNow(day, past, meals, tt, t) + '<div class="fh-add">' + smartLogPanel() + manualPanel(day, editing) + myRecipesPanel() + allFoodsPanel() + '</div></div>' + towerBand(day) +
      '<div class="fh-three"><section class="todays-log"><div class="fh-head"><h4>Eaten ' + (past ? day === daysAgoKey(1) ? 'yesterday' : 'on ' + esc(fmtDateY(day)) : 'today') + '</h4><span class="panel-meta">' + (meals.length ? meals.length + ' entr' + (meals.length === 1 ? 'y' : 'ies') : '') + '</span></div>' + todayLogHtml(day) + dayStatesHtml(day) + '</section>' + foodHistoryPanel() + targetPanel(day, t) + '</div></div>';
    if (editing) fillFoodForm(app.meals[ui.food.editIndex] || ui.food.editRec);
    else updateFoodEstimate();
    if (back && $(back, host)) $(back, host).focus({ preventScroll: true });
    if (ui.view === 'fuel') { settle(host); settleLog(host, day); showDots(host); }
  }

  /* ---------- Log again: foods you log often, one tap ----------
     The last 30 days, foods usual for this meal first. The copy keeps the portion and numbers you saved.
     Too few of those: foods eaten twice or more at any time fill the list. */
  function usualFoods(slot) {
    var from = daysAgoKey(30), by = {};
    app.meals.forEach(function (m) {
      if (!m.date || m.date < from || m.source === 'quick' || !(num(m.kcal) > 0)) return;
      var k = [String(m.name).toLowerCase(), m.amount, m.unit].join('|'), g = by[k] = by[k] || { n: 0, here: 0, m: m };
      g.n++; if (m.slot === slot) g.here++; if (m.date >= g.m.date) g.m = m;
    });
    var list = Object.keys(by).map(function (k) { return by[k]; }).filter(function (g) { return g.n > 1; }).sort(function (a, b) { return b.here - a.here || b.n - a.n || String(a.m.name).localeCompare(b.m.name); }).slice(0, 5).map(function (g) { return g.m; }), have = {};
    if (list.length < 5) { list.forEach(function (m) { have[String(m.name).toLowerCase()] = 1; }); list = list.concat(F.pastFoods(app.meals, slot).filter(function (g) { return g.n > 1 && !have[String(g.name).toLowerCase()]; }).sort(function (a, b) { return b.here - a.here || F.mostEaten(a, b); }).slice(0, 5 - list.length).map(function (g) { return g.m; })); }
    return list;
  }
  function portionText(m) { var a = num(m.amount), u = m.unit || 'g'; return a > 0 ? (a % 1 === 0.5 ? (Math.floor(a) || '') + '½' : Math.round(a * 100) / 100) + ' ' + (a > 1 && /^(serving|piece|cup)$/.test(u) ? u + 's' : u) : ''; }
  function foodFacts(m) { var p = portionText(m); return (p ? esc(p) + ', ' : '') + Math.round(num(m.kcal)).toLocaleString() + ' kcal, ' + Math.round(num(m.p)) + ' g protein'; }
  function againRow(m) { return '<button type="button" class="fh-quick" data-action="food-again" data-index="' + app.meals.indexOf(m) + '" ' + keyAttr(m) + '><span>' + esc(m.name) + '</span><small>' + foodFacts(m) + '</small><em>Add</em></button>'; }
  function usualFoodsHtml() {
    if (typedMatches().found.length) return '<div class="log-again" hidden></div>'; // what you are typing comes first
    var list = usualFoods(ui.parse.slot), all = F.pastFoods(app.meals).length;
    return '<div class="log-again">' + (list.length ? '<h5>Log again</h5>' + list.map(againRow).join('') : '<h5>Quick add</h5>' + presetsHtml()) +
      (all > list.length ? '<button type="button" class="fd-all" data-action="past-foods"><span>' + (all === 1 ? 'Your past food' : 'All ' + all + ' past foods') + '</span>' + ico('chev') + '</button>' : '') + '</div>';
  }

  /* ---------- Past foods while you type ---------- */
  function typedMatches() {
    var P = ui.parse; if (P.busy || P.items.length || P.questions.length) return { start: 0, found: [] };
    return F.matchTyped(F.pastFoods(app.meals, P.slot), P.text);
  }
  function typedHtml(r) {
    var n = r.found.length; if (!n) return '';
    return '<h5>You have eaten ' + (n === 1 ? 'this' : 'these') + '</h5>' + r.found.slice(0, 4).map(function (g) { return againRow(g.m).replace('data-action', 'data-typed="1" data-action'); }).join('') +
      (n > 4 ? '<p class="fd-more">' + (n - 4) + ' more. Keep typing to narrow it down.</p>' : '');
  }
  function estimateLabel(r) { var P = ui.parse; return P.busy ? 'Estimating…' : P.items.length || P.questions.length ? 'Estimate again' : r.found.length && !r.start ? 'Estimate as new food' : 'Estimate'; }
  // Only the parts around the text box are drawn again, so the keyboard stays up and the cursor stays where it is.
  function showTyped() {
    var box = $('.fd-typed'), ag = $('.log-again'), b = $('[data-form="smart-food"] [type=submit]'); if (!box) return;
    var r = typedMatches(), html = typedHtml(r), n = r.found.length, say = $('.fd-say');
    if (box.innerHTML !== html) box.innerHTML = html;
    if (ag) ag.outerHTML = usualFoodsHtml();
    if (b) b.textContent = estimateLabel(r);
    if (say) { var t = n ? n + ' past food' + (n === 1 ? '' : 's') + ' found' : ''; if (say.textContent !== t) say.textContent = t; }
  }
  var typedSoon = debounce(showTyped, 80);

  /* ---------- Just added: change the amount, or take it back ---------- */
  var AMOUNTS = [[0.5, '½', 'Half the portion'], [1, '1', 'The portion'], [1.5, '1½', 'One and a half portions'], [2, '2', 'Two portions']];
  function justAdded() { // gone as soon as that entry is edited, removed, or another day or screen is opened
    var A = ui.added; if (!A || A.day !== foodDay()) return null;
    var m = app.meals.find(function (x) { return S.recId(x) === A.id; });
    return m && (m.updatedAt || '') === A.stamp ? m : null;
  }
  function addedHtml() {
    var m = justAdded(); if (!m) return '';
    return '<section class="fd-added" aria-label="Just added"><div class="fd-ah"><div><h5>' + esc(m.name) + ' added</h5><p>' + esc(slotLabel(m.slot)) + ', ' + foodFacts(m) + '</p></div><button type="button" class="button" data-action="food-undo" aria-label="Undo: take ' + esc(m.name) + ' out again">Undo</button></div>' +
      '<div class="fd-amt" role="group" aria-label="How much ' + esc(m.name) + '">' + AMOUNTS.map(function (a) { return '<button type="button" data-action="food-amount" data-f="' + a[0] + '" aria-pressed="' + (ui.added.f === a[0]) + '" aria-label="' + a[2] + '">' + a[1] + '×</button>'; }).join('') + '</div></section>';
  }
  // Food is drawn again after every change; the list of past foods, if open, follows, and the keyboard keeps its place.
  function drawFood(focus) {
    var list = function () { var a = $('.log-again:not([hidden])'); return a ? a.getBoundingClientRect().top : null; }, was = list();
    renderFuel(); renderPast();
    var now = list(); if (was != null && now != null && now !== was) window.scrollBy({ top: now - was, behavior: 'instant' }); // the list stays under your finger
    var host = ui.past ? $('#past-foods') : $('#view-fuel'), el = focus && host && $(focus, host); if (el) el.focus({ preventScroll: true });
    var card = host && $('.fd-added', host); if (card && !ui.past) card.scrollIntoView({ block: 'nearest', behavior: moves() ? 'smooth' : 'auto' });
  }
  function logAgain(el) {
    var i = pressed(app.meals, el), m = app.meals[i]; if (!m) return;
    var c = Object.assign({}, m, { id: uid('m'), date: foodDay(), slot: ui.parse.slot, at: new Date().toISOString() }); delete c.updatedAt; delete c.vxs; // a new entry, not the imported one
    if (el.dataset.typed) { var r = typedMatches(); ui.parse.text = ui.parse.text.slice(0, r.start).replace(/(?:[\s,;+&]|\b(?:and|with)\b)+$/i, ''); }
    app.meals.push(c); ui.added = { id: S.recId(c), day: c.date, f: 1, stamp: '', past: !!ui.past, base: JSON.parse(JSON.stringify(c)) };
    save(); drawFood('.fd-amt [aria-pressed=true]'); if (!ui.past) toast('Added ' + m.name + ' · ' + Math.round(num(m.kcal)) + ' kcal to ' + slotLabel(c.slot) + (onToday() ? '' : ', ' + dayName(foodDay())) + '.');
    once($$('.log-again .fh-quick').find(function (b) { return $('span', b).textContent === m.name; }), 'added', 900);
  }
  function setAdded(f) {
    var m = justAdded(), A = ui.added; if (!m || !AMOUNTS.some(function (a) { return a[0] === f; })) { toast('That entry was changed on another device.'); drawFood(); return; }
    if (A.f === f) return;
    var e = F.timesPortion(A.base, f); e.updatedAt = new Date().toISOString();
    app.meals[app.meals.indexOf(m)] = e; A.f = f; A.stamp = e.updatedAt;
    save(); drawFood('.fd-amt [data-f="' + f + '"]');
  }
  function undoAdded() {
    var m = justAdded(), at = m ? app.meals.indexOf(m) : -1; ui.added = null;
    if (at < 0) { toast('That entry was changed on another device.'); drawFood(); return; }
    noteGap(m); app.meals.splice(at, 1); if (ui.food.editIndex === at) resetFoodForm(); else followEdit();
    save(); drawFood(ui.past ? '[data-past-search]' : '.log-again button'); toast('Took out ' + m.name + '.');
  }

  /* ---------- All past foods (the same kind of pop-up as the exercise list) ---------- */
  function openPast() {
    ui.past = { q: '', by: 'often' };
    var el = $('#past-foods'); if (!el) { el = document.createElement('div'); el.id = 'past-foods'; el.className = 'lp-backdrop'; document.body.appendChild(el); }
    remember(); unshut(el);
    el.innerHTML = '<div class="lp-modal lx-dr" role="dialog" aria-modal="true" aria-labelledby="pf-title"><div class="lx-dh"><h3 id="pf-title" class="lx-n">Past foods</h3><button type="button" class="lx-x" data-action="past-close" aria-label="Close">' + ico('x') + '</button></div>' +
      '<input class="lp-search" type="search" data-past-search aria-label="Search your past foods" autocomplete="off">' +
      '<div class="lp-chips" role="group" aria-label="Order"><button type="button" data-action="past-by" data-by="often">Most eaten</button><button type="button" data-action="past-by" data-by="last">Latest first</button></div>' +
      '<p class="lp-count" role="status"></p><div class="lp-list"></div><div class="fd-slot" aria-live="polite"></div></div>';
    el.classList.add('open'); renderPast();
    setTimeout(function () { var x = $('.lx-x', el); if (x && ui.past) x.focus({ preventScroll: true }); }, 30); // not the search box: on a phone its keyboard would cover the list
  }
  function closePast() {
    if (!ui.past) return;
    giveBack(); ui.past = null;
    var b = $('.fd-all'); if (b && ui.view === 'fuel' && (!document.activeElement || document.activeElement === document.body || $('#past-foods').contains(document.activeElement))) b.focus({ preventScroll: true }); // Food was drawn again meanwhile: the button is a new one
    var el = $('#past-foods'); if (el) shut(el, function () { el.classList.remove('open'); el.innerHTML = ''; });
  }
  function renderPast() {
    var el = $('#past-foods'); if (!el || !ui.past) return;
    var all = F.pastFoods(app.meals), by = ui.past.by, LIMIT = 80;
    // The order is set when the list opens or you change it, so adding something does not move the rows under your finger.
    if (!ui.past.order) { ui.past.order = {}; all.slice().sort(by === 'last' ? function (a, b) { return String(b.last).localeCompare(String(a.last)) || F.mostEaten(a, b); } : F.mostEaten).forEach(function (g, i) { ui.past.order[g.key] = i; }); }
    var place = function (g) { var i = ui.past.order[g.key]; return i == null ? 1e6 : i; }, found = F.searchPast(all, ui.past.q).sort(function (a, b) { return place(a) - place(b); });
    $('.lp-search', el).placeholder = 'Search ' + all.length + ' food' + (all.length === 1 ? '' : 's');
    $('.fd-slot', el).innerHTML = ui.added && ui.added.past ? addedHtml() : ''; // at the foot, so the list does not move
    $('.lp-count', el).textContent = !found.length ? '' : (found.length > LIMIT ? 'Showing ' + LIMIT + ' of ' + found.length + '. ' : found.length + ' food' + (found.length === 1 ? '. ' : 's. ')) + 'Add puts it in ' + slotLabel(ui.parse.slot) + (onToday() ? '' : ', ' + dayName(foodDay())) + '.';
    $('.lp-list', el).innerHTML = found.slice(0, LIMIT).map(function (g) {
      return '<div class="lp-item"><span><strong>' + esc(g.name) + '</strong><small>' + foodFacts(g.m) + '. ' + (by === 'last' ? g.last === today() ? 'Today' : 'Last on ' + esc(fmtDateY(g.last)) : g.n === 1 ? 'Once' : g.n + ' times') + '</small></span><button type="button" data-action="food-again" data-index="' + app.meals.indexOf(g.m) + '" ' + keyAttr(g.m) + ' aria-label="Add ' + esc(g.name) + '">Add</button></div>';
    }).join('') || '<p class="lp-empty">' + (all.length ? 'You have not logged that yet. Close this and type it under “What did you eat?”.' : 'Nothing logged yet.') + '</p>';
    $$('.lp-chips button', el).forEach(function (b) { var on = b.dataset.by === by; b.classList.toggle('selected', on); b.setAttribute('aria-pressed', on); });
  }
  var pastSearch = debounce(function (v) { if (ui.past) { ui.past.q = v; renderPast(); } }, 70);

  /* ---------- Earlier days ---------- */
  function dayStep(k, n) { var d = new Date(k + 'T12:00:00'); d.setDate(d.getDate() + n); return R.localDay(d); }
  function longDay(k) { return new Date(k + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }) + (k.slice(0, 4) !== today().slice(0, 4) ? ' ' + k.slice(0, 4) : ''); }
  function openFoodDay(k, step) {
    var was = foodDay();
    ui.foodDay = /^\d{4}-\d{2}-\d{2}$/.test(k || '') && k < today() ? k : null;
    ui.added = null; resetFoodForm(); renderFuel(); window.scrollTo(0, 0);
    if (foodDay() !== was && moves()) $$('.liftly-food-remaining,.fh-load,.intake-state,.fh-macros,.fh-three .slot-group', $('#view-fuel')).forEach(function (el) { el.animate([{ transform: 'translateX(' + (foodDay() < was ? -28 : 28) + 'px)', opacity: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 240, easing: OUT }); });
    var b = step && $('.day-nav [data-step="' + step + '"]'); if (b && !b.disabled) b.focus({ preventScroll: true }); // the button was drawn again: keep the keyboard on it
  }
  function dayNav(k) {
    var label = k === today() ? 'Today' : k === daysAgoKey(1) ? 'Yesterday' : new Date(k + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    return '<div class="day-nav" role="group" aria-label="Food day"><button type="button" data-action="food-day" data-step="-1" aria-label="Previous day">‹</button><label><span aria-hidden="true">' + esc(label) + '</span><input type="date" data-food-day value="' + k + '" max="' + today() + '" aria-label="Choose a day"></label><button type="button" data-action="food-day" data-step="1" aria-label="Next day"' + (k === today() ? ' disabled' : '') + '>›</button></div>';
  }
  // "Did you log everything?" for the day on screen, then the count and the last seven days.
  function dayStatesHtml(k) {
    var st = dayState(k), n = dayActual(k).count, done = st.state === 'complete', part = st.state === 'incomplete' && !st.changed;
    var c = dayCounts(30), label = { complete: 'Complete', incomplete: 'Incomplete', unknown: 'Unknown' };
    var today7 = [];
    for (var i = 0; i < 7; i++) { var d = daysAgoKey(i), s = dayState(d), a = dayActual(d); today7.push('<div class="fd-row" data-fd-day="' + d + '"><span>' + esc(fmtDate(d)) + (i === 0 ? ', today' : '') + '<small>' + a.count + ' entr' + (a.count === 1 ? 'y' : 'ies') + ', ' + Math.round(a.kcal).toLocaleString() + ' kcal</small></span><em class="fd-state ' + s.state + '">' + label[s.state] + (s.changed ? ', entries changed' : '') + '</em><span class="fd-btns"><button type="button" class="button small ghost" data-action="day-state" data-day="' + d + '" data-state="complete"' + (a.count ? '' : ' disabled') + '>Complete</button><button type="button" class="button small ghost" data-action="day-state" data-day="' + d + '" data-state="incomplete">Incomplete</button><button type="button" class="button small ghost" data-action="day-state" data-day="' + d + '" data-state="unknown">Unknown</button></span></div>'); }
    return '<div class="fh-check fh-line"><h5>Did you log everything?</h5><div class="fd-actions"><button type="button" class="button small" ' + (k === today() ? 'data-action="confirm-food"' : 'data-action="day-state" data-day="' + k + '" data-state="complete"') + ' aria-pressed="' + done + '"' + (n ? '' : ' disabled') + '>Yes, complete</button><button type="button" class="button small" data-action="day-state" data-day="' + k + '" data-state="incomplete" aria-pressed="' + part + '">Not everything</button></div>' +
      '<p class="day-mark">' + (done ? '<b>Marked complete.</b> It counts toward your maintenance estimate.' : st.changed ? '<b>Changed since you marked it complete.</b> Mark it again if this is everything you ate.' : part ? '<b>Marked incomplete.</b> It is left out of your averages and maintenance estimate.' : 'Liftly learns only from days you mark complete. An unmarked day stays unknown.') + '</p></div>' +
      '<details class="fh-fold fd-list fh-line" data-keep="daysOpen"' + (ui.daysOpen ? ' open' : '') + '><summary>Review the last 7 days</summary><p class="fd-indicator fh-dim" data-fd-indicator>Last 30 days: <b>' + c.complete + ' complete</b>, ' + c.incomplete + ' incomplete, ' + c.unknown + ' unknown.</p>' + today7.join('') + '</details>';
  }
  function targetDeltaHtml(from, to) {
    var f = function (k, u) { return k + ' ' + (from[k] === to[k] ? '<b>' + to[k] + u + '</b>' : from[k] + u + ' → <b>' + to[k] + u + '</b>'); };
    return '<span>' + f('calories', ' kcal') + '</span><span>' + f('protein', ' g') + '</span><span>' + f('carbs', ' g') + '</span><span>' + f('fat', ' g') + '</span>';
  }
  var PROP_LABEL = { maintenance: 'maintenance', rate: 'rate of change', vacation: 'vacation', 'vacation-end': 'back from vacation' };
  function pendingProposals(kinds) { return Object.keys(research.proposals).map(function (k) { return research.proposals[k]; }).filter(function (p) { return p.status === 'pending' && (!kinds || kinds.indexOf(p.kind) >= 0); }); }
  function propAct(p) { // accept, edit or decline: the same three everywhere
    var editing = ui.propEdit === p.id, to = p.to;
    return (editing ? '<form class="prop-edit" data-form="prop-edit" data-id="' + esc(p.id) + '"><label>Calories<input name="calories" type="number" min="800" max="6000" step="25" value="' + to.calories + '" required></label><label>Protein g<input name="protein" type="number" min="20" max="400" value="' + to.protein + '" required></label><button class="button small lime" type="submit">Use my numbers</button><button type="button" class="button small ghost" data-action="prop-edit-cancel">Cancel</button></form>'
        : '<div class="prop-actions"><button type="button" class="button small lime" data-action="prop-accept" data-id="' + esc(p.id) + '">Accept</button><button type="button" class="button small ghost" data-action="prop-edit" data-id="' + esc(p.id) + '">Edit</button><button type="button" class="button small ghost" data-action="prop-decline" data-id="' + esc(p.id) + '">Decline</button></div>');
  }
  function propCardHtml(p, a) {
    var to = p.to;
    return '<div class="prop-card" data-proposal="' + esc(p.id) + '"><div class="prop-head"><b>Proposed change · ' + (PROP_LABEL[p.kind] || p.kind) + '</b><span>not applied yet</span></div><div class="prop-delta">' + targetDeltaHtml(targetSummary(a), to) + '</div><p class="prop-why">' + esc(p.why) + '</p>' +
      propAct(p) + '</div>';
  }
  function proposalsHtml() {
    var a = approvedTargets(); if (!a) return '<p class="prop-none">Save a Build setup to get personal targets. Until then these are placeholders.</p>';
    return pendingProposals().map(function (p) { return propCardHtml(p, a); }).join('');
  }
  function targetLogHtml() {
    var log = (app.targetLog || []).slice(-4).reverse();
    return log.length ? '<details class="prop-log"><summary>Target history (' + app.targetLog.length + ')</summary>' + log.map(function (e) { return '<div><b>' + esc(fmtDate(R.dateKey(e.at) || '')) + '</b> · ' + esc(e.action) + ' · ' + (e.to ? e.to.calories + ' kcal' : '') + (e.from && e.from.calories !== (e.to && e.to.calories) ? ' (was ' + e.from.calories + ')' : '') + '<small>' + esc(e.why || '') + '</small></div>'; }).join('') + '</details>' : '';
  }
  function recipeKcal(r) {
    var list = r.ings.map(function (g) { return { name: g.name, grams: g.grams }; }); if (r.fat && r.fat.grams > 0) list.push({ name: r.fat.name, grams: r.fat.grams });
    return F.sumIngredients(list);
  }
  function myRecipesPanel() {
    var ids = Object.keys(research.recipes || {}), rows = ids.map(function (id) { return research.recipes[id]; }).sort(function (x, y) { return String(y.updatedAt).localeCompare(String(x.updatedAt)); });
    if (!rows.length) return '<details class="fh-fold my-recipes" data-my-recipes data-keep="recipesOpen"' + (ui.recipesOpen ? ' open' : '') + '><summary>My recipes<span>none yet</span></summary><p class="sl-fine">When Liftly’s starter estimate is off, change the ingredients or oil and choose “Save as my version”. Next time you log it, your version is used. Earlier versions are never overwritten.</p></details>';
    return '<details class="fh-fold my-recipes" data-my-recipes data-keep="recipesOpen"' + (ui.recipesOpen ? ' open' : '') + '><summary>My recipes<span>' + rows.length + ' saved</span></summary>' + rows.map(function (r) {
      var k = recipeKcal(r), vers = (r.versions || []).slice().reverse();
      return '<div class="mr-row' + (r.archived ? ' archived' : '') + '" data-recipe="' + esc(r.id) + '"><div class="mr-top"><span><b>' + esc(r.name) + '</b><small>v' + (r.version || 1) + ' · ' + Math.round(r.serving.grams) + ' g serving · about ' + k.kcal + ' kcal · ' + k.p + ' P · ' + k.c + ' C · ' + k.f + ' F' + (r.fat && r.fat.grams ? ' · ' + r.fat.grams + ' g ' + esc(r.fat.name) : ' · no cooking fat') + (r.archived ? ' · archived' : '') + '</small></span><button type="button" class="button small ghost" data-action="recipe-archive" data-id="' + esc(r.id) + '">' + (r.archived ? 'Use again' : 'Archive') + '</button></div>' +
        (r.aliases && r.aliases.length ? '<small class="mr-alias">Also called: ' + esc(r.aliases.slice(0, 6).join(', ')) + '</small>' : '') +
        (vers.length ? '<details class="mr-vers"><summary>Earlier versions (' + vers.length + ')</summary>' + vers.map(function (v) { var vk = recipeKcal({ ings: v.ings, fat: v.fat }); return '<div class="mr-ver"><span>v' + v.v + ' · about ' + vk.kcal + ' kcal' + (v.fat && v.fat.grams ? ' · ' + v.fat.grams + ' g fat' : '') + '<small>' + esc(fmtDate(R.dateKey(v.at) || '')) + '</small></span><button type="button" class="button small ghost" data-action="recipe-restore" data-id="' + esc(r.id) + '" data-v="' + v.v + '">Restore as new version</button></div>'; }).join('') + '</details>' : '') + '</div>';
    }).join('') + '<p class="sl-fine">Your saved meals in the log keep the values they were saved with. Changing a recipe only affects what you log from now on.</p></details>';
  }
  function foodForm() { return $('#fix-custom-food'); }
  function setMacroFields(form, m) { form.elements.kcal.value = m ? m.kcal : ''; form.elements.p.value = m ? m.p : ''; form.elements.c.value = m ? m.c : ''; form.elements.f.value = m ? m.f : ''; if (form.elements.fib) form.elements.fib.value = m && m.fib != null ? m.fib : ''; }
  function readMacroFields(form) { var p = num(form.elements.p.value), c = num(form.elements.c.value), f = num(form.elements.f.value), k = form.elements.kcal.value === '' ? Math.round(p * 4 + c * 4 + f * 9) : num(form.elements.kcal.value); var fibV = form.elements.fib ? form.elements.fib.value : ''; return { kcal: Math.round(k), p: round1(p), c: round1(c), f: round1(f), fib: fibV === '' ? null : round1(num(fibV)) }; }
  function fillFoodForm(m) {
    var form = foodForm(); if (!form || !m) return;
    form.elements.name.value = m.name; form.elements.amount.value = m.amount || 1; form.elements.unit.value = m.unit || 'serving';
    setMacroFields(form, { kcal: Math.round(num(m.kcal)), p: round1(num(m.p)), c: round1(num(m.c)), f: round1(num(m.f)), fib: m.fib == null ? null : round1(num(m.fib)) });
    if (form.elements.slot) form.elements.slot.value = SLOTS.some(function (x) { return x[0] === m.slot; }) ? m.slot : currentSlot();
    ui.food.base = { amount: num(m.amount) || 1, unit: m.unit || 'serving', label: m.source === 'ai' ? 'ai' : '', macros: { kcal: num(m.kcal), p: num(m.p), c: num(m.c), f: num(m.f), fib: m.fib == null ? null : num(m.fib) } };
    ui.food.originalName = m.name; ui.food.override = false;
    updateFoodEstimate(true);
  }
  // Recompute the portion's macros. Typed macro values (override) are never overwritten.
  function updateFoodEstimate(skipRecalc) {
    var form = foodForm(); if (!form) return;
    var name = String(form.elements.name.value || '').trim(), food = matchFood(name);
    var portion = food ? portionFromName(name, food) : null;
    var useNamePortion = portion && portion.explicit && form.dataset.amountTouched !== 'true' && ui.food.editIndex == null && !ui.food.base;
    var amount = useNamePortion ? portion.amount : num(form.elements.amount.value), unit = useNamePortion ? portion.unit : form.elements.unit.value;
    var hint = $('#fix-food-match', form), src = $('#fix-macro-source', form), reset = $('[data-action="food-reset"]', form), btn = $('#confirm-food-meal', form);
    var editingSameFood = !!ui.food.base && name === ui.food.originalName;
    var ai = form.dataset.aiEstimate === 'true';
    if (!skipRecalc && !ui.food.override && !ai) {
      if (editingSameFood && unit === ui.food.base.unit && ui.food.base.amount > 0) {
        var k = amount / ui.food.base.amount, bm = ui.food.base.macros;
        setMacroFields(form, { kcal: Math.round(bm.kcal * k), p: round1(bm.p * k), c: round1(bm.c * k), f: round1(bm.f * k), fib: bm.fib == null ? null : round1(bm.fib * k) });
      } else if (food) setMacroFields(form, scaledFood(food, amount, unit));
      else if (form.dataset.autofilled === 'true') setMacroFields(form, null);
      form.dataset.autofilled = food || editingSameFood ? 'true' : 'false';
    }
    var m = readMacroFields(form);
    $('#fix-food-estimate', form).innerHTML = '<strong>' + m.kcal + ' kcal</strong><span>' + m.p + 'P · ' + m.c + 'C · ' + m.f + 'F</span>';
    var note = '';
    if (ai) note = 'On-device AI estimate. Check these values before saving.';
    else if (ui.food.override) note = 'You edited these values. They will be saved as typed.';
    else if (editingSameFood) note = unit === ui.food.base.unit ? 'Scaled from the ' + (ui.food.base.label === 'ai' ? 'AI estimate' : 'saved entry') + ' (' + ui.food.base.amount + ' ' + ui.food.base.unit + '). Check the values.' : 'Unit changed. Update the macros for this unit.';
    else if (food) note = 'Matched “' + food.name + '” · ' + amount + ' ' + unit + (useNamePortion ? ' (read from the name)' : '') + (unit === 'ml' ? ' · ml approximated as grams' : '') + ((unit === 'cup' && !food.gramsPerCup) || (unit === 'tbsp' && !food.gramsPerTbsp) || (unit === 'tsp' && !food.gramsPerTsp) ? ' · household measure uses a typical weight' : '') + (unit === 'piece' && !food.gramsPerPiece ? ' · no piece weight for this food, so 1 piece counts as 1 catalog portion' : '') + '.';
    else note = name ? 'Not in the catalog. Enter macros for this portion from the label, or try the on-device AI.' : 'Type a food name and portion to estimate macros.';
    if (hint) hint.textContent = note;
    if (src) src.textContent = food && !ui.food.override && !editingSameFood ? 'Catalog values scale with the amount. Type over any value to correct it.' : 'Type over any value to correct it.';
    if (reset) reset.hidden = !(food && (ui.food.override || ai));
    if (btn) btn.textContent = (ui.food.editIndex != null ? 'Save changes' : 'Add to ' + dayName(foodDay())) + (name ? ' · ' + m.kcal + ' kcal' : '');
  }
  /* ---------- Finding a record again ----------
     Sync can add, remove or reorder records while a list or an edit form is on screen, so buttons and edits name the
     record itself (data-key), and the position is only a hint. */
  function recordIndex(list, key, hint) {
    if (list[hint] && S.recId(list[hint]) === key) return hint;
    return list.findIndex(function (x) { return S.recId(x) === key; });
  }
  function keyAttr(x) { return 'data-key="' + esc(S.recId(x)) + '"'; }
  function pressed(list, el) { var i = recordIndex(list, el.dataset.key, Number(el.dataset.index)); if (i < 0) { toast('That entry was changed on another device.'); render(); } return i; }
  function editingFood() { return ui.view === 'fuel' && ui.food.editIndex != null; }
  function followEdit() { if (ui.food.editRec) ui.food.editIndex = recordIndex(app.meals, S.recId(ui.food.editRec), ui.food.editIndex); } // −1: deleted elsewhere
  function resetFoodForm() {
    ui.food = { editRec: null, editIndex: null, override: false, base: null, originalName: '' };
  }
  function saveFood(form) {
    var name = String(form.elements.name.value || '').trim(), food = matchFood(name);
    var portion = food ? portionFromName(name, food) : null;
    var amount = num(form.elements.amount.value), unit = form.elements.unit.value;
    if (portion && portion.explicit && !ui.food.override && ui.food.editIndex == null && !ui.food.base && form.dataset.amountTouched !== 'true') { amount = portion.amount; unit = portion.unit; }
    var m = readMacroFields(form), notice = $('.food-save-notice', form), hint = $('#fix-food-match', form);
    if (!name) { if (hint) hint.textContent = 'Enter a food name.'; form.elements.name.focus(); return; }
    if (!(amount > 0)) { if (hint) hint.textContent = 'Enter a portion amount above 0.'; form.elements.amount.focus(); return; }
    if (!(m.kcal || m.p || m.c || m.f)) { if (hint) hint.textContent = 'This food is not in the catalog. Add at least calories or one macro below.'; form.elements.kcal.focus(); return; }
    if (m.kcal > 10000 || m.p > 1000 || m.c > 1500 || m.f > 1000) { if (hint) hint.textContent = 'Those values look too large for one entry. Check the amount and unit.'; return; }
    followEdit();
    var old = ui.food.editRec, prevSource = old ? old.source : '';
    var source = form.dataset.aiEstimate === 'true' || (ui.food.base && ui.food.base.label === 'ai' && name === ui.food.originalName && !ui.food.override) ? 'ai' : food && (ui.food.override || prevSource === 'edited') ? 'edited' : food ? 'catalog' : (prevSource === 'ai' && !ui.food.override ? 'ai' : 'manual');
    var entry = { name: name, amount: amount, unit: unit, kcal: m.kcal, p: m.p, c: m.c, f: m.f, fib: m.fib == null ? undefined : m.fib, date: foodDay(), slot: form.elements.slot ? form.elements.slot.value : currentSlot(), source: source, food: food ? food.name : undefined };
    var wasEdit = !!old;
    if (wasEdit) {
      entry.id = S.recId(old); entry.updatedAt = new Date().toISOString();
      entry.date = old.date || today(); if (old.at) entry.at = old.at;
      if (old.est && name === old.name) entry.est = old.est; // keep the AI breakdown when only the amount changed
      if (old.source === 'ai' && name === old.name && !ui.food.override) entry.source = 'ai';
      if (ui.food.editIndex >= 0) app.meals[ui.food.editIndex] = entry; else app.meals.push(entry); // deleted on another device meanwhile: your edit keeps it
    }
    else { entry.id = uid('m'); app.meals.push(entry); ui.added = null; }
    resetFoodForm(); save(); renderFuel();
    var t = targets(), left = t.calories - mealTotals(dayMeals(foodDay())).kcal;
    var n = $('.food-save-notice'); if (n) n.textContent = (wasEdit ? 'Updated ' : 'Added ') + name + ' · ' + m.kcal + ' kcal · ' + (!onToday() ? 'saved to ' + dayName(foodDay()) : left >= 0 ? Math.round(left).toLocaleString() + ' kcal left' : Math.round(-left).toLocaleString() + ' kcal over');
  }
  function addPreset(kind) {
    var items = kind === 'bowl' ? [foods[0], foods[1], foods[4]] : [foods[3], foods[5]];
    var t = items.reduce(function (a, x) { a.kcal += x.kcal; a.p += x.p; a.c += x.c; a.f += x.f; return a; }, { kcal: 0, p: 0, c: 0, f: 0 });
    app.meals.push({ id: uid('m'), name: kind === 'bowl' ? 'Breakfast bowl' : 'Chicken & rice', amount: 1, unit: 'serving', kcal: t.kcal, p: round1(t.p), c: round1(t.c), f: round1(t.f), date: foodDay(), source: 'preset' });
    ui.added = null; save(); renderFuel(); toast('Added ' + (kind === 'bowl' ? 'Breakfast bowl' : 'Chicken & rice') + ' · ' + t.kcal + ' kcal');
  }

  /* ---------- Analytics helpers (all from your own logged data) ---------- */
  var MAJOR_MUSCLES = ['Chest', 'Back', 'Shoulders', 'Quads & legs', 'Hamstrings', 'Glutes & hips', 'Biceps', 'Triceps'];
  function daysAgoKey(n) { var d = new Date(); d.setDate(d.getDate() - n); return R.localDay(d); }
  function mondayKey(offsetWeeks) { var d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7 * (offsetWeeks || 0)); return R.localDay(d); }
  // Every average on every screen is built from these days: food was logged, the day is over, and you did not mark it incomplete.
  function averageDays(from, to) {
    var by = {}; if (!(to < today())) to = daysAgoKey(1);
    app.meals.forEach(function (m) { if (m.date && m.date >= from && m.date <= to) { var d = by[m.date] = by[m.date] || { key: m.date, kcal: 0, p: 0, list: [] }; d.kcal += num(m.kcal); d.p += num(m.p); d.list.push(m); } });
    return Object.keys(by).sort().map(function (k) { return by[k]; }).filter(function (d) { return d.kcal > 0 && dayState(d.key).state !== 'incomplete'; });
  }
  function mean(list, key) { return list.length ? list.reduce(function (n, d) { return n + d[key]; }, 0) / list.length : null; }
  // Bodyweight trend in kg a week: the 28-day figure from the bodyweight overview, so every screen shows the same number.
  function weightTrend28() { var a = bwAnalysis(); return a.rate ? a.rate.kgWeek : null; }
  function dailyIntake() { var by = {}; app.meals.forEach(function (m) { if (m.date) by[m.date] = (by[m.date] || 0) + num(m.kcal); }); return by; }
  function workingSets(e) { return (e.sets || []).filter(function (s) { return s.done && !/warm/i.test(s.type || ''); }); }
  function weekWorkouts() { var from = daysAgoKey(6); return logger.history.filter(function (h) { var k = R.dateKey(h.date); return k && k >= from; }); }
  function setsByMuscle(list) {
    var counts = {};
    list.forEach(function (h) { (h.exercises || []).forEach(function (e) { var n = workingSets(e).length; if (n) { var g = group(e.name); counts[g] = (counts[g] || 0) + n; } }); });
    return counts;
  }
  function weeklyMuscleSets() { return setsByMuscle(weekWorkouts()); }
  function topSetTrends() {
    var from = daysAgoKey(83), map = {};
    logger.history.slice().reverse().forEach(function (h) {
      var k = R.dateKey(h.date); if (!k || k < from) return;
      (h.exercises || []).forEach(function (e) {
        var top = Math.max.apply(null, [0].concat(workingSets(e).map(function (s) { return num(s.weight); })));
        if (top > 0) (map[e.name] = map[e.name] || []).push({ date: k, top: top });
      });
    });
    return Object.keys(map).map(function (n) {
      var pts = map[n], first = pts[0].top, last = pts[pts.length - 1].top;
      return { name: n, pts: pts, first: first, last: last, pct: first ? Math.round((last - first) / first * 100) : 0, count: pts.length };
    }).sort(function (a, b) { return b.count - a.count || b.last - a.last; }).slice(0, 6);
  }
  function weekStatus() {
    var mon = mondayKey(0), doneThisWeek = logger.history.filter(function (h) { return R.dateKey(h.date) >= mon; });
    var planned = vacationState().active ? [] : logger.workouts.filter(function (w) { return w.day; });
    var doneIds = {}; doneThisWeek.forEach(function (h) { doneIds[h.workoutId || h.name] = true; });
    var todayIdx = DAYS.indexOf(weekdayName());
    var pending = planned.filter(function (w) { return !doneIds[w.id] && !doneIds[w.name]; })
      .sort(function (a, b) { return ((DAYS.indexOf(a.day) - todayIdx + 7) % 7) - ((DAYS.indexOf(b.day) - todayIdx + 7) % 7); });
    return { done: doneThisWeek.length, planned: planned.length, next: pending[0] || null };
  }
  function consistencyGrid() {
    var start = new Date(mondayKey(11) + 'T12:00:00'), done = {}, firstUse = '';
    logger.history.forEach(function (h) { var k = R.dateKey(h.date); if (k) { done[k] = (done[k] || 0) + 1; if (!firstUse || k < firstUse) firstUse = k; } });
    if (app.build && app.build.savedAt) { var b = R.dateKey(app.build.savedAt); if (b && (!firstUse || b < firstUse)) firstUse = b; }
    var plannedDays = {}; logger.workouts.forEach(function (w) { if (w.day) plannedDays[w.day] = true; });
    var weeks = [], t = today();
    for (var w = 0; w < 12; w++) {
      var cells = [];
      for (var d = 0; d < 7; d++) {
        var day = new Date(start); day.setDate(start.getDate() + w * 7 + d);
        var k = R.localDay(day), state = done[k] ? 'done' : k > t ? 'future' : (plannedDays[DAYS[d]] && firstUse && k >= firstUse && k < t && !inVacation(k)) ? 'miss' : 'rest';
        cells.push({ key: k, state: state });
      }
      weeks.push(cells);
    }
    var streak = 0, wi = weeks.length - 1;
    if (!weeks[wi].some(function (c) { return c.state === 'done'; })) wi--;
    for (; wi >= 0 && weeks[wi].some(function (c) { return c.state === 'done'; }); wi--) streak++;
    var thisWeekPlanned = Object.keys(plannedDays).length;
    return { weeks: weeks, streak: streak, total: logger.history.length, thisWeek: weeks[11].filter(function (c) { return c.state === 'done'; }).length, plannedPerWeek: thisWeekPlanned, days: plannedDays };
  }
  // points: one per day, oldest first. Averages each point with the days before it, inside `days` days.
  function rollingAverage(points, days) {
    var from = 0, sum = 0, at = points.map(function (p) { return Math.round(Date.parse(p.date + 'T00:00:00Z') / 864e5); });
    return points.map(function (p, i) {
      sum += p.kg; while (at[i] - at[from] >= days) sum -= points[from++].kg;
      return { date: p.date, kg: sum / (i - from + 1) };
    });
  }
  function weightCaloriesChart(range) {
    var start = daysAgoKey(range - 1), t = today(), span = Math.max(1, R.dayCount(t, start));
    var a = bwAnalysis(), weights = a.days, inRange = weights.filter(function (w) { return w.date >= start; });
    var avg = rollingAverage(weights, 7).filter(function (w) { return w.date >= start; });
    var intake = dailyIntake(), kdays = Object.keys(intake).filter(function (k) { return k >= start && k <= t && intake[k] > 0; }).sort();
    var narrow = window.innerWidth < 650, tg = targets(), W = narrow ? 340 : window.innerWidth <= 1180 ? Math.min(860, window.innerWidth - 56) : Math.max(560, Math.min(860, window.innerWidth * 0.6)), H = narrow ? 230 : 300, L = 42, Rr = 48, top = 14, bottom = H - 26;
    var x = function (k) { return L + (R.dayCount(k, start) / span) * (W - L - Rr); };
    var wv = inRange.map(function (w) { return w.kg; }).concat(avg.map(function (w) { return w.kg; }));
    var lo = wv.length ? Math.min.apply(null, wv) - 0.4 : 0, hi = wv.length ? Math.max.apply(null, wv) + 0.4 : 1;
    var yw = function (v) { return top + (1 - (v - lo) / (hi - lo || 1)) * (bottom - top - 40); };
    var kmax = Math.max(tg.calories * 1.15, Math.max.apply(null, [0].concat(kdays.map(function (k) { return intake[k]; }))));
    var yk = function (v) { return bottom - (v / kmax) * 90; };
    var barW = Math.max(2, Math.min(14, (W - L - Rr) / (span + 1) * 0.7));
    var svg = '<svg class="wc-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Bodyweight and calories, last ' + range + ' days">' +
      '<line class="wc-target" x1="' + L + '" x2="' + (W - Rr) + '" y1="' + yk(tg.calories).toFixed(1) + '" y2="' + yk(tg.calories).toFixed(1) + '"></line>' +
      '<text class="wc-axis" x="' + (W - Rr + 4) + '" y="' + (yk(tg.calories) + 3).toFixed(1) + '">' + tg.calories + '</text>' +
      kdays.map(function (k) { return '<rect class="wc-bar" x="' + (x(k) - barW / 2).toFixed(1) + '" y="' + yk(intake[k]).toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + (bottom - yk(intake[k])).toFixed(1) + '"><title>' + fmtDate(k) + ': ' + Math.round(intake[k]) + ' kcal</title></rect>'; }).join('') +
      (wv.length ? '<text class="wc-axis" x="4" y="' + (yw(hi) + 9).toFixed(1) + '">' + hi.toFixed(1) + '</text><text class="wc-axis" x="4" y="' + (yw(lo)).toFixed(1) + '">' + lo.toFixed(1) + '</text>' : '') +
      inRange.map(function (w) { return '<circle class="wc-dot" cx="' + x(w.date).toFixed(1) + '" cy="' + yw(w.kg).toFixed(1) + '" r="3"><title>' + fmtDate(w.date) + ': ' + w.kg.toFixed(1) + ' kg</title></circle>'; }).join('') +
      (avg.length > 1 ? '<polyline class="wc-line" points="' + avg.map(function (w) { return x(w.date).toFixed(1) + ',' + yw(w.kg).toFixed(1); }).join(' ') + '"></polyline>' : '') +
      '<text class="wc-axis" x="' + L + '" y="' + (H - 6) + '">' + esc(fmtDate(start)) + '</text><text class="wc-axis" text-anchor="end" x="' + (W - Rr) + '" y="' + (H - 6) + '">Today</text></svg>';
    var fed = averageDays(start, t), avgKcal = fed.length ? Math.round(mean(fed, 'kcal')) : null;
    var change = avg.length > 1 && avg[avg.length - 1].date !== avg[0].date ? avg[avg.length - 1].kg - avg[0].kg : null;
    return { svg: svg, latestAvg: a.avg7.kg, change: change, avgKcal: avgKcal, kcalDays: fed.length, weighIns: inRange.length, empty: !inRange.length && !kdays.length };
  }
  function energyBalance() {
    var t = targets(), l = learning(), b = app.build, prior = b && R.buildValid(b) ? R.buildTargets(b).prior : null;
    var maint = l.ready ? l.value : prior, days = averageDays(daysAgoKey(14), daysAgoKey(1)), avg = mean(days, 'kcal');
    return { formula: prior, measured: l.ready ? l.value : null, learning: l, maint: maint, avgIntake: avg ? Math.round(avg) : null, loggedDays: days.length, kgWeek: avg && maint ? (avg - maint) * 7 / 7700 : null, target: t };
  }
  function signed(v, d) { v = Number(v.toFixed(d)); return (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v).toFixed(d); }

  // Progress: per exercise, the session top set by estimated 1RM over 12 weeks, the all-time best, latest against best,
  // and the PR history. Exercises with one session show a first record, not a trend. One lift is open at a time.
  function liftLine(pts, cls) {
    if (pts.length < 2) return '';
    var t0 = Date.parse(R.dateKey(pts[0].date)), t1 = Date.parse(R.dateKey(pts[pts.length - 1].date)), v = pts.map(function (p) { return p.top; }), hi = Math.max.apply(null, v), lo = Math.min(Math.min.apply(null, v), hi * 0.96), sp = hi - lo || 1; // under 4% never looks like a leap
    var p = pts.map(function (q, i) { return [t1 > t0 ? (Date.parse(R.dateKey(q.date)) - t0) / (t1 - t0) * 300 : i * 300 / (pts.length - 1), 50 - (q.top - lo) / sp * 44]; });
    p = p.filter(function (q, i) { return !i || q[0] > p[i - 1][0]; });
    return '<div class="' + cls + '" aria-hidden="true"><svg viewBox="0 0 300 54" preserveAspectRatio="none"><path d="' + smoothPath(p) + '"/></svg><i style="top:' + (p[p.length - 1][1] / 54 * 100).toFixed(1) + '%"></i></div>';
  }
  function topLifts() {
    var recs = prRecords(), from = daysAgoKey(83);
    return Object.keys(recs.exercises).map(function (k) { return recs.exercises[k]; }).filter(function (st) { return st.best; }).map(function (st) {
      var pts = st.sessions.filter(function (x) { return x.qualifies && R.dateKey(x.date) >= from; }).map(function (x) { return { top: x.qTop.e1rm, date: x.date }; });
      var lastQ = st.sessions.filter(function (x) { return x.qualifies; }).slice(-1)[0];
      return { st: st, pts: pts, last: lastQ ? lastQ.qTop : null, lastDate: lastQ ? lastQ.date : '', recent: pts.length };
    }).filter(function (x) { return x.recent > 0; }).sort(function (a, b) { return b.recent - a.recent || b.st.best.e1rm - a.st.best.e1rm; }).slice(0, 6);
  }
  /* The same lifts as mountains, as high as your best. The red top is how far that best rose in 12 weeks; a lift that is
     new in these weeks starts from its first session. */
  function peakData() {
    var from = daysAgoKey(83), one = function (v) { return Math.round(v * 10) / 10; }, since = '', old = false, list = topLifts().map(function (x) {
      var before = x.st.sessions.filter(function (q) { return q.qualifies && R.dateKey(q.date) < from; }).map(function (q) { return q.qTop.e1rm; }), to = one(x.st.best.e1rm), d = R.dateKey(x.pts[0].date);
      if (before.length) old = true; else if (!since || d < since) since = d;
      return { key: x.st.key, name: x.st.name, from: Math.min(to, one(before.length ? Math.max.apply(null, before) : x.pts[0].top)), to: to, label: to.toLocaleString() + ' kg' };
    }), high = Math.max.apply(null, [0].concat(list.map(function (l) { return l.to; })));
    return { lifts: list, ring: [0.5, 1, 2.5, 5, 10, 20, 50].find(function (r) { return high / r <= 42; }) || 100, gain: one(list.reduce(function (s, l) { return s + l.to - l.from; }, 0)), when: old || !since || since <= daysAgoKey(76) ? 'in 12 weeks' : 'since ' + shortDate(since) };
  }
  function peakSay(d) {
    var l = d.lifts.find(function (x) { return x.key === ui.liftOpen; }), one = function (v) { return (Math.round(v * 10) / 10).toLocaleString(); }, kg = function (v) { return one(v) + ' kg'; };
    if (l) return l.to > l.from ? '<b>' + one(l.to - l.from) + '</b><span>kg higher ' + d.when + '<small>' + esc(l.name) + ', from ' + kg(l.from) + ' to ' + kg(l.to) + '</small></span>' : '<b>' + one(l.to) + '</b><span>kg is your best<small>' + esc(l.name) + ', no higher yet ' + d.when + '</small></span>';
    return d.gain ? '<b>' + one(d.gain) + '</b><span>kg higher ' + d.when + '<small>' + (d.lifts.length > 1 ? 'Your best on ' + d.lifts.length + ' lifts, added up' : esc(d.lifts[0].name)) + '. Red is new</small></span>' : '<b>' + d.lifts.length + '</b><span>' + (d.lifts.length === 1 ? 'lift' : 'lifts') + ', each as high as your best<small>Beat one and its top turns red</small></span>';
  }
  function peaksBand() {
    var d = peakData(); return d.lifts.length ? '<section class="dt-band one pg-peaks">' + dotPane('peaks', '<div class="dt-top"><h4>Your best lifts</h4></div>', peakSay(d), 'Turn the mountains') + '</section>' : '';
  }
  function strengthPanel() {
    var list = topLifts();
    if (!list.length) return '<section class="pg-lifts none"><h4>Strength</h4><p class="pg-dim">Finish workouts with weights (1–10 reps) to see your estimated one-rep max, all-time bests and records.</p></section>';
    var rows = list.map(function (x, i) {
      var st = x.st, best = st.best, lat = x.last, pct = best.e1rm ? Math.round((lat.e1rm - best.e1rm) / best.e1rm * 1000) / 10 : 0, n = st.sessions.filter(function (q) { return q.qualifies; }).length, open = ui.liftOpen === st.key;
      var a = x.pts[0].top, z = x.pts[x.pts.length - 1].top, up = Math.round((z - a) / a * 100), num1 = Math.round(best.e1rm * 10) / 10;
      var hist = st.prs.slice().reverse().map(function (p) { return '<li><b>' + esc(kgTxt(p.weight) + ' × ' + p.reps) + '</b><span>' + prLabel(p.types) + ', ' + esc(shortDate(p.date)) + '</span><small>e1RM ' + esc(kgTxt(p.e1rm)) + '. ' + esc(prDetail(p).replace(/ · /g, '; ').replace(/^./, function (c) { return c.toUpperCase(); })) + '</small></li>'; }).join('');
      var reps = Object.keys(st.byReps).map(Number).sort(function (a, b) { return a - b; }).map(function (r) { return '<li><strong>' + esc(String(Math.round(num(st.byReps[r].weight) * 10) / 10)) + '</strong><small>kg × ' + r + '</small></li>'; }).join('');
      return '<div class="pg-lift' + (open ? ' open' : '') + '" data-lift="' + esc(st.key) + '"><button type="button" data-action="lift" data-key="' + esc(st.key) + '" aria-expanded="' + open + '" aria-controls="lift-' + i + '"><span>' + esc(st.name) + '</span><strong data-roll="lift:' + esc(st.key) + '" data-dec="' + (num1 % 1 ? 1 : 0) + '" data-to="' + num1 + '">' + num1.toLocaleString() + '</strong><small>kg max' + (n < 2 ? ', first record' : up > 0 ? ', up ' + up + '%' : up < 0 ? ', down ' + -up + '%' : ', level') + '</small>' + liftLine(x.pts, 'pg-mini') + '</button></div>' +
        '<div class="pg-lift-more" id="lift-' + i + '"' + (open ? '' : ' hidden') + '><div><h4>' + esc(st.name) + ', last 12 weeks</h4>' + (x.pts.length > 1 ? liftLine(x.pts, 'pg-big-line') + '<p class="pg-ends"><span>' + esc(shortDate(x.pts[0].date)) + ', ' + esc(kgTxt(a)) + '</span><span>' + esc(shortDate(x.pts[x.pts.length - 1].date)) + ', ' + esc(kgTxt(z)) + '</span></p>' : '') +
        '<p class="pg-dim">' + (n < 2 ? 'First record on ' + esc(shortDate(best.date)) + ': ' : 'All-time best ' + esc(kgTxt(best.e1rm)) + '. Latest ' + esc(kgTxt(lat.e1rm)) + ', ') + esc(kgTxt(lat.weight) + ' × ' + lat.reps) + (n < 2 ? '' : ' on ' + esc(shortDate(x.lastDate)) + ', ' + (pct >= 0 ? 'at your best' : Math.abs(pct).toFixed(1) + '% under your best')) + '.</p></div>' +
        '<div><h4>Best by reps</h4><ul class="pg-reps">' + reps + '</ul></div><div><h4>' + (st.prs.length ? st.prs.length + ' record' + (st.prs.length === 1 ? '' : 's') : 'Records') + '</h4>' + (hist ? '<ul class="pg-prs">' + hist + '</ul>' : '<p class="pg-dim">No records yet: the first session is your baseline.</p>') + '</div></div>';
    }).join('');
    return '<section class="pg-lifts" aria-label="Strength"><div class="pg-lift-grid" style="--n:' + list.length + '">' + rows + '</div>' +
      fold('e1rmOpen', 'What counts as a max and a record', '<p class="pg-dim">Estimated one-rep max (e1RM) from each session’s top set: completed working sets of 1–10 reps, RPE 6 or more, or no RPE. A record is a new best e1RM, or more weight than ever for that many reps. In the picture one ring of a mountain is ' + peakData().ring + ' kg, and the red top is how far your best rose in 12 weeks. <a href="science.html#loads">Method</a></p>') + '</section>';
  }
  // Your own check-ins, last 14 days. A day without one is left empty, not filled in.
  function readinessStrip() {
    var by = {}, from = daysAgoKey(13), n = 0; app.readinessLog.forEach(function (r) { if (r.date >= from && r.date <= today()) by[r.date] = r.value; });
    var cells = ''; for (var i = 13; i >= 0; i--) { var k = daysAgoKey(i), v = by[k]; if (v) n++; cells += '<span title="' + esc(fmtDate(k) + ': ' + (v || 'no check-in')) + '"><i class="' + (v === 'Low energy' ? 'lo' : v === 'Feeling great' ? 'hi' : v ? 'mid' : '') + '"></i></span>'; }
    return '<section class="ready-strip"><h4>How you felt, last 14 days</h4>' + (n ? '<div class="rs-row" role="img" aria-label="' + n + ' check-ins in 14 days">' + cells + '</div><p class="pg-dim">Low bar: low energy. Middle: ready. High: feeling great. ' + n + ' of 14 days checked in.</p>' : '<p class="pg-dim">Pick how you feel on Today and it builds up here.</p>') + '</section>';
  }
  function weekSquares(grid) { // the twelve weeks as squares, where there is no picture of the city
    var t = today(), days = DAYS.map(function (d, i) { return i; }).filter(function (i) { return grid.days[DAYS[i]] || grid.weeks.some(function (w) { return w[i].state === 'done' || w[i].state === 'miss'; }); });
    var n = grid.weeks.reduce(function (s, w) { return s + w.filter(function (c) { return c.state === 'done'; }).length; }, 0), kinds = {};
    var cells = days.map(function (i) { return '<span>' + DAYS[i].slice(0, 3) + '</span>' + grid.weeks.map(function (w) {
      var c = w[i], plan = grid.days[DAYS[i]], s = c.state === 'done' ? 'done' : c.state === 'miss' ? 'miss' : plan && c.key === t ? 'now' : plan && c.key > t && !inVacation(c.key) ? 'next' : 'rest'; kinds[s] = 1;
      return '<i class="cg-' + s + '" title="' + esc(fmtDate(c.key)) + ': ' + { done: 'workout', miss: 'planned, not logged', now: 'planned today', next: 'to come', rest: 'rest' }[s] + '"></i>'; }).join(''); }).join('');
    var key = [['done', 'Workout'], ['miss', 'Planned, not logged'], ['now', 'Today'], ['next', 'To come']].filter(function (k) { return kinds[k[0]]; }).map(function (k) { return '<span class="cg-l ' + k[0] + '">' + k[1] + '</span>'; }).join('');
    return '<div class="pg-squares"><div class="consistency" role="img" aria-label="' + n + ' workouts over the last 12 weeks" style="--rows:' + days.length + '">' + cells + '</div><p class="pg-legend">' + key + '</p></div>';
  }
  /* The same twelve weeks as a city: a workout is a building, a set is a floor with its lights on, the oldest stand in the middle.
     This week is red, and a planned day without a workout stays an empty plot. */
  function cityData(grid) {
    var from = grid.weeks[0][0].key, t = today(), mon = mondayKey(0), list = logger.history.map(function (h) {
      var n = 0; (h.exercises || []).forEach(function (e) { n += (e.sets || []).filter(function (x) { return x.done !== false; }).length; }); return { key: S.recId(h), day: R.dateKey(h.date), at: String(h.date), name: h.name, sets: Math.max(1, Math.round(num(h.sets)) || n), kg: num(h.volume) };
    }).filter(function (p) { return p.day && p.day >= from && p.day <= t; });
    var done = list.length, sets = list.reduce(function (s, p) { return s + p.sets; }, 0);
    grid.weeks.forEach(function (w) { w.forEach(function (c) { if (c.state === 'miss') list.push({ key: '', day: c.key, at: c.key, sets: 0 }); }); });
    list.sort(function (a, b) { return a.day < b.day ? -1 : a.day > b.day ? 1 : a.at < b.at ? -1 : 1; });
    list.forEach(function (p, i) { p.id = i + 1; p.hot = p.day >= mon && p.sets > 0; });
    return { list: list, done: done, sets: sets, per: Math.ceil(sets / 1400) || 1, pick: list.find(function (p) { return p.key && p.key === ui.plot; }) };
  }
  function citySay(d) {
    var p = d.pick, s = function (n) { return n === 1 ? 'set' : 'sets'; };
    return p ? '<b>' + p.sets + '</b><span>' + s(p.sets) + ' in ' + esc(p.name) + '<small>' + esc(longDay(p.day)) + (p.kg ? ', ' + Math.round(p.kg).toLocaleString() + ' kg lifted' : '') + '</small></span>' :
      '<b>' + d.done + '</b><span>' + (d.done === 1 ? 'workout' : 'workouts') + ' in 12 weeks<small>' + d.sets.toLocaleString() + ' ' + s(d.sets) + '. ' + (d.per > 1 ? 'A floor is ' + d.per + ' sets' : 'Every set is a floor') + '</small></span>';
  }
  function cityBand() {
    var grid = consistencyGrid(), week = weekStatus(), d = cityData(grid), title = grid.streak > 1 ? grid.streak + ' weeks in a row' : grid.streak ? '1 week in a row' : 'Your weeks', all = grid.total + ' workout' + (grid.total === 1 ? '' : 's');
    var now = '<p class="pg-week"><b>' + week.done + (week.planned ? ' of ' + week.planned : '') + '</b> workout' + ((week.planned || week.done) === 1 ? '' : 's') + ' this week</p>';
    if (!d.done) return '<section class="pg-weeks"><div class="pg-head"><h4>' + title + '</h4><span>' + all + '</span></div><p class="pg-dim">Finish a workout and your weeks build up here.</p>' + now + '</section>';
    var t = today(), mon = mondayKey(0), last = mondayKey(1), top = Math.max.apply(null, d.list.map(function (p) { return p.sets; })), short = function (k) { return new Date(k + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short' }); };
    var row = function (p) { return p.sets ? '<li><button type="button" class="muscle-row' + (p.hot ? '' : ' white') + '" data-action="plot" data-plot="' + esc(p.key) + '" aria-pressed="' + (d.pick === p) + '" aria-label="' + esc(p.name + ', ' + longDay(p.day) + ', ' + p.sets + (p.sets === 1 ? ' set' : ' sets')) + '"><span>' + esc(short(p.day)) + ', ' + esc(p.name) + '</span><div><i style="transform:scaleX(' + (p.sets / top).toFixed(3) + ')"></i></div><b>' + p.sets + '</b></button></li>' :
      '<li class="muscle-row none"><span>' + esc(short(p.day)) + '</span><small>' + (p.say || 'Planned, not logged') + '</small></li>'; };
    var week0 = d.list.filter(function (p) { return p.day >= mon; }), week1 = d.list.filter(function (p) { return p.day >= last && p.day < mon; });
    grid.weeks[11].forEach(function (c, i) { if (c.key >= t && c.state !== 'done' && grid.days[DAYS[i]] && !inVacation(c.key)) week0.push({ day: c.key, sets: 0, say: c.key === t ? 'Planned today' : 'To come' }); });
    var part = function (title, list) { return list.length ? '<h4>' + title + '</h4><ul class="dt-rows">' + list.map(row).join('') + '</ul>' : ''; };
    return '<section class="dt-band pg-city">' + dotPane('city', '<div class="dt-top"><h4>' + title + '</h4>' + (grid.total > d.done ? '<span>' + all + ' in all</span>' : '') + '</div>' + weekSquares(grid), citySay(d), 'Turn the city') +
      '<div class="dt-list">' + part('This week', week0) + part('Last week', week1) + now + '</div></section>';
  }
  function pickPlot(key) {
    var band = $('#view-progress .pg-city'); ui.plot = ui.plot === key ? '' : key; if (!band) return;
    $$('[data-plot]', band).forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.plot === ui.plot); });
    tell($('.dt-say', band), citySay(cityData(consistencyGrid()))); drawAgain('city');
  }
  /* ---------- Your body in dots: which muscles the last 7 days (or one day of them) trained ----------
     The words, numbers and list are the real thing and always there. The picture is liftly-dots.js and comes on top. */
  var BODY_MUSCLES = groups.slice(0, 11); // in the order the picture numbers them, from 1
  function bodyData() {
    var week = weekWorkouts(), days = [];
    week.forEach(function (h) { var k = R.dateKey(h.date); if (days.indexOf(k) < 0) days.push(k); });
    days.sort().reverse(); if (ui.bodyDay && days.indexOf(ui.bodyDay) < 0) ui.bodyDay = '';
    var list = ui.bodyDay ? week.filter(function (h) { return R.dateKey(h.date) === ui.bodyDay; }) : week;
    return { days: days.slice(0, 5), list: list, sets: setsByMuscle(list) };
  }
  function whichDay(k) { return k === today() ? 'today' : k === daysAgoKey(1) ? 'yesterday' : 'on ' + new Date(k + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long' }); }
  function bodySay(d) {
    var when = ui.bodyDay ? whichDay(ui.bodyDay) : 'in the last 7 days', m = ui.muscle ? BODY_MUSCLES[ui.muscle - 1] : '', n = m ? d.sets[m] || 0 : Object.keys(d.sets).reduce(function (s, k) { return s + d.sets[k]; }, 0), names = [], more;
    d.list.forEach(function (h) { if (!m) { if (names.indexOf(h.name) < 0) names.push(h.name); } else (h.exercises || []).forEach(function (e) { if (group(e.name) === m && workingSets(e).length && names.indexOf(e.name) < 0) names.push(e.name); }); });
    if (m) more = names.length ? names.join(', ') : 'Nothing trained it ' + when + '.';
    else if (!n) more = 'Finish a workout and the muscles you trained light up.';
    else more = (ui.bodyDay ? names.join(', ') + ', ' : '') + BODY_MUSCLES.filter(function (g) { return d.sets[g]; }).length + ' of ' + BODY_MUSCLES.length + ' muscles trained';
    return '<b>' + n + '</b><span>' + (n === 1 ? 'set ' : 'sets ') + (m ? 'for ' + esc(m.toLowerCase()) : when) + '<small>' + esc(more) + '</small></span>';
  }
  function dotPane(kind, top, say, turn, foot, cls) {
    return '<div class="dt-pane' + (cls ? ' ' + cls : '') + '" data-dots="' + kind + '">' + top + '<button type="button" class="button small ghost dt-look"' + (kind === 'body' ? '' : ' hidden') + '>See back</button><div class="dt-tags" aria-hidden="true"></div><div class="dt-turn" tabindex="0" role="slider" aria-label="' + turn + '" aria-valuemin="0" aria-valuemax="359" aria-valuenow="0" aria-valuetext="Front"></div>' +
      '<p class="dt-say">' + say + '</p>' + (foot || '') + '</div>';
  }
  function bodyBand() {
    var d = bodyData(), chip = function (k, text, name) { var on = (ui.bodyDay || '') === k; return '<button type="button" data-action="body-day" data-day="' + k + '" class="' + (on ? 'selected' : '') + '" aria-pressed="' + on + '" aria-label="' + esc(name) + '">' + esc(text) + '</button>'; };
    return '<section class="dt-band pg-body">' + dotPane('body', '<div class="dt-top"><h4>What you trained</h4>' + (d.days.length ? '<div class="range-chips" role="group" aria-label="Which workouts">' + chip('', '7 days', 'The last 7 days') + d.days.map(function (k) {
      return chip(k, k === today() ? 'Today' : new Date(k + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short' }), longDay(k) + ', ' + weekWorkouts().filter(function (h) { return R.dateKey(h.date) === k; }).map(function (h) { return h.name; }).join(', ')); }).join('') + '</div>' : '') + '</div>', bodySay(d), 'Turn the body') + musclesCard(d.sets) + '</section>';
  }
  function musclesCard(sets) {
    var order = MAJOR_MUSCLES.concat(BODY_MUSCLES.filter(function (g) { return MAJOR_MUSCLES.indexOf(g) < 0; }));
    var list = order.concat(Object.keys(sets).filter(function (g) { return order.indexOf(g) < 0; })).map(function (g, i) { return [g, sets[g] || 0, i]; }).sort(function (a, b) { return b[1] - a[1] || a[2] - b[2]; }), top = Math.max(ui.bodyDay ? 8 : 12, list[0][1]);
    return '<section class="pg-muscles"><div class="pg-head"><h4>Sets, ' + (ui.bodyDay ? whichDay(ui.bodyDay).replace(/^on /, '') : 'last 7 days') + '</h4></div>' + (Object.keys(sets).length ? '<ul class="muscle-list">' + list.map(function (x) {
      var id = BODY_MUSCLES.indexOf(x[0]) + 1, major = MAJOR_MUSCLES.indexOf(x[0]) >= 0 && !ui.bodyDay, share = x[1] / top, kind = 'muscle-row' + (!x[1] ? ' low none' : x[1] < 6 ? ' low' : '');
      var inside = '<span>' + esc(x[0]) + '</span><div><i data-bar="sets:' + esc(x[0]) + '" data-to="' + share.toFixed(3) + '" style="transform:scaleX(' + share.toFixed(3) + ')"></i>' + (major ? '<u style="left:' + (6 / top * 100).toFixed(1) + '%"></u>' : '') + '</div><b>' + x[1] + '</b>';
      return '<li>' + (id ? '<button type="button" class="' + kind + '" data-action="muscle" data-muscle="' + id + '" aria-pressed="' + (ui.muscle === id) + '" aria-label="' + esc(x[0]) + ', ' + x[1] + (x[1] === 1 ? ' set' : ' sets') + '">' + inside + '</button>' : '<div class="' + kind + '">' + inside + '</div>') + '</li>'; }).join('') +
      '</ul><p class="pg-legend">' + (ui.bodyDay ? '' : '<span class="m-six">6 sets</span>') + '<span class="m-many">6 or more</span><span class="m-low">1 to 5</span><span class="m-none">None</span></p>' : '<p class="pg-dim">Finish a workout to see your sets for each muscle group.</p>') +
      fold('setsOpen', 'Why 6 sets', '<p class="pg-dim">Counts completed, non-warm-up sets by each exercise’s main muscle group. A meta-analysis found more weekly sets per muscle gave more growth on average (<a href="https://pubmed.ncbi.nlm.nih.gov/27433992/" target="_blank" rel="noopener">Schoenfeld et al. 2017</a>). Groups under 6 sets are dark red. That mark is a Liftly default, not a rule.</p>') + '</section>';
  }
  // A tap on the body or on its row: the same muscle, shown in both. Another tap lets go.
  function pickMuscle(id) {
    var host = $('#view-progress'), band = $('.pg-body', host); ui.muscle = ui.muscle === id ? 0 : id; if (!band) return;
    $$('[data-muscle]', band).forEach(function (b) { b.setAttribute('aria-pressed', Number(b.dataset.muscle) === ui.muscle); });
    tell($('.dt-say', band), bodySay(bodyData())); drawAgain('body');
  }
  function showBodyDay(k) {
    var host = $('#view-progress'), band = $('.pg-body', host); ui.bodyDay = k; ui.muscle = 0; if (!band) return;
    band.outerHTML = bodyBand(); settle($('.pg-body', host)); showDots(host); $('.pg-body [data-day="' + k + '"]', host).focus({ preventScroll: true });
  }
  // The screen may be drawn again behind your back (another device, a new day): the keyboard stays on the same control.
  function dotFocus(host) {
    var a = document.activeElement; if (!a || !host.contains(a) || !a.closest('.dt-band')) return '';
    return a.dataset.muscle ? '[data-muscle="' + a.dataset.muscle + '"]' : a.dataset.tower ? '[data-tower="' + a.dataset.tower + '"]' : a.dataset.action === 'body-day' ? '.pg-body [data-day="' + a.dataset.day + '"]' : a.dataset.value && a.dataset.action === 'readiness' ? '[data-action="readiness"][data-value="' + a.dataset.value + '"]' : a.dataset.mark ? '[data-mark="' + a.dataset.mark + '"]' : a.dataset.bar ? '[data-bar="' + a.dataset.bar + '"]' : a.dataset.plot ? '[data-plot="' + (window.CSS && CSS.escape ? CSS.escape(a.dataset.plot) : a.dataset.plot) + '"]' : a.matches('.dt-turn,.dt-look') ? '[data-dots="' + a.closest('.dt-pane').dataset.dots + '"] .' + (a.matches('.dt-turn') ? 'dt-turn' : 'dt-look') : '';
  }
  // On a phone the list is below the picture: go up to what the tap did.
  function bringDots(el) {
    var band = el.closest('.dt-band'), pane = band && $('.dt-pane', band); if (!pane || band.classList.contains('plain') || window.innerWidth > 760 || pane.getBoundingClientRect().top > -60) return;
    pane.scrollIntoView({ block: 'start', behavior: canMove() ? 'smooth' : 'auto' });
  }
  function tell(el, html) { el.setAttribute('aria-live', 'polite'); el.innerHTML = html; } // read out because you asked for it, not each time the screen is drawn
  /* The picture. liftly-dots.js loads when one comes near the screen, and then stays. Without it (an old browser, no 3D, a
     contrast theme) the band closes up around its words and its list. */
  var dotsNear = null;
  var loading = {};
  function loadFile(src, there) { // once; without a connection the first time, the next one asks again
    return loading[src] = loading[src] || new Promise(function (ok, no) { if (window[there]) return ok(); var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { loading[src] = null; s.remove(); no(new Error(src + ' not loaded')); }; document.head.appendChild(s); });
  }
  function dotsFile() { return loadFile('liftly-dots.js', 'LiftlyDots'); }
  function dotsScene(kind) {
    if (kind === 'towers') return Object.assign(towerData(foodDay()), { kind: kind, pick: ui.tower || 0, onPick: pickTower });
    if (kind === 'rest') { var w = activeWorkout(); return restScene(w, session(w)); }
    if (kind === 'heart') return heartScene();
    if (kind === 'bar') return barScene();
    if (kind === 'climb') { var S = climbData(), kg = function (v) { return v.toLocaleString(); }; return { kind: kind, steps: S.steps, at: S.at, marks: S.marks, now: [kg(S.now), 'kg today'], start: S.now === S.from ? null : [kg(S.from), 'kg'], end: [kg(S.goal), 'kg'], pick: S.pick ? S.pick.id : 0, onPick: pickMark }; }
    if (kind === 'peaks') { var P = peakData(); return { kind: kind, lifts: P.lifts, ring: P.ring, pick: P.lifts.findIndex(function (l) { return l.key === ui.liftOpen; }) + 1, onPick: function (i) { var l = P.lifts[i - 1]; ui.liftOpen = l ? l.key : null; showLift(); } }; }
    if (kind === 'city') { var C = cityData(consistencyGrid()); return { kind: kind, plots: C.list, per: C.per, pick: C.pick ? C.pick.id : 0, onPick: function (i) { var p = C.list[i - 1]; pickPlot(p ? p.key : ui.plot); } }; }
    var sets = bodyData().sets; return { kind: kind, sets: BODY_MUSCLES.map(function (g) { return sets[g] || 0; }), pick: ui.muscle || 0, onPick: pickMuscle };
  }
  function showDots(host) {
    if (dotsNear) { dotsNear.disconnect(); dotsNear = null; } if (!host || !ui.inApp || host.id !== 'view-' + ui.view) return;
    var panes = $$('[data-dots]', host).filter(function (p) { return p.dataset.dots === 'rest' ? getComputedStyle(p).getPropertyValue('--rt').trim() : p.getClientRects().length; }); // the rest clock only where the styles give it room
    if (!canDots()) { panes.forEach(plainDots); return; }
    var go = function (pane) { drawDots(pane, function () { return dotsScene(pane.dataset.dots); }); };
    panes = panes.filter(function (p) { var r = p.getBoundingClientRect(); if (!window.LiftlyDots || r.top > innerHeight + 400 || r.bottom < -400) return true; go(p); return false; }); // those near the screen now, the others when you come near them
    if (!panes.length) return;
    dotsNear = new IntersectionObserver(function (l, near) { l.forEach(function (e) { if (e.isIntersecting) { near.unobserve(e.target); go(e.target); } }); }, { rootMargin: '400px 0px' }); panes.forEach(function (p) { dotsNear.observe(p); });
  }
  function drawAgain(kind) { // after a choice: only its own picture
    var pane = $('#view-' + ui.view + ' [data-dots="' + kind + '"]'); if (pane && window.LiftlyDots && pane.getClientRects().length) drawDots(pane, function () { return dotsScene(kind); });
  }
  function canDots() { return !(ui.noDots || !window.IntersectionObserver || !window.Promise || (sharpMq && sharpMq.matches)); }
  function dotBox(pane) { return pane.matches('.dt-pane') ? pane.parentNode : pane; }
  function plainDots(pane) { dotBox(pane).classList.add('plain'); }
  function drawDots(pane, scene) {
    if (!canDots()) { plainDots(pane); return; }
    dotsFile().then(function () { if (pane.isConnected && pane.getClientRects().length) return window.LiftlyDots.show(pane, scene()).then(function () { if (pane.isConnected) dotBox(pane).classList.add('lit'); }); }).catch(function (e) { if (window.LiftlyDots && (!window.LiftlyDots.state().view || !window.DecompressionStream)) ui.noDots = true; if (pane.isConnected) plainDots(pane); console.warn('Liftly: no picture,', e && e.message); });
  }
  function goalCard(g, eb) {
    var out = function (title, big, sub) { return '<h4>' + title + '</h4><p class="pg-when">' + big + '</p><p class="pg-dim">' + sub + '</p>'; }, top;
    if (g.reason) top = '<h4>Your goal</h4><p class="pg-dim">' + esc(g.reason) + '</p><button class="button small ghost" type="button" data-go="build">Open Build</button>';
    else {
      var p = g.a.projection, c = p.central, title = 'Goal ' + g.target + ' kg', y = c && c.date && c.date.slice(0, 4) !== today().slice(0, 4) ? c.date.slice(0, 4) + ', ' : '';
      if (p.status === 'reached') top = out(title, 'Reached', 'Your trend weight is there. Set the next target in Build when you are ready.');
      else if (p.status === 'paused') top = out(title, 'No date yet', 'It needs 6 weigh-in days covering at least 14 days in the last 4 weeks.');
      else if ((p.status === 'range' || p.status === 'open') && c) top = out(title, c === 'beyond' ? 'Over 2 years' : esc(fmtDate(c.date)), (y || '') + (y ? 'm' : 'M') + 'ost likely' + (p.provisional ? ', still a rough estimate' : '') + '. ' + (p.status === 'range' ? 'It could be ' + esc(rangeTxt(p.earliest)) + ' to ' + esc(rangeTxt(p.latest)) + '.' : 'Earliest ' + esc(rangeTxt(p.earliest)) + '; no reliable latest date yet.'));
      else top = out(title, 'No date yet', 'Your 4-week trend is flat or moving away from ' + g.target + ' kg.');
    }
    var ebLine = eb.maint ? (eb.avgIntake ? 'You ate about <b>' + eb.avgIntake.toLocaleString() + ' kcal</b> on ' + eb.loggedDays + ' logged day' + (eb.loggedDays === 1 ? '' : 's') + ' in the last two weeks (today excluded). At ' + eb.maint.toLocaleString() + ' kcal maintenance that predicts about <b>' + signed(eb.kgWeek, 2) + ' kg/week</b>.' + (eb.loggedDays < 10 ? ' With few logged days, treat this as rough.' : '') : 'Log food on a few full days to see what your current eating predicts.') : 'Save a Build setup to get a maintenance estimate.';
    return '<section class="pg-goal">' + top + (!eb.maint ? '' : '<div class="pg-maint"><strong data-roll="maint" data-to="' + eb.maint + '">' + eb.maint.toLocaleString() + '</strong><p class="pg-dim">kcal maintenance, ' + (eb.measured ? 'learned from your log' : 'a formula estimate') + '</p></div>') +
      fold('maintOpen', 'How it is worked out', '<p>' + ebLine + '</p><p class="pg-dim">Formula from Build: ' + (eb.formula ? eb.formula.toLocaleString() + ' kcal' : 'none yet') + '. Measured from your log: ' + (eb.measured ? eb.measured.toLocaleString() + ' kcal' + (eb.formula ? ', ' + signed(eb.measured - eb.formula, 0) + ' against the formula' : '') : 'needs data') + '.</p><p class="pg-dim">' + (eb.measured ? 'Learned from ' + eb.learning.observations.length + ' two-week window' + (eb.learning.observations.length === 1 ? '' : 's') + '. Food & Fuel targets use it.' : 'Measured maintenance unlocks at 14 confirmed food days and 14 weigh-in days spanning two weeks. You have ' + eb.learning.confirmedCount + ' and ' + eb.learning.weighIns + '.') + ' Bodyweight change can’t tell fat, muscle and water apart. <a href="science.html#nutrition">Method</a></p>') + '</section>';
  }
  function dataCard() {
    var signedIn = CLOUD && window.LiftlyCloud && window.LiftlyCloud.signedIn();
    return '<section class="pg-data"><div class="pg-head"><h4>Your data</h4><span class="activity-count">' + esc(syncLabel()) + '</span></div>' + (sync.status === 'error' && sync.errorText ? '<p class="sync-err-note">' + esc(sync.errorText) + '</p>' : '') + '<p class="pg-dim">' + (CLOUD ? (signedIn ? 'Signed in as ' + esc(window.LiftlyCloud.email()) + '. Your data syncs to every device where you sign in, and only you can read it.' : 'Not signed in. Your data is saved on this device only.') : HOSTED ? 'Signed in with your claude.ai account. Your Liftly data syncs to every device where you open this page, and only you can read it.' : 'Saved in this browser only. To move it to the online Liftly, export a backup here and import it there.') + '</p><div class="data-actions">' + (CLOUD ? (signedIn ? '<button type="button" class="button small ghost" data-action="sign-out">Sign out</button>' : '<button type="button" class="button small lime" data-action="sign-in">Sign in to sync</button>') + (window.LiftlyInstall && window.LiftlyInstall.available() ? '<button type="button" class="button small ghost" data-action="install-app">Install app</button>' : '') : '') + '<button type="button" class="button small ghost" data-action="make-safety">Save safety copy</button><button type="button" class="button small ghost" data-action="export-data">' + (IN_CLAUDE ? 'Copy backup' : 'Export backup (.json)') + '</button><label class="button small ghost">Import backup<input type="file" accept="application/json,.json" data-import hidden></label></div><p class="pg-dim" data-version></p><div class="safety-list" data-safety-list></div></section>';
  }
  /* ---------- Progress ---------- */
  function renderProgress() {
    var host = $('#view-progress'); if (!host) return;
    var range = ui.range || 28, chart = weightCaloriesChart(range), a = bwAnalysis(), rate = a.rate, g = goalCurve();
    var weightRows = app.weights.map(function (w, i) { return { w: w, i: i, k: R.dateKey(w.date) }; }).sort(function (a, b) { return (b.k || '').localeCompare(a.k || ''); }).map(function (x) {
      return '<div class="meal-row"><span><b>' + num(x.w.kg).toFixed(1) + ' kg</b><small>' + (x.k ? esc(fmtDateY(x.k)) + (x.w.at ? ', ' + esc(x.w.at) : '') : 'Undated entry (from an older version), not used in trends') + '</small></span><button type="button" class="meal-remove" data-action="remove-weight" data-index="' + x.i + '" ' + keyAttr(x.w) + ' aria-label="Remove weigh-in ' + num(x.w.kg).toFixed(1) + ' kg">×</button></div>';
    }).join('');
    var actRows = app.activities.map(function (a, i) { return { a: a, i: i }; }).sort(function (x, y) { return String(y.a.date || '').localeCompare(String(x.a.date || '')) || y.i - x.i; }).map(function (x) { return '<div class="meal-row"><span><b>' + activityLabel(x.a).replace(/ · /g, ', ') + '</b><small>' + esc(fmtDate(x.a.date)) + '</small></span><button type="button" class="meal-remove" data-action="remove-activity" data-index="' + x.i + '" ' + keyAttr(x.a) + ' aria-label="Remove activity">×</button></div>'; });
    var acts = actRows.slice(0, 8).join('') + (actRows.length > 8 ? fold('actsOpen', 'All activity', '<div class="progress-list">' + actRows.slice(8).join('') + '</div>', String(actRows.length)) : '');
    var ranges = '<div class="range-chips" role="group" aria-label="Chart range">' + [[7, '7 d', '7 days'], [28, '28 d', '28 days'], [90, '90 d', '90 days'], [365, '1 y', '1 year']].map(function (r) { return '<button type="button" data-action="range" data-range="' + r[0] + '" class="' + (range === r[0] ? 'selected' : '') + '" aria-pressed="' + (range === r[0]) + '" aria-label="' + r[2] + '">' + r[1] + '</button>'; }).join('') + '</div>';
    var moved = chart.change != null, big = a.latest ? '<div class="pg-big" data-roll="pg:' + (moved ? 'change' : 'kg') + '" data-to="' + (moved ? chart.change.toFixed(2) + '" data-dec="2" data-sign="1">' + signed(chart.change, 2) : a.latest.kg.toFixed(1) + '" data-dec="1">' + a.latest.kg.toFixed(1)) + '</div>' : '';
    var was = document.activeElement && host.contains(document.activeElement) ? document.activeElement : null, back = was && was.dataset.action === 'range' ? '[data-range="' + was.dataset.range + '"]' : was && was.dataset.action === 'lift' ? '[data-action="lift"][data-key="' + (window.CSS && CSS.escape ? CSS.escape(was.dataset.key) : was.dataset.key) + '"]' : dotFocus(host);
    var kept = arriving ? null : readingNow(host);
    host.innerHTML = '<div class="pg-page"><h3 class="sr-only">Your progress</h3><section class="pg-weight bw-panel' + (a.latest ? '' : ' none') + '"><div class="pg-top"><p><b>' + (moved ? 'Kilograms, ' + rangeName(range) : a.latest ? 'Kilograms, latest weigh-in' : 'Bodyweight') + '</b>' + (rate ? ' <span class="pg-rate">' + signed(rate.kgWeek, 2) + ' kg/wk, likely ' + signed(rate.lo, 2) + ' to ' + signed(rate.hi, 2) + '</span>' : a.latest ? ' <span class="pg-rate">The weekly rate needs more weigh-ins</span>' : '') + '</p>' + (a.latest ? ranges : '') + '</div>' +
      (a.latest ? big + weightHero(range, chart, a) : '<p class="pg-none">Log a morning weigh-in and your line starts here.</p>') + bwOverview(a, chart, range, weightRows) + '</section>' +
      bodyBand() + peaksBand() + strengthPanel() + cityBand() + '<div class="pg-two">' + readinessStrip() + goalCard(g, energyBalance()) + '</div>' + goalCurvePanel(g) +
      historyHtml().replace('class="hl-history', 'class="progress-history hl-history') + '<div class="pg-end"><section class="pg-acts"><div class="pg-head"><h4>Steps and cardio</h4><button class="text-link" type="button" data-go="today">Log on Today</button></div>' + (acts || '<p class="pg-dim">No steps or cardio logged yet.</p>') + '</section>' + dataCard() + '</div></div>';
    fillSafetyList(); showVersion();
    if (kept) keepReading(host, kept);
    if (back && $(back, host)) $(back, host).focus({ preventScroll: true });
    if (ui.view === 'progress') { settle(host); settleChart(host); if (!arriving) watch(host); showDots(host); }
  }
  // Which deployed commit this page is (from version.json, written at build time). Shown in Progress → Your data.
  function showVersion() {
    var el = $('[data-version]'); if (!el || !/^https?:$/.test(location.protocol) || !window.LIFTLY_CONFIG) return; // version.json exists only in a built site
    fetch('version.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (v) { if (v && v.commit) el.textContent = 'Version ' + String(v.commit).slice(0, 7); }, function () {});
  }

  /* ================= Sodium & potassium (typical values, estimates) ================= */
  // mg per 100 g (as eaten). First match wins, so specific names come before general ones.
  var MICRO = [
    [/peanut butter|nut butter/, 420, 650], [/protein powder|whey|isolate|casein/, 450, 650], [/sweet potato|shakarkand/, 50, 340],
    [/potato|aloo/, 8, 420], [/greek yog|skyr/, 40, 150], [/yog|curd|dahi|lassi|buttermilk|chaas/, 45, 155], [/paneer|cottage/, 35, 90],
    [/cheese/, 620, 100], [/butter/, 300, 25], [/ghee|oil/, 2, 3], [/milk/, 45, 150], [/egg|omelet|omelette/, 125, 135],
    [/tuna/, 250, 230], [/salmon|fish|mackerel|sardine|rohu|pomfret/, 70, 350], [/prawn|shrimp|crab/, 150, 200],
    [/chicken|turkey/, 75, 250], [/beef|steak|mutton|lamb|goat|pork|ham/, 70, 310], [/bacon|sausage|salami/, 1100, 300],
    [/tofu|soya|soy chunk|nutrela/, 20, 250], [/lentil|dal|daal|sambar|moong|toor|masoor/, 200, 330], [/chickpea|chana|rajma|kidney|bean|hummus/, 150, 360],
    [/peanut|almond|cashew|walnut|pista|nuts|seed|chia|flax/, 8, 650], [/oat|muesli|granola|cereal|cornflake/, 40, 380],
    [/roti|chapati|chapatti|paratha|naan|phulka|tortilla|wrap/, 330, 190], [/bread|toast|bun|bagel|pav/, 480, 150], [/dosa|idli|uttapam/, 260, 110],
    [/poha|upma|khichdi|pulao|biryani|fried rice/, 330, 140], [/pasta|noodle|macaroni|spaghetti/, 220, 90], [/rice|quinoa|couscous/, 5, 45],
    [/pizza|burger|sandwich|fries|nugget|samosa|pakora/, 520, 240], [/chips|crisps|namkeen|bhujia|popcorn/, 600, 800], [/biscuit|cookie|cracker|rusk|cake|brownie|muffin/, 380, 150],
    [/chocolate|candy|sweet|ice cream|gulab|ladoo|halwa|jalebi/, 60, 260], [/banana/, 1, 360], [/avocado/, 7, 485], [/coconut water/, 105, 250],
    [/apple|pear|grape|orange|mango|papaya|pineapple|melon|berry|berries|kiwi|peach|fruit|guava|pomegranate/, 2, 190],
    [/spinach|palak|broccoli|kale|cabbage|cauliflower|gobi|bhindi|okra|capsicum|pepper|carrot|beet|peas|beans|brinjal|baingan/, 40, 320],
    [/tomato|onion|cucumber|lettuce|salad|veg/, 10, 200], [/soup|curry|gravy|sabzi|masala/, 340, 220], [/juice|smoothie|shake/, 15, 200],
    [/coffee|tea|chai/, 3, 60], [/cola|soda|soft drink|energy drink/, 10, 3], [/sugar|honey|jaggery/, 5, 20], [/salt|pickle|achar|sauce|ketchup|soy sauce/, 1500, 200]
  ];
  var MICRO_DEFAULT = [150, 220];
  function entryGrams(m, food) {
    var amt = num(m.amount);
    if (food && amt > 0 && m.unit) return Math.max(1, portionFactor(food, amt, m.unit) * (Number(food.servingGrams) || 100));
    if (amt > 0 && (m.unit === 'g' || m.unit === 'ml')) return amt;
    return Math.max(10, num(m.kcal) / 1.5); // rough density fallback: ~1.5 kcal per gram
  }
  function entryMicro(m) {
    if (m.na != null || m.k != null) return { na: num(m.na), k: num(m.k), known: true };
    var name = String(m.food || m.name || '').toLowerCase(), food = matchFood(m.food || m.name);
    var row = MICRO.find(function (r) { return r[0].test(name); }), per = row ? [row[1], row[2]] : MICRO_DEFAULT;
    var g = entryGrams(m, food);
    return { na: per[0] * g / 100, k: per[1] * g / 100, known: !!row };
  }
  function microTotals(list) {
    var a = { na: 0, k: 0, n: 0, guessed: 0 };
    list.forEach(function (m) { var x = entryMicro(m); a.na += x.na; a.k += x.k; a.n++; if (!x.known) a.guessed++; });
    return a;
  }
  function microTargets() {
    var sex = app.build && app.build.sex;
    return { na: 2300, k: sex === 'female' ? 2600 : sex === 'male' ? 3400 : 3000 };
  }
  function microPanel() {
    var day = foodDay(), list = dayMeals(day), m = microTotals(list), mt = microTargets(), kg = function (v) { return Math.round(v).toLocaleString(); };
    return '<div class="micro-panel">' + (list.length ? '<p class="micro-row' + (m.na > mt.na ? ' over' : '') + '"><b>' + kg(m.na) + ' mg</b> sodium, ' + (m.na > mt.na ? 'over the limit of ' : 'limit ') + kg(mt.na) + '</p><p class="micro-row"><b>' + kg(m.k) + ' mg</b> potassium, aim ' + kg(mt.k) + '</p>' : '') +
      '<details class="fh-fold" data-keep="microOpen"' + (ui.microOpen ? ' open' : '') + '><summary>About sodium and potassium</summary>' +
      (list.length ? '<p class="progress-note">Sodium is an upper limit (about 2,300 mg a day); potassium is an adequate-intake target for ' + (app.build && app.build.sex ? 'your sex' : 'adults') + '. Estimated from typical values per food' + (m.guessed ? ', and rough for ' + m.guessed + ' unlisted ' + (m.guessed === 1 ? 'entry' : 'entries') : '') + '. Salt added at the table and cooking salt are mostly not counted, so real sodium is usually higher.</p>'
        : '<p class="progress-note">Log food to see sodium and potassium for this day.</p>') + '</details></div>';
  }

  /* ================= 30-day food history ================= */
  function foodHistory(n) {
    var by = {};
    app.meals.forEach(function (m) { if (m.date) (by[m.date] = by[m.date] || []).push(m); });
    var days = [], t = today(), tg = targets();
    for (var i = n - 1; i >= 0; i--) {
      var k = daysAgoKey(i), list = by[k] || [], tot = mealTotals(list), mic = microTotals(list);
      days.push({ key: k, list: list, kcal: tot.kcal, p: tot.p, c: tot.c, f: tot.f, na: mic.na, kmg: mic.k, logged: list.length > 0, today: k === t, state: dayState(k).state, confirmed: dayState(k).state === 'complete' });
    }
    var done = days.filter(function (d) { return d.logged && !d.today && d.kcal > 0 && d.state !== 'incomplete'; });
    var avg = function (key) { return done.length ? done.reduce(function (s, d) { return s + d[key]; }, 0) / done.length : null; };
    return { days: days, done: done, avgKcal: avg('kcal'), avgP: avg('p'), avgNa: avg('na'), avgK: avg('kmg'), proteinHit: done.filter(function (d) { return d.p >= tg.protein * 0.9; }).length, calHit: done.filter(function (d) { return Math.abs(d.kcal - tg.calories) <= tg.calories * 0.1; }).length, target: tg };
  }
  function foodHistoryPanel() {
    var h = foodHistory(30), tg = h.target, W = 600, H = 150, L = 6, Rr = 6, bottom = 130, top = 10;
    var kmax = Math.max(tg.calories * 1.25, Math.max.apply(null, [0].concat(h.days.map(function (d) { return d.kcal; })))), bw = (W - L - Rr) / 30;
    var y = function (v) { return bottom - v / kmax * (bottom - top); };
    var kind = function (d) { return d.today ? 'fh-today' : Math.abs(d.kcal - tg.calories) <= tg.calories * 0.1 ? 'fh-hit' : d.kcal > tg.calories ? 'fh-over' : 'fh-under'; };
    var tip = function (d) { return esc(fmtDate(d.key)) + ': ' + (d.logged ? Math.round(d.kcal).toLocaleString() + ' kcal · ' + round1(d.p) + ' g protein' : 'nothing logged'); };
    // The last 14 days: bone is within 10% of the target, red is today
    var two = h.days.slice(-14), hit14 = two.filter(function (d) { return d.logged && kind(d) === 'fh-hit'; }).length;
    var strip = '<div class="fh-14" role="img" aria-label="Calories per day, last 14 days. ' + hit14 + ' within 10% of the target.">' + two.map(function (d) { var r = d.kcal / kmax * 100; return '<span title="' + tip(d) + '"><i class="' + (d.logged ? kind(d) : 'fh-none') + '"' + (d.today ? ' data-bary="f:hist" data-to="' + r.toFixed(2) + '"' : '') + ' style="height:' + (d.logged ? r.toFixed(2) + '%' : '3px') + '"></i></span>'; }).join('') + '<u style="bottom:' + (tg.calories / kmax * 100).toFixed(2) + '%"></u></div>';
    var bars = h.days.map(function (d, i) {
      if (!d.logged) return '<rect class="fh-none" x="' + (L + i * bw + 1).toFixed(1) + '" y="' + (bottom - 2) + '" width="' + (bw - 2).toFixed(1) + '" height="2"></rect>';
      return '<rect class="fh-bar ' + kind(d) + '" x="' + (L + i * bw + 1).toFixed(1) + '" y="' + y(d.kcal).toFixed(1) + '" width="' + (bw - 2).toFixed(1) + '" height="' + (bottom - y(d.kcal)).toFixed(1) + '"><title>' + tip(d) + '</title></rect>';
    }).join('');
    var svg = '<svg class="fh-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Calories per day, last 30 days"><line class="wc-target" x1="' + L + '" x2="' + (W - Rr) + '" y1="' + y(tg.calories).toFixed(1) + '" y2="' + y(tg.calories).toFixed(1) + '"></line>' + bars + '</svg><p class="fh-ends"><span>' + esc(fmtDate(h.days[0].key)) + '</span><span>Target ' + tg.calories.toLocaleString() + '</span><span>Today</span></p>';
    var shown = ui.historyAll ? h.days.slice().reverse() : h.days.slice().reverse().slice(0, 8);
    var rows = shown.filter(function (d) { return d.logged && !d.today; }).map(function (d) {
      return '<details class="fh-day-row"><summary><span>' + esc(fmtDate(d.key)) + (d.confirmed ? ', complete' : d.state === 'incomplete' ? ', incomplete' : '') + '</span><b>' + Math.round(d.kcal).toLocaleString() + ' kcal</b><small>' + Math.round(d.p) + ' g protein, ' + Math.round(d.c) + ' carbs, ' + Math.round(d.f) + ' fat, sodium ' + Math.round(d.na).toLocaleString() + ', potassium ' + Math.round(d.kmg).toLocaleString() + ' mg</small></summary>' +
        d.list.map(function (m) { return '<div class="meal-row"><span>' + esc(m.name) + '<small>' + mealLine(m) + '</small></span><b>' + Math.round(num(m.kcal)).toLocaleString() + ' kcal</b></div>'; }).join('') +
        '<div class="fh-actions"><button class="button small ghost" type="button" data-action="food-day" data-day="' + d.key + '">Open and edit</button><button class="button small ghost" type="button" data-action="copy-day" data-day="' + d.key + '">Copy to today</button></div>' + '</details>';
    }).join('');
    var tile = function (v, u, l) { return '<div><strong>' + v + (u ? '<i>' + u + '</i>' : '') + '</strong><small>' + l + '</small></div>'; };
    var n = h.done.length;
    return '<section class="food-history"><div class="fh-head"><h4>Last 14 days</h4></div>' +
      (n || h.days[29].logged ? strip + '<p class="fh-legend"><span class="hit">Within 10% of target</span><span class="today">Today</span></p>' +
        '<details class="fh-fold" data-keep="historyOpen"' + (ui.historyOpen ? ' open' : '') + '><summary>30-day history</summary>' +
        '<div class="fuel-glance">' + tile(h.avgKcal ? Math.round(h.avgKcal).toLocaleString() : '—', 'kcal', 'average day') + tile(h.avgP ? Math.round(h.avgP) : '—', 'g', 'average protein') + tile(n ? h.calHit + '/' + n : '—', '', 'days within 10% of target') + tile(n ? h.proteinHit + '/' + n : '—', '', 'days with 90% of protein') + tile(h.avgNa ? Math.round(h.avgNa).toLocaleString() : '—', 'mg', 'average sodium, estimate') + tile(h.avgK ? Math.round(h.avgK).toLocaleString() : '—', 'mg', 'average potassium, estimate') + '</div>' + svg +
        '<p class="fh-dim">Averages use ' + n + ' logged day' + (n === 1 ? '' : 's') + ', without today and days marked incomplete.</p><div class="fh-list">' + rows + '</div>' +
        (h.days.filter(function (d) { return d.logged && !d.today; }).length > 7 || ui.historyAll ? '<button type="button" class="text-link" data-action="history-all">' + (ui.historyAll ? 'Show last 7 days' : 'Show all 30 days') + '</button>' : '') + '</details>'
        : '<p class="fh-dim">Nothing logged in the last 30 days. Your daily totals and averages will build up here.</p>') + '</section>';
  }

  /* ================= Goal curve ================= */
  // Bodyweight analysis (LiftlyResearch.bodyweightAnalysis) with this account's Build, vacations and today.
  function bwInputs() {
    var b = app.build, valid = b && R.buildValid(b), t = valid ? targets() : null, tw = valid ? num(b.targetWeight) : 0;
    var vacs = (app.vacations || []).map(function (v) { return { from: v.from, to: v.to }; });
    if (app.vacation && app.vacation.from) vacs.push({ from: app.vacation.from, to: app.vacation.until && app.vacation.until < today() ? app.vacation.until : today() });
    var plan = valid ? (b.goal === 'lose' ? -(t.weeklyKg || 0) : b.goal === 'gain' ? (t.weeklyKg || 0) : 0) : null;
    return {
      today: today(), vacations: vacs, planKgWeek: plan,
      start: valid && num(b.weight) > 0 ? { kg: num(b.weight), date: b.savedAt ? R.dateKey(b.savedAt) : null } : null,
      target: tw >= 35 && tw <= 250 && valid && Math.abs(tw - num(b.weight)) >= 0.2 ? tw : null,
      eventDate: valid && b.eventEnabled && /^\d{4}-\d{2}-\d{2}$/.test(b.eventDate || '') ? b.eventDate : null, goal: valid ? b.goal : ''
    };
  }
  function bwAnalysis() { var o = bwInputs(), a = R.bodyweightAnalysis(app.weights, o); a.inputs = o; return a; }
  var CONF_TXT = {
    paused: 'Not enough weigh-ins yet: the rate and projections are paused until there are 6 weigh-in days covering at least 14 days.',
    provisional: 'Provisional: fewer than 10 weigh-in days or under 3 weeks of data. Treat the rate and dates as rough.',
    low: 'Low confidence: your weigh-ins vary a lot, so the likely range is wide.',
    medium: 'Medium confidence.', high: 'High confidence: steady weigh-ins over 3–4 weeks.'
  };
  var VERDICT = {
    'on-track': ['On track', 'ok'], faster: ['Faster than planned', 'warn'], slower: ['Slower than planned', 'warn'], opposite: ['Moving the other way', 'warn'],
    stable: ['Stable', 'ok'], gaining: ['Gaining', 'warn'], losing: ['Losing', 'warn'], unknown: ['Not enough data', '']
  };
  function kgW(v) { return signed(v, 2) + ' kg/week'; }
  function rangeTxt(x) { return x && x !== 'beyond' ? fmtDateY(x.date) : x === 'beyond' ? 'over 2 years' : ''; }
  /* The weight chart at the top of Progress. The drawing stretches with the page (lines keep their thickness), so it needs
     no redraw when the window changes. Every weigh-in is in it, also those before the chosen range: they sit outside the
     left edge, which is what lets a change of range move the time axis instead of swapping one picture for another. */
  function smoothPath(p) { // through every point, never above or below them
    if (p.length < 2) return p.length ? 'M' + p[0][0] + ' ' + p[0][1] : '';
    var n = p.length, d = [], m = [], i, out = 'M' + p[0][0].toFixed(1) + ' ' + p[0][1].toFixed(1);
    for (i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / ((p[i + 1][0] - p[i][0]) || 1));
    for (i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
    for (i = 0; i < n - 1; i++) { var h = (p[i + 1][0] - p[i][0]) / 3; out += 'C' + [p[i][0] + h, p[i][1] + m[i] * h, p[i + 1][0] - h, p[i + 1][1] - m[i + 1] * h, p[i + 1][0], p[i + 1][1]].map(function (v) { return v.toFixed(1); }).join(' '); }
    return out;
  }
  var scrub = null; // the days of the open chart, for reading it with a finger, the mouse or the arrow keys
  function rangeName(r) { return r === 365 ? 'last year' : 'last ' + r + ' days'; }
  function weightHero(range, chart, a) {
    var XT = window.innerWidth <= 760 ? 830 : 900, H = 420, start = daysAgoKey(range - 1), begun = a.days[0] ? R.dayCount(today(), a.days[0].date) : 0, span = Math.max(1, begun > 0 ? Math.min(range - 1, begun) : range - 1), per = XT / span; // a short history fills the width
    var x = function (k) { return XT - R.dayCount(today(), k) * per; }, days = a.days.slice(-800), avg = rollingAverage(a.days, 7).slice(-800);
    var near = days.concat(avg).filter(function (w) { return w.date >= start; }).map(function (w) { return w.kg; });
    if (!near.length) near = [a.latest.kg];
    var lo = Math.min.apply(null, near), hi = Math.max.apply(null, near), room = Math.max(0, 1 - (hi - lo)) / 2; lo -= room; hi += room; // less than 1 kg of change never looks like a slope
    var B = H * 0.46 / (hi - lo), A = H * 0.32 + hi * B, y = function (v) { return A - v * B; };
    var pts = avg.map(function (w) { return [x(w.date), y(w.kg)]; }), last = avg[avg.length - 1], end = pts[pts.length - 1], line = smoothPath(pts), inside = avg.filter(function (w) { return w.date >= start; }), first = inside[0];
    var far = (XT * 40), area = pts.length > 1 ? line + 'L' + far + ' ' + end[1].toFixed(1) + 'L' + far + ' 9999L' + pts[0][0].toFixed(1) + ' 9999Z' : '';
    var dots = days.map(function (w) { return 'M' + x(w.date).toFixed(1) + ' ' + y(w.kg).toFixed(1) + 'h0'; }).join('');
    var by = {}, eat = dailyIntake(); days.forEach(function (w) { if (w.date >= start) by[w.date] = { kg: w.kg }; }); avg.forEach(function (w) { if (by[w.date]) by[w.date].avg = w.kg; });
    Object.keys(eat).forEach(function (k) { if (k >= daysAgoKey(span) && k <= today() && eat[k] > 0) (by[k] = by[k] || {}).kcal = eat[k]; });
    scrub = { span: span, end: today(), by: {} }; Object.keys(by).forEach(function (k) { scrub.by[span - R.dayCount(today(), k)] = [fmtDateY(k), by[k]]; });
    var near2 = window.innerWidth <= 760 ? 95 : 32, clear = Math.min.apply(null, pts.filter(function (p) { return end[0] - p[0] <= near2 + per; }).map(function (p) { return p[1]; })); // the number keeps clear of a line that comes from above
    var pc = function (v, of) { return (v / of * 100).toFixed(2) + '%'; }, on = last.date >= start;
    var said = 'Average weight, ' + rangeName(range) + (first && last !== first && on ? ': from ' + first.kg.toFixed(1) + ' to ' + last.kg.toFixed(1) + ' kg' : ': ' + last.kg.toFixed(1) + ' kg');
    return '<div class="pg-chart" data-chart="' + [span, A.toFixed(3), B.toFixed(4), XT].join(' ') + '" style="--at:' + pc(XT, 1000) + '">' +
      '<svg viewBox="0 0 1000 ' + H + '" preserveAspectRatio="none" role="img" aria-label="' + esc(said) + '"><g>' + (area ? '<path class="pg-area" d="' + area + '"/><path class="pg-line" d="' + line + '"/>' : '') + '<path class="pg-dots" d="' + dots + '"/></g></svg>' +
      (on ? '<i class="pg-now" data-y="' + (end[1] / H * 100).toFixed(2) + '" style="left:' + pc(end[0], 1000) + ';transform:translateY(' + pc(end[1], H) + ');--lift:' + pc(Math.max(0, end[1] - clear), H) + '"><b>' + last.kg.toFixed(1) + '</b></i>' : '') +
      '<div class="pg-read" hidden><u></u><p></p></div><input type="range" class="pg-scrub" min="0" max="' + span + '" value="' + span + '" step="1" aria-label="Read the chart day by day" aria-valuetext="' + esc(readDay(span)) + '"></div>' +
      '<p class="pg-ends">' + (!on ? '<span>Last weigh-in ' + esc(fmtDateY(last.date)) + ', ' + last.kg.toFixed(1) + '</span>' : first !== last ? '<span>' + esc(fmtDateY(first.date)) + ', ' + first.kg.toFixed(1) + '</span>' : '<span></span>') + '<span>Today</span></p>';
  }
  function readDay(i) {
    var d = scrub && scrub.by[i]; if (!d) return 'Nothing logged';
    var v = d[1]; return d[0] + ': ' + [v.kg != null ? v.kg.toFixed(1) + ' kg' : '', v.avg != null ? 'average ' + v.avg.toFixed(1) : '', v.kcal ? Math.round(v.kcal).toLocaleString() + ' kcal eaten' : ''].filter(Boolean).join(', ');
  }
  function showDay(el, i, step) { // the nearest day with something in it; with the keys, the next one that way
    if (!scrub) return; var keys = Object.keys(scrub.by).map(Number); if (!keys.length) return;
    var box = el.closest('.pg-chart'), at0 = box.dataset.i == null ? scrub.span : num(box.dataset.i), way = step ? keys.filter(function (k) { return i < at0 ? k <= i : k >= i; }) : keys; if (!way.length) { i = at0; way = keys; }
    i = way.reduce(function (b, k) { return Math.abs(k - i) < Math.abs(b - i) ? k : b; }, way[0]); box.dataset.i = i;
    var r = $('.pg-read', box), at = i / scrub.span; if (el.type === 'range') { el.value = i; el.setAttribute('aria-valuetext', readDay(i)); }
    r.hidden = false; r.style.setProperty('--x', at.toFixed(4)); r.classList.toggle('flip', at > 0.6); $('p', r).textContent = readDay(i); box.classList.add('reading');
  }
  // A redraw nobody asked for (sync, the automatic safety copy) must not take away the day you are reading, or your place on the page.
  function readingNow(host) { var box = $('.pg-chart.reading', host); return box && scrub && box.dataset.i != null ? { day: daysAgoKey(R.dayCount(today(), scrub.end) + scrub.span - num(box.dataset.i)), focus: document.activeElement === $('.pg-scrub', box) } : null; }
  function keepReading(host, kept) {
    var el = $('.pg-scrub', host); if (!el || !scrub) return;
    showDay(el, Math.max(0, Math.min(scrub.span, scrub.span - R.dayCount(today(), kept.day)))); if (kept.focus) el.focus({ preventScroll: true });
  }
  function hideDay(box) { var r = box && $('.pg-read', box); if (r) { r.hidden = true; box.classList.remove('reading'); } }
  function showLift() { // one lift open at a time; nothing else on the page is drawn again
    var say = $('#view-progress .pg-peaks .dt-say'); if (say) { tell(say, peakSay(peakData())); drawAgain('peaks'); }
    $$('#view-progress .pg-lift').forEach(function (l) { var on = l.dataset.lift === ui.liftOpen, more = l.nextElementSibling; l.classList.toggle('open', on); $('button', l).setAttribute('aria-expanded', on); if (on && more.hidden) { more.hidden = false; come(more); var line = $('.pg-big-line', more); if (line && moves()) grow(line); } else if (!on) more.hidden = true; });
  }
  function fold(key, title, body, side) { return '<details class="fh-fold" data-keep="' + key + '"' + (ui[key] ? ' open' : '') + '><summary>' + title + (side ? '<span>' + side + '</span>' : '') + '</summary>' + body + '</details>'; }
  function bwOverview(a, chart, range, weightRows) {
    var o = a.inputs, rate = a.rate, v = VERDICT[a.plan.verdict] || VERDICT.unknown;
    var tile = function (n, u, label, sub) { return '<div><strong>' + n + (u ? '<i>' + u + '</i>' : '') + '</strong><small><b>' + label + '</b>' + (sub ? '<br>' + sub : '') + '</small></div>'; };
    var wk = function (c, label) { return '<div><span>' + label + '</span><b>' + (c.kg != null ? signed(c.kg, 2) + ' kg' : '–') + '</b><small>' + (c.kg != null ? 'Average ' + c.a.kg.toFixed(1) + ' kg (' + c.a.n + ' weigh-ins) against ' + c.b.kg.toFixed(1) + ' kg (' + c.b.n + ')' : 'Needs 2 weigh-ins or more in each week') + '</small></div>'; };
    var planLine = o.planKgWeek == null ? 'Save a Build setup to compare with a planned rate.' : o.planKgWeek === 0 ? 'Your Build goal keeps weight roughly steady (within ±0.15 kg/week).' : 'Planned ' + kgW(o.planKgWeek) + ' (your Build pace).';
    var verdictTxt = a.plan.verdict === 'unknown' ? '' : a.plan.verdict === 'on-track' ? 'Your measured rate is within the expected range of your plan.' :
      a.plan.verdict === 'faster' ? (o.planKgWeek < 0 ? 'Losing faster than planned. Early in a diet much of this is water; if it continues, consider whether the deficit is too large.' : 'Gaining faster than planned: some is water and glycogen, but a steady excess adds fat.') :
      a.plan.verdict === 'slower' ? 'Slower than planned. Check that food logs are complete before changing anything; Liftly will suggest a calorie change only with your approval.' :
      a.plan.verdict === 'opposite' ? 'Weight is moving away from your goal. One or two weeks can be water; look at the 30-day change.' :
      a.plan.verdict === 'stable' ? 'Weight is steady, as your goal intends.' : 'Weight is changing although your goal is to hold it.';
    return '<div class="pg-log"><form class="quick-weight-form" data-form="weight"><h4>Log a weigh-in</h4><input name="weight" type="number" inputmode="decimal" min="30" max="300" step="0.1" placeholder="Weight in kg" aria-label="Bodyweight in kilograms" required><input name="date" type="date" value="' + today() + '" max="' + today() + '" aria-label="Weigh-in date"><button class="button lime" type="submit">Log weight</button></form>' +
      (a.latest ? '<div class="pg-tiles bw-glance">' + tile(a.latest.kg.toFixed(1), 'kg', 'Latest weigh-in', esc(fmtDateY(a.latest.date))) +
        tile(a.avg7.kg != null ? a.avg7.kg.toFixed(1) : '–', a.avg7.kg != null ? 'kg' : '', '7-day average', a.avg7.n + ' weigh-in' + (a.avg7.n === 1 ? '' : 's')) +
        (a.start ? tile(a.total != null ? signed(a.total, 1) : '–', 'kg', 'Since your start', esc(a.start.kg.toFixed(1) + ' kg' + (a.start.date ? ', ' + fmtDateY(a.start.date) : ''))) : '') +
        '<div class="pg-verdict"><strong class="bw-verdict ' + v[1] + '">' + v[0] + '</strong><small><b>Against your plan</b><br>' + esc(planLine) + '</small></div></div>' : '<p class="pg-dim">Weigh after the toilet, before food or water, ideally every day. Your average and trend build up from there.</p>') + '</div>' +
      (a.latest ? '<div class="pg-folds">' + fold('trendOpen', 'How the trend is worked out', '<div class="bw-weekly-grid">' + wk(a.change7, 'Last 7 days') + wk(a.change30, 'Last 30 days') +
        '<div><span>Average rate</span><b>' + (rate ? kgW(rate.kgWeek) : '–') + '</b><small>' + (rate ? 'Theil–Sen slope over 28 days, likely ' + signed(rate.lo, 2) + ' to ' + signed(rate.hi, 2) : 'Needs 6 weigh-in days over 14 days or more') + '</small></div></div>' + (verdictTxt ? '<p>' + verdictTxt + '</p>' : '') +
        '<p class="pg-dim bw-conf" data-conf="' + a.confidence + '">Based on ' + a.window.days + ' weigh-in day' + (a.window.days === 1 ? '' : 's') + ' over the last 28 days' + (a.window.excludedVacation ? ' (' + a.window.excludedVacation + ' vacation day' + (a.window.excludedVacation === 1 ? '' : 's') + ' left out)' : '') + '. ' + CONF_TXT[a.confidence] + (a.stale ? ' Your last weigh-in was ' + esc(fmtDate(a.latest.date)) + '.' : '') + ' Weekly changes compare weekly averages, not single mornings; daily swings of 0.5–1.5 kg are mostly water, salt and food in the gut, not fat. <a href="science.html#weight">Method</a></p>') +
        fold('kcalOpen', 'Weight and calories together', '<div class="pg-tiles pg-kcal"><div><strong>' + (chart.avgKcal ? chart.avgKcal.toLocaleString() : '–') + '</strong><small><b>Average calories</b><br>' + chart.kcalDays + ' logged day' + (chart.kcalDays === 1 ? '' : 's') + ', ' + rangeName(range) + '</small></div></div>' + (chart.empty ? '<p class="pg-dim">Log weigh-ins and food to see your bodyweight and calories together.</p>' : chart.svg + '<p class="pg-legend"><span class="l-line">7-day average weight</span><span class="l-dot">Weigh-in</span><span class="l-bar">Daily calories</span><span class="l-target">Calorie target</span></p>')) +
        fold('weighOpen', 'All weigh-ins', '<div class="progress-list">' + (weightRows || '<p class="pg-dim">No weigh-ins yet.</p>') + '</div>', String(app.weights.length)) + '</div>' : '');
  }
  /* ================= Goal curve ================= */
  function goalCurve() {
    var b = app.build; if (!b || !R.buildValid(b)) return { reason: 'Save a Build setup to see your goal curve.' };
    var a = bwAnalysis(), o = a.inputs;
    if (!o.target) return { reason: 'Add a target weight in Build to draw the curve.' };
    var target = o.target, p = a.projection, startKey = o.start && o.start.date ? o.start.date : (a.days.length ? a.days[0].date : today());
    if (startKey < daysAgoKey(180)) startKey = daysAgoKey(180);
    if (a.days.length && a.days[0].date > startKey && R.dayCount(a.days[0].date, startKey) > 60) startKey = a.days[0].date;
    var planEndKey = null;
    if (o.start && o.planKgWeek && (target - o.start.kg) * o.planKgWeek > 0) planEndKey = R.localDay(new Date(new Date((o.start.date || today()) + 'T12:00:00').getTime() + Math.abs(target - o.start.kg) / Math.abs(o.planKgWeek) * 7 * 86400000));
    var cap = R.localDay(new Date(Date.now() + 365 * 86400000));
    var ends = [R.localDay(new Date(Date.now() + 28 * 86400000))];
    if (p.latest && p.latest !== 'beyond') ends.push(p.latest.date); else if (p.earliest && p.earliest !== 'beyond') ends.push(R.localDay(new Date(new Date(p.earliest.date + 'T12:00:00').getTime() + 56 * 86400000)));
    // The plan sets the range only when there is no measured projection; otherwise a slow plan would squash the chart.
    if (planEndKey && !(p.rates && (p.status === 'range' || p.status === 'open'))) ends.push(planEndKey); if (o.eventDate) ends.push(o.eventDate);
    var endKey = ends.sort().pop(); if (endKey > cap) endKey = cap;
    var narrow = window.innerWidth < 650, W = narrow ? 340 : window.innerWidth <= 1180 ? window.innerWidth - 56 : Math.max(560, Math.min(800, window.innerWidth * 0.55)), H = narrow ? 250 : 360, L = 42, Rr = 12, top = 14, bottom = H - 30;
    var span = Math.max(1, R.dayCount(endKey, startKey)), x = function (k) { return L + Math.max(0, Math.min(span, R.dayCount(k, startKey))) / span * (W - L - Rr); };
    var shown = a.days.filter(function (d) { return d.date >= startKey; }), sm = a.smooth.filter(function (d) { return d.date >= startKey; });
    var now = a.trendNow != null ? a.trendNow : a.current ? a.current.kg : (o.start ? o.start.kg : target);
    var vals = shown.map(function (d) { return d.kg; }).concat([target, now]).concat(o.start ? [o.start.kg] : []);
    var lo = Math.min.apply(null, vals) - 0.6, hi = Math.max.apply(null, vals) + 0.6, y = function (v) { return top + (1 - (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo || 1)) * (bottom - top); };
    var pt = function (k, v) { return x(k).toFixed(1) + ',' + y(v).toFixed(1); };
    var at = function (rate, k) { return now + rate * R.dayCount(k, today()) / 7; };
    var proj = '', cone = '';
    if (p.rates && (p.status === 'range' || p.status === 'open')) {
      var endFor = function (r) { if (!(r * (target - now) > 0)) return [endKey, at(r, endKey)]; var d = R.localDay(new Date(Date.now() + (target - now) / r * 7 * 86400000)); return d > endKey ? [endKey, at(r, endKey)] : [d, target]; };
      var f = endFor(p.rates.fast), sl = endFor(p.rates.slow), m = endFor(p.rates.mid);
      cone = '<polygon class="gc-cone' + (p.provisional ? ' provisional' : '') + '" points="' + [pt(today(), now), pt(f[0], f[1]), (f[1] === target && sl[1] === target ? '' : pt(endKey, f[1])), pt(sl[0], sl[1])].filter(Boolean).join(' ') + '"></polygon>';
      proj = '<polyline class="gc-trend" points="' + pt(today(), now) + ' ' + pt(m[0], m[1]) + '"></polyline>';
    }
    var segs = [], cur = [];
    sm.forEach(function (d) { if (d.gapBefore && cur.length) { segs.push(cur); cur = []; } cur.push(d); }); if (cur.length) segs.push(cur);
    var gaps = []; for (var i = 1; i < shown.length; i++) if (R.dayCount(shown[i].date, shown[i - 1].date) > 7) gaps.push([shown[i - 1].date, shown[i].date]);
    var vacs = o.vacations.filter(function (v) { return v.to >= startKey && v.from <= endKey; });
    var mil = (a.milestones || []).filter(function (mm) { return mm.frac < 1; });
    var svg = '<svg class="gc-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Goal curve: weigh-ins, smoothed trend, original plan and projection to ' + target + ' kg">' +
      vacs.map(function (v) { return '<rect class="gc-vac" x="' + x(v.from).toFixed(1) + '" y="' + top + '" width="' + Math.max(2, x(v.to) - x(v.from)).toFixed(1) + '" height="' + (bottom - top) + '"><title>Vacation ' + esc(fmtDate(v.from)) + '–' + esc(fmtDate(v.to)) + ': left out of the rate</title></rect>'; }).join('') +
      gaps.map(function (g) { return '<rect class="gc-gap" x="' + x(g[0]).toFixed(1) + '" y="' + (bottom - 6) + '" width="' + Math.max(2, x(g[1]) - x(g[0])).toFixed(1) + '" height="6"><title>No weigh-ins ' + esc(fmtDate(g[0])) + ' to ' + esc(fmtDate(g[1])) + '</title></rect>'; }).join('') +
      '<line class="wc-target" x1="' + L + '" x2="' + (W - Rr) + '" y1="' + y(target).toFixed(1) + '" y2="' + y(target).toFixed(1) + '"></line><text class="wc-axis gc-label" x="2" y="' + (y(target) + 4).toFixed(1) + '">' + target + '</text>' +
      mil.map(function (mm) { return '<line class="gc-mile' + (mm.reached ? ' hit' : '') + '" x1="' + L + '" x2="' + (W - Rr) + '" y1="' + y(mm.kg).toFixed(1) + '" y2="' + y(mm.kg).toFixed(1) + '"></line>'; }).join('') +
      '<line class="gc-today" x1="' + x(today()).toFixed(1) + '" x2="' + x(today()).toFixed(1) + '" y1="' + top + '" y2="' + bottom + '"></line>' +
      (o.eventDate ? '<line class="gc-event" x1="' + x(o.eventDate).toFixed(1) + '" x2="' + x(o.eventDate).toFixed(1) + '" y1="' + top + '" y2="' + bottom + '"></line><text class="wc-axis gc-label" text-anchor="end" x="' + (x(o.eventDate) - 3).toFixed(1) + '" y="' + (top + 10) + '">event</text>' + (p.status !== 'reached' ? '<polyline class="gc-need" points="' + pt(today(), now) + ' ' + pt(o.eventDate, target) + '"></polyline>' : '') : '') +
      (planEndKey ? '<polyline class="gc-plan" points="' + pt(o.start.date || today(), o.start.kg) + ' ' + pt(planEndKey > endKey ? endKey : planEndKey, planEndKey > endKey ? o.start.kg + o.planKgWeek * R.dayCount(endKey, o.start.date || today()) / 7 : target) + '"></polyline>' : '') +
      cone + proj +
      shown.map(function (d) { return '<circle class="wc-dot' + (d.vacation ? ' vac' : '') + '" cx="' + x(d.date).toFixed(1) + '" cy="' + y(d.kg).toFixed(1) + '" r="' + (narrow ? 2.4 : 3) + '"><title>' + esc(fmtDate(d.date)) + ': ' + d.kg.toFixed(1) + ' kg' + (d.vacation ? ' (vacation, left out of the rate)' : '') + '</title></circle>'; }).join('') +
      segs.filter(function (sg) { return sg.length > 1; }).map(function (sg) { return '<polyline class="wc-line gc-smooth" points="' + sg.map(function (d) { return pt(d.date, d.kg); }).join(' ') + '"></polyline>'; }).join('') +
      (a.milestones || []).filter(function (mm) { return mm.reached && mm.reached >= startKey; }).map(function (mm) { return '<circle class="gc-hit" cx="' + x(mm.reached).toFixed(1) + '" cy="' + y(mm.kg).toFixed(1) + '" r="5"><title>' + Math.round(mm.frac * 100) + '% milestone, ' + mm.kg + ' kg, reached ' + esc(fmtDate(mm.reached)) + '</title></circle>'; }).join('') +
      '<text class="wc-axis gc-label" x="' + L + '" y="' + (H - 8) + '">' + esc(fmtDate(startKey)) + '</text><text class="wc-axis gc-label" text-anchor="end" x="' + (W - Rr) + '" y="' + (H - 8) + '">' + esc(fmtDateY(endKey)) + '</text>' +
      (Math.abs(y(target) - top) > 14 ? '<text class="wc-axis gc-label" x="2" y="' + (top + 8) + '">' + hi.toFixed(1) + '</text>' : '') + (Math.abs(y(target) - bottom) > 14 ? '<text class="wc-axis gc-label" x="2" y="' + bottom + '">' + lo.toFixed(1) + '</text>' : '') + '</svg>';
    return { svg: svg, a: a, o: o, target: target, now: now, planEndKey: planEndKey, endKey: endKey };
  }
  function goalCurvePanel(g) {
    if (g.reason) return '';
    var a = g.a, o = g.o, p = a.projection, notes = [];
    if (p.status === 'reached') notes.push('<b>Target reached:</b> your trend weight is at or past ' + g.target + ' kg. Set the next target in Build when you are ready; holding at maintenance for a few weeks first helps the new weight settle.');
    else if (p.status === 'paused') notes.push('<b>Projection paused:</b> it needs 6 weigh-in days covering at least 14 days in the last 4 weeks, so a few days of water weight cannot set a date.' + (p.plan && p.plan !== 'beyond' ? ' At your planned pace you would reach ' + g.target + ' kg around ' + esc(fmtDate(p.plan.date)) + ' (plan, not measured).' : ''));
    else {
      var lbl = p.provisional ? ' (provisional)' : '';
      if (p.status === 'range') notes.push('<b>Likely between ' + esc(rangeTxt(p.earliest)) + ' and ' + esc(rangeTxt(p.latest)) + '</b>' + lbl + ', if your measured rate (' + kgW(a.rate.kgWeek) + ', likely ' + signed(a.rate.lo, 2) + ' to ' + signed(a.rate.hi, 2) + ') continues.');
      else if (p.status === 'open') notes.push('<b>Earliest around ' + esc(rangeTxt(p.earliest)) + '</b>' + lbl + ', but your rate could be close to zero, so there is no reliable latest date yet.');
      else notes.push('<b>No reliable date:</b> your 4-week trend is flat or moving away from ' + g.target + ' kg.');
      if (p.capped) notes.push('Your recent rate is faster than Liftly projects (' + (o.planKgWeek < 0 || g.target < g.now ? 'loss above 1% of bodyweight a week' : 'gain above 0.5% a week') + '); that pace is mostly water and not sustainable, so the projection uses the safer rate.');
      if (p.plan) notes.push('At your planned pace (' + kgW(o.planKgWeek) + ') you would reach it around ' + esc(rangeTxt(p.plan)) + ' (plan, not measured).');
    }
    if (p.event) notes.push('Event ' + esc(fmtDateY(p.event.date)) + ': ' + ({ likely: 'likely reached by then', possible: 'possible, not certain', unlikely: 'unlikely at the current rate', unknown: 'not enough data yet' })[p.event.verdict] + '. It would need ' + kgW(p.event.requiredKgWeek) + (p.event.requiredPct > 1 ? ' (' + p.event.requiredPct + '% of bodyweight a week: too aggressive; consider moving the date or the target)' : '') + '.');
    var mil = (a.milestones || []).map(function (m) {
      var name = m.frac === 1 ? 'Target' : Math.round(m.frac * 100) + '%';
      return '<li class="' + (m.reached ? 'hit' : '') + '"><span>' + name + ', ' + m.kg.toFixed(1) + ' kg</span><small>' + (m.reached ? 'reached ' + esc(fmtDate(m.reached)) + ' (smoothed trend)' : m.earliest && m.latest ? 'likely ' + esc(fmtDateY(m.earliest)) + ' to ' + esc(fmtDateY(m.latest)) : m.earliest ? 'earliest ' + esc(fmtDateY(m.earliest)) : 'no reliable date yet') + '</small></li>';
    }).join('');
    var dirWord = g.target < (a.start ? a.start.kg : g.now) ? 'Lose' : 'Gain';
    var phases = '<ol class="bw-phases"><li><b>' + dirWord + ' to ' + g.target + ' kg</b><small>' + (a.start ? 'from ' + a.start.kg.toFixed(1) + ' kg' + (a.start.date ? ' (' + esc(fmtDate(a.start.date)) + ')' : '') : '') + (o.planKgWeek ? ' at ' + kgW(o.planKgWeek) + ' planned' : '') + '</small></li>' +
      (o.eventDate ? '<li><b>Event, ' + esc(fmtDateY(o.eventDate)) + '</b><small>from your Build</small></li>' : '') +
      '<li><b>Hold at maintenance</b><small>suggested for 2–4 weeks after reaching the target; not a setting, and nothing changes until you update Build</small></li></ol>';
    return '<section class="pg-curve"><div class="pg-head"><h4>From ' + g.now.toFixed(1) + ' to ' + g.target + ' kg</h4></div><div class="pg-plot">' + g.svg +
      '<p class="pg-legend"><span class="l-dot">Weigh-in</span><span class="l-line">Smoothed trend</span>' + (p.rates && (p.status === 'range' || p.status === 'open') ? '<span class="k-trend">Projection, with its likely range</span>' : '') + (g.planEndKey ? '<span class="k-plan">Original plan</span>' : '') + (o.eventDate ? '<span class="k-need">Needed for the event</span>' : '') + '</p></div>' +
      '<div class="pg-notes">' + notes.map(function (n) { return '<p>' + n + '</p>'; }).join('') +
      fold('milesOpen', 'Milestones and phases', (mil ? '<ul class="bw-miles">' + mil + '</ul>' : '') + phases) +
      fold('curveOpen', 'How to read the curve', '<p class="pg-dim">Dots are your weigh-ins; everything else is an estimate. The shaded cone is the likely range from your measured rate; dates are ranges, not promises. Shaded columns are vacations, left out of the rate; marks on the bottom edge are gaps of more than a week without weigh-ins. <a href="science.html#weight">Method</a></p>') + '</div></section>';
  }

  /* ================= Vacation mode ================= */
  function vacationState() {
    var v = app.vacation, t = today();
    if (v && v.from && v.from <= t && (!v.until || t <= v.until)) return { active: true, from: v.from, id: v.id || v.from, until: v.until || '', days: R.dayCount(t, v.from) + 1 };
    return { active: false };
  }
  function inVacation(k) {
    var all = (app.vacations || []).concat(app.vacation && app.vacation.from ? [{ from: app.vacation.from, to: app.vacation.until || today() }] : []);
    return all.some(function (r) { return k >= r.from && k <= r.to; });
  }
  function endVacation(endKey) {
    var v = app.vacation; if (!v || !v.from) return;
    var to = endKey && endKey >= v.from ? endKey : today(), pausedDays = Math.max(0, R.dayCount(to, v.from) + 1);
    app.vacations = (app.vacations || []).concat([{ from: v.from, to: to }]).slice(-20);
    if (research.blockStart) { var d = new Date(research.blockStart + 'T12:00:00'); d.setDate(d.getDate() + pausedDays); var shifted = R.localDay(d); research.blockStart = shifted > today() ? today() : shifted; }
    app.vacation = null; app.welcomeBack = to;
  }
  function settleVacation() {
    var v = app.vacation;
    if (v && v.until && today() > v.until) { endVacation(v.until); save(); }
  }
  function welcomeBack() { var w = app.welcomeBack; return w && today() >= w && today() <= R.localDay(new Date(new Date(w + 'T12:00:00').getTime() + 7 * 86400000)) ? w : ''; }
  // While you are away the hero says it (heroCard). This is what stands around it: the welcome back, and a calorie offer that changes nothing by itself.
  function vacationCard(kind) {
    var v = vacationState(), wb = welcomeBack(), a = approvedTargets(), list = a ? pendingProposals(['vacation', 'vacation-end']) : [];
    var was = (app.vacations || []).slice(-1)[0], n = was ? Math.max(1, R.dayCount(was.to, was.from) + 1) : 0;
    if (v.active) return kind === 'away' ? '' : '<section class="vac-back on"><p><b>You’re on vacation' + (v.until ? ' until ' + esc(new Date(v.until + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'long' })) : '') + '.</b> Planned workouts are paused.</p><button class="lx-a" type="button" data-action="vac-end">End vacation now</button></section>'; // a workout under way comes first, so say it here
    return wb || list.length ? '<section class="vac-back"><p><b>Welcome back. Your training block moved by the ' + (n === 1 ? 'day' : n ? n + ' days' : 'days') + ' you were away.</b></p><p>For the first week, start about 10% lighter than last time and keep 2–3 reps in reserve.</p></section>' : '';
  }
  function vacationOffers() {
    var a = approvedTargets(); if (!a) return '';
    return pendingProposals(['vacation', 'vacation-end']).map(function (p) {
      var from = targetSummary(a), to = p.to, more = ['protein', 'carbs', 'fat'].filter(function (k) { return from[k] !== to[k]; }).map(function (k) { return k + ' ' + from[k] + ' to ' + to[k] + ' g'; }).join(', ');
      return '<section class="vac-offer" data-proposal="' + esc(p.id) + '"><div><h4>' + (p.kind === 'vacation' ? 'Eat at maintenance while you’re away?' : 'Go back to your usual target?') + '</h4><p class="lx-n"><s><span class="sr-only">From </span>' + from.calories.toLocaleString() + '</s><span class="sr-only"> to </span><b>' + to.calories.toLocaleString() + '</b><span class="sr-only"> kcal a day</span></p></div><div><p>' + esc(p.why) + '</p>' + (more ? '<p>' + more.charAt(0).toUpperCase() + more.slice(1) + '.</p>' : '') + propAct(p) + '</div></section>';
    }).join('');
  }
  // Pick the day you are back: two weeks to tap, or any later date.
  function vacationControl() {
    var v = vacationState(), min = today(), words = function (k) { return new Date(k + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'long' }); };
    if (v.active) return '<div class="aw-l">' + plateHtml(null, 0, 1, true) + '<h4 class="lx-n">You’re away</h4></div><div class="aw-r"><h5>' + (v.until ? 'Back on ' + esc(words(v.until)) : 'Vacation mode is on') + '</h5><p>Planned workouts are paused. Vacation mode ends by itself on that day, or now if you are back early.</p><button class="lx-b quiet wide" type="button" data-action="vac-end">End vacation now</button></div>';
    var days = []; for (var i = 1; i <= 14; i++) days.push(dayStep(min, i));
    var on = ui.vacDay && ui.vacDay >= min ? ui.vacDay : days[6], late = on > days[13] || on === min || ui.vacLater;
    return '<div class="aw-l">' + plateHtml(null, 0, 1, true) + '<h4 class="lx-n">Going away?</h4></div><form class="aw-r" data-form="vacation"><h5 aria-live="polite">Back on <b data-vac-on>' + esc(words(on)) + '</b></h5>' +
      '<div class="aw-days" role="group" aria-label="The day you are back">' + days.map(function (k) { return '<button type="button" class="lx-n' + (k < on ? ' rng' : '') + '" data-action="vac-day" data-day="' + k + '" aria-pressed="' + (k === on) + '" aria-label="' + esc(new Date(k + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })) + '">' + Number(k.slice(8)) + '</button>'; }).join('') + '</div>' +
      '<button type="button" class="lx-a" data-action="vac-later"' + (late ? ' hidden' : '') + '>Pick a later date</button><div class="ob-field aw-date"' + (late ? '' : ' hidden') + '><label for="vac-until">Or another date</label><input id="vac-until" type="date" name="until" min="' + min + '" value="' + on + '"></div>' +
      '<button class="lx-b wide" type="submit">Start vacation mode</button><p>Planned workouts pause, so missed days don’t count against you. Liftly will suggest maintenance calories, and your target changes only if you accept. It ends by itself on the date you pick, and your training block moves by the days away.</p></form>';
  }
  function setVacDay(k) { // no redraw: only the chosen day, the days before it and the words change
    var f = $('form[data-form="vacation"]'); if (!f || !k) return; ui.vacDay = k; f.elements.until.value = k;
    $('[data-vac-on]', f).textContent = new Date(k + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
    $$('[data-action="vac-day"]', f).forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.day === k); b.classList.toggle('rng', b.dataset.day < k); });
  }
  function awayCard() { return vacationState().active ? '' : '<section class="tr-away"><h4>Going away?</h4><p>Pause your plan and pick it up again when you are back.</p><button type="button" class="button ghost small" data-action="vac-plan">Plan vacation mode</button></section>'; }

  /* ================= Morning brief ================= */
  function morningBrief() {
    var t = targets(), now = new Date(), vac = vacationState(), lines = [], y = daysAgoKey(1), yl = app.meals.filter(function (m) { return m.date === y; });
    var w = todaysWorkout(), ws = weekStatus(), bi = R.blockInfo(app.goal, research.blockStart);
    if (vac.active) lines.push({ k: 'TRAINING', text: 'Vacation mode is on' + (vac.until ? ' until ' + fmtDate(vac.until) : '') + '. Nothing is scheduled; rest well.' });
    else if (w) lines.push({ k: 'TRAINING', text: w.name + ' today · ' + w.exercises.length + ' exercises · about ' + num(w.minutes) + ' min.' + (bi.deload ? ' Deload week: keep it light.' : '') });
    else lines.push({ k: 'TRAINING', text: 'Rest day.' + (ws.next ? ' Next up: ' + ws.next.name + (ws.next.day ? ' on ' + ws.next.day : '') + '.' : '') + ' ' + ws.done + ' of ' + ws.planned + ' planned workouts done this week.' });
    if (yl.length) {
      var yt = mealTotals(yl), ym = microTotals(yl), diff = Math.round(yt.kcal - t.calories);
      lines.push({ k: 'YESTERDAY', text: Math.round(yt.kcal).toLocaleString() + ' kcal (' + (diff >= 0 ? '+' : '−') + Math.abs(diff).toLocaleString() + ' vs target) · protein ' + Math.round(yt.p) + ' g of ' + t.protein + ' g.' + (dayState(y).state === 'complete' ? '' : dayState(y).state === 'incomplete' ? ' You marked this day incomplete, so it is not counted for calibration.' : ' Not marked complete, so treat this as what was logged, not what you ate.') + (ym.na > 2300 ? ' Sodium was about ' + Math.round(ym.na).toLocaleString() + ' mg, over the 2,300 mg limit.' : '') });
    } else lines.push({ k: 'YESTERDAY', text: 'No food was logged yesterday. Logging full days sharpens your targets.' });
    lines.push({ k: 'TODAY', text: t.calories.toLocaleString() + ' kcal · ' + t.protein + ' g protein (your approved target)' + (pendingProposals().length ? '. A proposed change is waiting for your decision.' : '') + '.' });
    var lw = latestWeight(), trend = weightTrend28();
    if (lw) lines.push({ k: 'WEIGHT', text: num(lw.kg).toFixed(1) + ' kg' + (trend != null ? ' · 4-week trend ' + signed(trend, 2) + ' kg/week' : '') + (lw.date && lw.date < daysAgoKey(6) ? ' · last weigh-in ' + fmtDate(lw.date) + ', weigh in today for a fresher trend' : '') + '.' });
    var watch = vac.active ? null : insights().find(function (i) { return i.level === 'warn'; });
    if (watch) lines.push({ k: 'WATCH', text: watch.text });
    if (app.readiness && app.readiness !== 'Ready') lines.push({ k: 'READINESS', text: 'You marked “' + app.readiness + '”' + (readinessDay() && readinessDay() !== today() ? ' on ' + fmtDate(readinessDay()) + ', not updated today' : '') + '. Adjust load by feel; the logger already scales suggestions.' });
    return { title: now.getHours() < 12 ? 'MORNING BRIEF' : now.getHours() < 18 ? 'AFTERNOON BRIEF' : 'EVENING BRIEF', lines: lines };
  }
  // The day's most useful sentence; open it for the rest. Training, food and weight are left out: they have their own cards.
  function briefCard() {
    if (app.briefDismissed === today()) return '';
    var br = morningBrief(), lines = br.lines.filter(function (l) { return ['TRAINING', 'TODAY', 'READINESS'].indexOf(l.k) < 0; });
    if (!lines.length) return '';
    var lead = lines.find(function (l) { return l.k === 'WATCH'; }) || lines[0], rest = lines.filter(function (l) { return l !== lead; });
    return '<section class="brief-card"><details><summary><span class="dash-kicker">' + (lead.k === 'WATCH' ? 'Worth a look' : lead.k.charAt(0) + lead.k.slice(1).toLowerCase()) + '</span><p>' + esc(lead.text) + '</p></summary><div class="brief-lines">' +
      rest.map(function (l) { return '<div><span>' + l.k + '</span><p>' + esc(l.text) + '</p></div>'; }).join('') + '</div><div class="brief-actions">' +
      (HOSTED ? '<button class="button small ghost" type="button" data-action="brief-coach">Ask Coach about today</button>' : '') + '<button class="text-link" type="button" data-action="brief-dismiss">Hide for today</button></div></details></section>';
  }

  /* ================= First-run profile onboarding (website accounts) =================
     Opens only when: this is the Liftly website (CLOUD), the user is signed in, the first cloud snapshot has
     loaded and merged (sync.ready), and the synced profile is not complete. Answers are written into the same
     fields Build uses (app.name, app.build, app.goal/days/equipment) and pushed with the normal sync. */
  var OB_DRAFT = 'liftly-onboarding-draft';
  var OB_STEPS = [
    { id: 'about', title: 'About you', lead: 'A few basics so your targets fit you.' },
    { id: 'body', title: 'Your body', lead: 'Used for your calorie and protein estimates.' },
    { id: 'goal', title: 'Your goal', lead: 'This shapes your calorie target and rep ranges.' },
    { id: 'training', title: 'Your training', lead: 'Your weekly split is built around this.' },
    { id: 'review', title: 'Check and save', lead: 'Edit anything before you save.' }
  ];
  var OB_GOALS = [['recomp', 'Build strength', 'Get stronger on the big lifts, lose a little fat'], ['gain', 'Gain muscle', 'Add size with a small calorie surplus'], ['lose', 'Lose fat', 'Steady fat loss while keeping muscle'], ['fit', 'General fitness', 'Feel fitter and maintain your weight']];
  var OB_EXP = [['new', 'New to lifting', 'Under 3 months'], ['some', 'Beginner', 'Under 1 year'], ['regular', 'Intermediate', '1–3 years'], ['experienced', 'Advanced', '3+ years']];
  var OB_EQUIP = [['Full gym', 'Full gym', 'Barbells, machines, cables'], ['Home gym', 'Home', 'Dumbbells and a bench'], ['Bodyweight', 'Bodyweight only', 'No equipment needed']];
  var ob = { el: null, step: 0, data: null, errors: {}, saving: false };
  function profileComplete() {
    if (app.profileCompletedAt) return true;
    // People who already set up Build with their name before onboarding existed are treated as done.
    return !!(app.build && R.buildValid(app.build) && app.name && app.name !== 'Athlete' && app.build.experience && app.build.equipment);
  }
  function obSignedIn() { return CLOUD && window.LiftlyCloud && window.LiftlyCloud.signedIn && window.LiftlyCloud.signedIn(); }
  function maybeOnboard() {
    if (!obSignedIn() || !sync.ready) return;
    if (profileComplete()) { if (ob.el && !ob.saving) { closeOnboarding(); toast('Your profile was completed on another device.'); } return; }
    if (!ob.el) openOnboarding();
  }
  function obPrefill() {
    var b = app.build || {}, lw = latestWeight(), draft = readJson(OB_DRAFT);
    var d = {
      name: app.name && app.name !== 'Athlete' ? app.name : '', age: b.age || '', sex: b.sex || '',
      height: b.height || '', weight: b.weight || (lw ? num(lw.kg) : ''), targetWeight: b.targetWeight || '',
      goal: b.goal || '', pace: b.pace || 'balanced', experience: b.experience || '',
      days: b.days || '', sessionLength: b.sessionLength || 60, equipment: b.equipment || '',
      hUnit: 'cm', wUnit: 'kg', rebuild: false
    };
    if (draft && typeof draft === 'object' && draft.data) { Object.keys(d).forEach(function (k) { if (draft.data[k] != null && draft.data[k] !== '') d[k] = draft.data[k]; }); return { data: d, step: Math.max(0, Math.min(OB_STEPS.length - 1, Number(draft.step) || 0)) }; }
    return { data: d, step: 0 };
  }
  function obSaveDraft() { try { localStorage.setItem(OB_DRAFT, JSON.stringify({ step: ob.step, data: ob.data })); } catch (_) {} }
  function hasOwnSplit() { return logger.workouts.length > 0; }
  function openOnboarding() {
    var pre = obPrefill();
    ob.data = pre.data; ob.step = pre.step; ob.shown = null; ob.errors = {}; ob.saving = false;
    var el = document.createElement('div');
    el.className = 'ob-backdrop';
    el.innerHTML = '<div class="ob-dialog lx-two" role="dialog" aria-modal="true" aria-labelledby="ob-title" aria-describedby="ob-lead"></div>';
    document.body.appendChild(el);
    document.documentElement.classList.add('ob-locked');
    ob.el = el; ob.prevFocus = document.activeElement;
    el.addEventListener('submit', obSubmit);
    el.addEventListener('click', obClick);
    el.addEventListener('keydown', obKey);
    el.addEventListener('input', obInput);
    el.addEventListener('change', obInput);
    obRender(true);
  }
  function closeOnboarding() {
    if (!ob.el) return;
    var el = ob.el; ob.el = null; ob.saving = false;
    if (canMove()) { el.inert = true; el.classList.add('leaving'); setTimeout(function () { el.remove(); }, 170); } else el.remove();
    document.documentElement.classList.remove('ob-locked');
  }
  function obHint(k, t) { return t ? ' <small id="ob-hint-' + k + '">' + t + '</small>' : ''; }
  function obErr(k) { return ob.errors[k] ? '<p class="ob-error" id="ob-err-' + k + '">' + esc(ob.errors[k]) + '</p>' : ''; }
  function obAria(k) { return ob.errors[k] ? ' aria-invalid="true" aria-describedby="ob-err-' + k + '"' : ''; }
  function obCls(k, x) { return 'ob-field' + (x ? ' ' + x : '') + (ob.errors[k] ? ' has-error' : ''); }
  // One answer in big figures, with its unit beside it.
  function obNum(k, label, required, unit, attrs, value, hint, side) {
    return '<div class="' + obCls(k) + '"><div class="ob-label-row"><label for="ob-' + k + '">' + label + obHint(k, hint) + '</label>' + (side || '') + '</div><div class="lx-num"><input class="lx-n" id="ob-' + k + '" name="' + k + '" type="number" ' + attrs + ' value="' + esc(value) + '"' + (required ? ' aria-required="true"' : '') + obAria(k) + '><span>' + unit + '</span></div>' + obErr(k) + '</div>';
  }
  // Radio buttons that look like big buttons: arrow keys and screen readers work as with any radio group.
  function obChoices(k, label, required, list, cls, hint) {
    return '<fieldset class="' + obCls(k, 'ob-choices') + '"' + (ob.errors[k] ? ' aria-describedby="ob-err-' + k + '"' : '') + '><legend>' + label + obHint(k, hint) + '</legend><div class="ob-options ' + (cls || '') + '">' +
      list.map(function (o, i) { var on = String(ob.data[k]) === String(o[0]); return '<label class="ob-option' + (on ? ' selected' : '') + '"><input type="radio" name="' + k + '" value="' + esc(o[0]) + '"' + (on ? ' checked' : '') + (required && i === 0 ? ' required' : '') + '><b>' + esc(o[1]) + '</b>' + (o[2] ? '<small>' + esc(o[2]) + '</small>' : '') + '</label>'; }).join('') +
      '</div>' + obErr(k) + '</fieldset>';
  }
  function obUnitToggle(k, opts) {
    return '<div class="ob-units" role="group" aria-label="Units">' + opts.map(function (u) { return '<button type="button" data-ob-unit="' + k + '" data-unit="' + u[0] + '" aria-pressed="' + (ob.data[k] === u[0]) + '">' + u[1] + '</button>'; }).join('') + '</div>';
  }
  function ftIn(cm) { var t = num(cm) / 2.54; if (!(t > 0)) return { ft: '', inch: '' }; var ft = Math.floor(t / 12), inch = Math.round(t - ft * 12); if (inch === 12) { ft++; inch = 0; } return { ft: ft, inch: inch }; }
  function obStepHtml() {
    var d = ob.data, s = OB_STEPS[ob.step].id;
    if (s === 'about') return '<div class="' + obCls('name') + '"><label for="ob-name">Your name</label><input id="ob-name" name="name" type="text" maxlength="40" autocomplete="given-name" spellcheck="false" value="' + esc(d.name) + '" aria-required="true"' + obAria('name') + '>' + obErr('name') + '</div>' +
      obNum('age', 'Age', true, 'years', 'inputmode="numeric" min="18" max="80" step="1"', d.age, '18 to 80, the ages the calorie formula covers') +
      obChoices('sex', 'Sex', true, [['female', 'Female'], ['male', 'Male']], 'two', 'only used by the calorie formula (Mifflin–St Jeor)');
    if (s === 'body') {
      var fi = ftIn(d.height), lb = d.weight ? Math.round(num(d.weight) * 2.20462 * 10) / 10 : '', tlb = d.targetWeight ? Math.round(num(d.targetWeight) * 2.20462 * 10) / 10 : '', wIsLb = d.wUnit === 'lb', hu = obUnitToggle('hUnit', [['cm', 'cm'], ['ft', 'ft / in']]);
      var height = d.hUnit === 'ft'
        ? '<div class="' + obCls('height') + '"><div class="ob-label-row"><span class="ob-label" id="ob-h-label">Height</span>' + hu + '</div><div class="ob-pair" role="group" aria-labelledby="ob-h-label"><div class="lx-num"><input class="lx-n" id="ob-height" name="heightFt" type="number" inputmode="numeric" min="4" max="7" step="1" value="' + esc(fi.ft) + '" aria-label="Height, feet"' + obAria('height') + '><span>ft</span></div><div class="lx-num"><input class="lx-n" name="heightIn" type="number" inputmode="numeric" min="0" max="11" step="1" value="' + esc(fi.inch) + '" aria-label="Height, inches"' + obAria('height') + '><span>in</span></div></div>' + obErr('height') + '</div>'
        : obNum('height', 'Height', true, 'cm', 'inputmode="decimal" min="130" max="220" step="0.5"', d.height, '', hu);
      return height + obNum('weight', 'Weight now', true, wIsLb ? 'lb' : 'kg', 'inputmode="decimal" step="0.1" min="' + (wIsLb ? 77 : 35) + '" max="' + (wIsLb ? 551 : 250) + '"', wIsLb ? lb : d.weight, '', obUnitToggle('wUnit', [['kg', 'kg'], ['lb', 'lb']])) +
        obNum('targetWeight', 'Target weight', false, wIsLb ? 'lb' : 'kg', 'inputmode="decimal" step="0.1"', wIsLb ? tlb : d.targetWeight, 'optional, draws your goal curve');
    }
    if (s === 'goal') return obChoices('goal', '<span class="ob-sr">Main goal</span>', true, OB_GOALS, 'one') +
      obChoices('pace', 'Pace', false, [['steady', 'Steady'], ['balanced', 'Balanced'], ['aggressive', 'Faster']], 'three', 'optional, balanced suits most people');
    if (s === 'training') return obChoices('days', 'Days a week', true, [3, 4, 5, 6].map(function (n) { return [n, n]; }), 'four big') +
      obChoices('experience', 'Experience', true, OB_EXP, 'two') +
      obChoices('equipment', 'Where', true, OB_EQUIP, 'three') +
      obChoices('sessionLength', 'Minutes a session', false, [45, 60, 75, 90].map(function (n) { return [n, n]; }), 'four', 'optional');
    var lbl = function (list, v) { var f = list.find(function (o) { return String(o[0]) === String(v); }); return f ? f[1] : '—'; };
    var row = function (k, v) { return '<div><dt>' + k + '</dt><dd>' + esc(v) + '</dd></div>'; };
    var sec = function (i, rows, cls) { return '<section class="ob-review-sec"><div class="ob-review-head"><h3>' + OB_STEPS[i].title + '</h3><button type="button" class="lx-a" data-ob-go="' + i + '">Edit<span class="ob-sr"> ' + OB_STEPS[i].title.toLowerCase() + '</span></button></div><dl class="' + (cls || '') + '">' + rows + '</dl></section>'; };
    var ht = num(d.height), fi2 = ftIn(ht);
    return '<div class="ob-review">' +
      sec(1, row('kg now', num(d.weight).toFixed(1)) + (d.targetWeight ? row('kg target', num(d.targetWeight).toFixed(1)) : row('target', '–')) + row('cm, or ' + fi2.ft + '′' + fi2.inch + '″', ht), 'big') +
      sec(3, row('days a week', d.days) + row('minutes', d.sessionLength) + row('Experience', lbl(OB_EXP, d.experience)) + row('Where', lbl(OB_EQUIP, d.equipment)), 'big mix') +
      sec(2, row('Main goal', lbl(OB_GOALS, d.goal)) + row('Pace', { steady: 'Steady', balanced: 'Balanced', aggressive: 'Faster' }[d.pace] || 'Balanced')) +
      sec(0, row('Name', d.name) + row('Age', d.age + ' years') + row('Sex', d.sex === 'male' ? 'Male' : 'Female')) + '</div>' +
      (hasOwnSplit() ? '<label class="ob-check"><input type="checkbox" name="rebuild"' + (d.rebuild ? ' checked' : '') + '><span><b>Rebuild my weekly split from these answers</b><small>Off: your current workouts stay exactly as they are. On: Build’s workouts are replaced and their unfinished sets cleared; your own workouts and finished history are kept.</small></span></label>' : '<p class="ob-note">Saving builds a ' + d.days + '-day split in Training and sets your calorie and protein targets. You can change everything later in Build.</p>');
  }
  function obRender(focusHeading) {
    if (!ob.el) return;
    var n = OB_STEPS.length, st = OB_STEPS[ob.step], last = ob.step === n - 1, errs = Object.keys(ob.errors);
    var dlg = ob.el.querySelector('.ob-dialog'), was = ob.shown; ob.shown = ob.step;
    dlg.innerHTML = '<div class="lx-l"><span class="lx-logo">Liftly</span><button type="button" class="lx-a ob-out-top" data-ob-signout>Sign out</button>' + plateHtml(null, ob.step + 1, n) +
      '<p class="lx-k" role="progressbar" aria-label="Profile setup progress" aria-valuemin="1" aria-valuemax="' + n + '" aria-valuenow="' + (ob.step + 1) + '" aria-valuetext="Step ' + (ob.step + 1) + ' of ' + n + ': ' + st.title + '">Step ' + (ob.step + 1) + ' of ' + n + '</p>' +
      '<h2 id="ob-title" class="lx-n" tabindex="-1" aria-label="' + st.title + '">' + st.title.replace(/^(\S+) /, '$1|').split('|').map(function (t) { return '<span>' + t + '</span>'; }).join('') + '</h2>' +
      '<ol class="ob-steps" aria-hidden="true">' + OB_STEPS.map(function (s, i) { return '<li class="' + (i <= ob.step ? 'on' : '') + '">' + s.title + '</li>'; }).join('') + '</ol></div>' +
      '<form class="lx-f ob-form" novalidate><div class="ob-top"><p id="ob-lead">' + st.lead + (last ? '' : ' Everything is needed unless it says optional.') + '</p><button type="button" class="lx-a" data-ob-signout>Sign out</button></div>' +
      '<div class="ob-summary" role="alert" aria-live="assertive">' + (errs.length ? '<b>Please fix ' + (errs.length === 1 ? 'this' : 'these ' + errs.length) + ' before continuing:</b><ul>' + errs.map(function (k) { return '<li><a href="#ob-' + k + '" data-ob-focus="' + k + '">' + esc(ob.errors[k]) + '</a></li>'; }).join('') + '</ul>' : '') + '</div>' +
      '<div class="ob-body">' + obStepHtml() + '</div>' +
      '<footer class="ob-foot"><p class="ob-status" role="status" aria-live="polite"></p><div class="ob-actions">' + (ob.step > 0 ? '<button type="button" class="lx-b quiet" data-ob-back>Back</button>' : '') +
      '<button type="submit" class="lx-b ob-next">' + (last ? 'Save my profile' : 'Continue') + '</button></div></footer></form>';
    if (focusHeading) { var h = dlg.querySelector('#ob-title'); if (h) h.focus({ preventScroll: true }); ob.el.scrollTop = 0; }
    if (canMove() && was !== ob.step) { // the next notch lights up and the plate turns by it; the answers come from the side you are going to
      var fwd = was == null || ob.step > was, dx = fwd ? 64 : -64;
      $('.plate svg', dlg).animate([{ transform: 'rotate(' + (fwd ? -72 : 72) + 'deg)' }, { transform: 'none' }], { duration: 480, easing: OUT });
      if (fwd) $$('.plate .seg', dlg)[ob.step].animate([{ stroke: '#6E070F' }, { stroke: '#F4F1ED' }], { duration: 480, easing: 'ease-out' });
      $$('#ob-title span', dlg).forEach(function (s, i) { s.animate([{ transform: 'translateY(32px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 320, delay: i * 45, easing: OUT, fill: 'backwards' }); });
      if (was != null) $('.ob-body', dlg).animate([{ transform: 'translateX(' + dx + 'px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 280, easing: OUT });
    }
  }
  // Read the visible step's inputs into ob.data (converting units to cm / kg).
  function obCollect() {
    var f = ob.el && ob.el.querySelector('.ob-form'); if (!f) return;
    var d = ob.data, E = f.elements, s = OB_STEPS[ob.step].id;
    var val = function (n) { return E[n] ? String(E[n].value).trim() : null; };
    var radio = function (n) { var r = f.querySelector('input[name="' + n + '"]:checked'); return r ? r.value : ''; };
    if (s === 'about') { d.name = val('name').replace(/\s+/g, ' '); d.age = val('age'); d.sex = radio('sex'); }
    if (s === 'body') {
      if (d.hUnit === 'ft') { var ft = val('heightFt'), inch = val('heightIn'); d.height = ft === '' && inch === '' ? '' : (ft === '' || isNaN(ft) || isNaN(inch || 0)) ? 'x' : String(Math.round((num(ft) * 12 + num(inch || 0)) * 2.54 * 2) / 2); }
      else d.height = val('height');
      var toKg = function (v) { if (v === '') return ''; if (isNaN(v)) return 'x'; return d.wUnit === 'lb' ? String(Math.round(num(v) / 2.20462 * 100) / 100) : v; };
      d.weight = toKg(val('weight')); d.targetWeight = toKg(val('targetWeight'));
    }
    if (s === 'goal') { d.goal = radio('goal'); d.pace = radio('pace') || 'balanced'; }
    if (s === 'training') { d.experience = radio('experience'); d.days = radio('days'); d.equipment = radio('equipment'); d.sessionLength = radio('sessionLength') || 60; }
    if (s === 'review') d.rebuild = !!(E.rebuild && E.rebuild.checked);
  }
  function obValidate(stepIndex) {
    var d = ob.data, e = {}, s = OB_STEPS[stepIndex].id, isNum = function (v) { return v !== '' && v != null && isFinite(Number(v)); };
    var lb = d.wUnit === 'lb';
    if (s === 'about') {
      if (!d.name) e.name = 'Enter your name.'; else if (d.name.length > 40) e.name = 'Keep your name under 40 characters.'; else if (!/[\p{L}\p{N}]/u.test(d.name)) e.name = 'Your name needs at least one letter or number.';
      if (!isNum(d.age)) e.age = 'Enter your age in years.'; else if (Number(d.age) % 1) e.age = 'Enter your age as a whole number.'; else if (Number(d.age) < 18 || Number(d.age) > 80) e.age = 'Age must be between 18 and 80.';
      if (d.sex !== 'male' && d.sex !== 'female') e.sex = 'Choose the sex used for the calorie formula.';
    }
    if (s === 'body') {
      if (d.height === '') e.height = 'Enter your height.'; else if (!isNum(d.height)) e.height = 'Height must be a number.'; else if (Number(d.height) < 130 || Number(d.height) > 220) e.height = d.hUnit === 'ft' ? 'Height must be between 4 ft 3 in and 7 ft 2 in.' : 'Height must be between 130 and 220 cm.';
      if (d.weight === '') e.weight = 'Enter your current weight.'; else if (!isNum(d.weight)) e.weight = 'Weight must be a number.'; else if (Number(d.weight) < 35 || Number(d.weight) > 250) e.weight = lb ? 'Weight must be between 77 and 551 lb.' : 'Weight must be between 35 and 250 kg.';
      if (d.targetWeight !== '' && d.targetWeight != null) { if (!isNum(d.targetWeight)) e.targetWeight = 'Target weight must be a number, or leave it blank.'; else if (Number(d.targetWeight) < 35 || Number(d.targetWeight) > 250) e.targetWeight = lb ? 'Target weight must be between 77 and 551 lb, or blank.' : 'Target weight must be between 35 and 250 kg, or blank.'; }
    }
    if (s === 'goal' && !OB_GOALS.some(function (g) { return g[0] === d.goal; })) e.goal = 'Choose your main goal.';
    if (s === 'training') {
      if (!OB_EXP.some(function (g) { return g[0] === d.experience; })) e.experience = 'Choose your training experience.';
      if ([3, 4, 5, 6].indexOf(Number(d.days)) < 0) e.days = 'Choose how many days a week you can train.';
      if (!OB_EQUIP.some(function (g) { return g[0] === d.equipment; })) e.equipment = 'Choose where you train.';
    }
    return e;
  }
  function obSubmit(ev) {
    ev.preventDefault();
    if (ob.saving) return;
    obCollect();
    ob.errors = obValidate(ob.step);
    if (Object.keys(ob.errors).length) { obRender(false); var first = ob.el.querySelector('[aria-invalid="true"], .has-error input'); if (first) first.focus(); return; }
    if (ob.step < OB_STEPS.length - 1) { ob.step++; obSaveDraft(); obRender(true); return; }
    // Final save: re-check every step (a draft from an older visit could be stale).
    for (var i = 0; i < OB_STEPS.length - 1; i++) { var e = obValidate(i); if (Object.keys(e).length) { ob.step = i; ob.errors = e; obRender(true); return; } }
    obFinish();
  }
  function obFinish() {
    var d = ob.data, prev = app.build || {};
    if (!obSignedIn()) { obStatus('You were signed out. Sign in again to save your profile.'); return; }
    var b = Object.assign({ steps: 6000, protein: 'moderate', stepGoal: 8000, flexMeals: 0, bodyFat: '', eventEnabled: false, eventDate: '' }, prev, {
      sex: d.sex, age: Number(d.age), height: Number(d.height), weight: Math.round(Number(d.weight) * 10) / 10,
      targetWeight: d.targetWeight === '' || d.targetWeight == null ? '' : Math.round(Number(d.targetWeight) * 10) / 10,
      goal: d.goal, pace: d.pace || 'balanced', experience: d.experience, days: Number(d.days), sessionLength: Number(d.sessionLength) || 60, equipment: d.equipment
    });
    delete b.savedAt; delete b.targets;
    var t = R.buildTargets(b);
    if (!t.valid) { obStatus('Some answers are outside the supported range. Check your age, height and weight.'); return; }
    ob.saving = true;
    var btn = ob.el.querySelector('.ob-next'); if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
    if (canMove()) $('.plate svg', ob.el).animate([{ transform: 'none' }, { transform: 'rotate(360deg)' }], { duration: 500, easing: OUT });
    var keepSplit = hasOwnSplit() && !d.rebuild;
    commitBuild(Object.assign({ name: d.name }, b), { keepSplit: keepSplit });
    app.profileCompletedAt = new Date().toISOString();
    save();
    obStatus('Saving to your account…');
    var done = function (synced) {
      try { localStorage.removeItem(OB_DRAFT); } catch (_) {}
      closeOnboarding(); setView('today');
      toast(synced ? 'Profile saved to your account. Welcome, ' + app.name + '.' : 'Profile saved on this device. It will sync to your account when the connection is back.');
    };
    pushNow().then(function () { done(sync.status === 'synced'); }, function () { done(false); });
  }
  function obStatus(msg) { var s = ob.el && ob.el.querySelector('.ob-status'); if (s) s.textContent = msg; }
  function obClick(ev) {
    var t = ev.target.closest('button, a'); if (!t || !ob.el.contains(t)) return;
    if (t.hasAttribute('data-ob-back')) { obCollect(); ob.errors = {}; ob.step = Math.max(0, ob.step - 1); obSaveDraft(); obRender(true); }
    else if (t.hasAttribute('data-ob-go')) { obCollect(); ob.errors = {}; ob.step = Number(t.getAttribute('data-ob-go')); obSaveDraft(); obRender(true); }
    else if (t.hasAttribute('data-ob-unit')) { obCollect(); var k = t.getAttribute('data-ob-unit'), keepErr = {}; ob.data[k] = t.getAttribute('data-unit'); ob.errors = keepErr; obSaveDraft(); obRender(false); var nb = ob.el.querySelector('[data-ob-unit="' + k + '"][data-unit="' + ob.data[k] + '"]'); if (nb) nb.focus(); }
    else if (t.hasAttribute('data-ob-focus')) { ev.preventDefault(); var f = ob.el.querySelector('#ob-' + t.getAttribute('data-ob-focus')) || ob.el.querySelector('input[name="' + t.getAttribute('data-ob-focus') + '"]'); if (f) f.focus(); }
    else if (t.hasAttribute('data-ob-signout')) { obCollect(); obSaveDraft(); askConfirm('Sign out?', 'Setup isn’t saved yet. You can finish it the next time you sign in.', 'Sign out').then(function (ok) { if (ok && window.LiftlyCloud) window.LiftlyCloud.signOut(); }); }
  }
  function obInput(ev) {
    var t = ev.target;
    if (t.type === 'radio') { $$('input[name="' + t.name + '"]', ob.el).forEach(function (r) { r.closest('.ob-option').classList.toggle('selected', r.checked); }); }
    if (ev.type === 'change') { obCollect(); obSaveDraft(); }
  }
  function obKey(ev) {
    if (ev.key === 'Escape') { ev.stopPropagation(); ev.preventDefault(); return; } // setup must be finished or signed out of
    if (ev.key !== 'Tab') return;
    var f = $$('button:not([disabled]), input:not([disabled]):not([type="hidden"]), select, a[href], [tabindex="0"]', ob.el).filter(function (x) { return x.offsetParent !== null && !(x.type === 'radio' && !x.checked && $('input[name="' + x.name + '"]:checked', ob.el)); });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (ev.shiftKey && (document.activeElement === first || document.activeElement === $('#ob-title', ob.el))) { ev.preventDefault(); last.focus(); }
    else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
  }

  /* ================= Morning weigh-in, yesterday check, treadmill calculator ================= */
  function nowHM() { var d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function weighedToday() { return app.weights.some(function (w) { return R.dateKey(w.date) === today(); }); }
  function yesterdayGaps() {
    var y = daysAgoKey(1), meals = app.meals.filter(function (m) { return m.date === y; });
    var steps = stepsOn(y);
    return { day: y, kcal: Math.round(mealTotals(meals).kcal), entries: meals.length, steps: steps, missingFood: !meals.length, missingSteps: !steps };
  }
  // Shown once a day, after the first weigh-in, when yesterday has no food or no steps logged.
  function yesterdayCheck() {
    var g = yesterdayGaps();
    if (!g.missingFood && !g.missingSteps) return;
    app.yesterdayCheck = today(); save();
    var el = document.createElement('div');
    el.className = 'lc-backdrop yc-backdrop';
    var box = function (name, label, hint, unit, max) { return '<div class="ob-field"><label for="yc-' + name + '">' + label + (hint ? ' <small>' + hint + '</small>' : '') + '</label><div class="lx-num"><input class="lx-n" id="yc-' + name + '" name="' + name + '" type="number" inputmode="numeric" min="0" max="' + max + '" step="1" placeholder="0">' + (unit ? '<span>' + unit + '</span>' : '') + '</div></div>'; };
    el.innerHTML = '<form class="lc-dialog yc-dialog" role="dialog" aria-modal="true" aria-labelledby="yc-title" aria-describedby="yc-lead" novalidate><h2 id="yc-title" class="lx-n">Fill in yesterday?</h2>' +
      '<p class="yc-lead" id="yc-lead">' + (g.missingFood && g.missingSteps ? 'No food and no steps were' : g.missingFood ? 'No food was' : 'No steps were') + ' logged on ' + esc(new Date(g.day + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })) + '. A rough total still helps your weight trend. Leave anything blank to skip it.</p><div class="yc-boxes">' +
      (g.missingFood ? box('kcal', 'Calories eaten', '', 'kcal', 10000) + '<div class="yc-pair">' + box('p', 'Protein', 'optional', 'g', 600) + (g.missingSteps ? box('steps', 'Steps', '', '', 100000) : '') + '</div>' : '<p class="yc-have">Food: ' + g.kcal.toLocaleString() + ' kcal in ' + g.entries + ' entr' + (g.entries === 1 ? 'y' : 'ies') + '</p>') +
      (g.missingSteps ? (g.missingFood ? '' : box('steps', 'Steps', 'from your phone or watch', '', 100000)) : '<p class="yc-have">Steps: ' + g.steps.toLocaleString() + '</p>') + '</div>' +
      '<p class="yc-err" role="alert"></p><div class="lc-actions"><button type="button" class="lx-b quiet" data-yc="skip">Skip</button><button type="submit" class="lx-b">Save</button></div></form>';
    var prev = document.activeElement;
    function close() { document.removeEventListener('keydown', key, true); leave(el); if (prev && prev.focus) try { prev.focus({ preventScroll: true }); } catch (_) {} }
    function key(e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } }
    el.addEventListener('click', function (e) { if (e.target === el || e.target.closest('[data-yc="skip"]')) close(); });
    el.querySelector('form').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target, err = f.querySelector('.yc-err'), kcalV = f.elements.kcal ? f.elements.kcal.value.trim() : '', pV = f.elements.p ? f.elements.p.value.trim() : '', stV = f.elements.steps ? f.elements.steps.value.trim() : '';
      var kcal = num(kcalV), p = num(pV), steps = num(stV);
      if (kcalV && !(kcal > 0 && kcal <= 10000)) { err.textContent = 'Calories should be between 1 and 10,000.'; f.elements.kcal.focus(); return; }
      if (pV && !(p >= 0 && p <= 600)) { err.textContent = 'Protein should be between 0 and 600 g.'; f.elements.p.focus(); return; }
      if (pV && kcalV && p * 4 > kcal) { err.textContent = 'That much protein is more calories than the total. Check both numbers.'; f.elements.p.focus(); return; }
      if (pV && !kcalV) { err.textContent = 'Add the calorie total too, or clear protein.'; f.elements.kcal.focus(); return; }
      if (stV && !(steps > 0 && steps <= 100000)) { err.textContent = 'Steps should be between 1 and 100,000.'; f.elements.steps.focus(); return; }
      if (!kcalV && !stV) { close(); return; }
      var saved = [];
      if (kcalV) { app.meals.push({ id: uid('m'), name: 'Yesterday · quick total', amount: 1, unit: 'serving', kcal: Math.round(kcal), p: pV ? Math.round(p) : 0, c: 0, f: 0, date: g.day, source: 'quick' }); saved.push(Math.round(kcal).toLocaleString() + ' kcal'); }
      if (stV) { setSteps(g.day, steps); saved.push(Math.round(steps).toLocaleString() + ' steps'); }
      save(); close(); render(); toast('Added to ' + fmtDate(g.day) + ': ' + saved.join(', ') + '.');
    });
    document.addEventListener('keydown', key, true);
    document.body.appendChild(el);
    var first = el.querySelector('input'); if (first) first.focus();
  }
  function bodyKg() { var lw = latestWeight(); return lw ? num(lw.kg) : app.build && num(app.build.weight) ? num(app.build.weight) : ''; }
  function treadmillPanel() {
    var kg = bodyKg(), last = app.treadmill || { kmh: 5, incline: 6, minutes: 30, mode: 'auto' };
    return '<details class="tm-calc"' + (ui.treadOpen ? ' open' : '') + ' data-tm-details><summary>Treadmill calculator <span>calories from speed + incline</span></summary>' +
      '<form data-form="treadmill" novalidate><div class="tm-grid">' +
      '<label>Speed <small>km/h</small><input name="kmh" type="number" inputmode="decimal" min="1" max="25" step="0.1" value="' + esc(last.kmh) + '" required></label>' +
      '<label>Incline <small>%</small><input name="incline" type="number" inputmode="decimal" min="0" max="15" step="0.5" value="' + esc(last.incline) + '" required></label>' +
      '<label>Time <small>min</small><input name="minutes" type="number" inputmode="numeric" min="1" max="300" step="1" value="' + esc(last.minutes) + '" required></label>' +
      '<label>Bodyweight <small>kg</small><input name="kg" type="number" inputmode="decimal" min="30" max="300" step="0.1" value="' + esc(kg) + '" required></label>' +
      '<label>Pace<select name="mode"><option value="auto"' + (last.mode === 'auto' ? ' selected' : '') + '>Auto</option><option value="walk"' + (last.mode === 'walk' ? ' selected' : '') + '>Walking</option><option value="run"' + (last.mode === 'run' ? ' selected' : '') + '>Running</option></select></label>' +
      '</div><div class="tm-out" aria-live="polite">' + treadmillResultHtml(R.treadmill({ kmh: last.kmh, incline: last.incline, minutes: last.minutes, kg: kg, mode: last.mode })) + '</div>' +
      '<button class="button small lime" type="submit">Log as cardio</button></form></details>';
  }
  function treadmillResultHtml(r) {
    if (r.error) return '<p class="tm-err">' + esc(r.error) + '</p>';
    return '<div class="tm-big"><strong>' + r.kcal + '</strong><span>kcal burned<small>' + r.netKcal + ' above resting · ' + r.kcalPerMin + ' kcal/min · ' + r.mets + ' METs · ' + r.km + ' km</small></span></div>' +
      '<p class="tm-note">' + (r.mode === 'walk' ? 'Walking' : 'Running') + ' equation (ACSM)' + (r.inBetween && r.auto ? '. At 6.5–8 km/h, pick Walking or Running to match what you are doing.' : '.') + ' An estimate: handrail holding lowers the real burn, and individuals vary by about 10–20%.</p>';
  }
  function updateTreadmill(f) {
    var out = f.querySelector('.tm-out'); if (!out) return;
    out.innerHTML = treadmillResultHtml(R.treadmill({ kmh: f.elements.kmh.value, incline: f.elements.incline.value, minutes: f.elements.minutes.value, kg: f.elements.kg.value, mode: f.elements.mode.value }));
  }
  function activityLabel(a) {
    if (a.kind === 'steps') return num(a.value).toLocaleString() + ' steps';
    return num(a.value) + ' min ' + (a.note ? esc(a.note) : 'cardio') + (a.kcal ? ' · ' + num(a.kcal) + ' kcal' : '');
  }

  /* ================= Smart food logging (natural language → AI → review → save) =================
     The AI breaks each dish into ingredients and grams; LiftlyResearch recomputes macros from its ingredient
     table where it can. Without AI (offline, not switched on, or over the daily limit) the offline catalog
     is used and clearly labelled. Saved entries go into app.meals and sync like every other log. */
  var SLOTS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['snacks', 'Snacks'], ['dinner', 'Dinner']];
  function slotLabel(s) { var f = SLOTS.find(function (x) { return x[0] === s; }); return f ? f[1] : 'Earlier entries'; }
  function currentSlot() { return R.mealSlotFor(new Date().getHours()); }
  function blankParse() { return { text: '', slot: currentSlot(), busy: false, status: '', items: [], questions: [], answers: {}, source: '', note: '' }; }
  ui.parse = ui.parse || blankParse();
  function mealPrompt(text, answers) { return R.mealPrompt(text, answers); }
  function offlineParse(text, reason) {
    var parts = String(text).split(/,|;|\n|\+|\band\b|\bwith\b|&/i).map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 12);
    var items = parts.map(function (seg) {
      var food = matchFood(seg);
      if (!food) return { name: seg.slice(0, 80), input: seg, portion: '', grams: 0, kcal: 0, p: 0, c: 0, f: 0, fib: null, basis: 'unknown', unknown: true, confidence: 'low', assumptions: ['Not in the offline food list. Enter values, or estimate again when AI is available.'], ingredients: [], base: null };
      var por = portionFromName(seg, food), amount = por && por.explicit ? por.amount : 1, unit = por && por.explicit ? por.unit : 'serving';
      var m = scaledFood(food, amount, unit), grams = Math.round(entryGrams({ amount: amount, unit: unit, kcal: m.kcal }, food));
      var it = { name: food.name, input: seg, portion: amount + ' ' + unit, grams: grams, kcal: m.kcal, p: m.p, c: m.c, f: m.f, fib: null, basis: 'catalog', confidence: por && por.explicit ? 'medium' : 'low', assumptions: ['Matched “' + food.name + '” in the offline list' + (por && por.explicit ? '' : ' · assumed 1 serving') + '.'], ingredients: [], unknown: false };
      it.base = { grams: it.grams, kcal: it.kcal, p: it.p, c: it.c, f: it.f, fib: null };
      return it;
    });
    return { items: items, questions: [], source: 'offline', note: reason };
  }
  // Turn what the AI (or the offline list) returned into items that say how sure they are.
  function markUncertain(items) {
    items.forEach(function (it) {
      if (it.unknown || it.basis === 'catalog') return;
      var low = it.confidence === 'low' || it.basis === 'ai';
      if (!it.range) { var k = low ? 0.35 : it.basis === 'ingredients' ? 0.2 : 0.25; it.range = { low: Math.round(it.kcal * (1 - k) / 5) * 5, high: Math.round(it.kcal * (1 + k) / 5) * 5 }; }
      if (low && !it.accepted) it.needsCheck = true;
    });
    return items;
  }
  function runMealParse() {
    var P = ui.parse, text = P.text.trim();
    if (!text) { P.status = 'Type what you ate, e.g. “2 chapatis with paneer curry”.'; renderFuel(); return; }
    if (text.length > 600) { P.status = 'That is a lot at once. Split it into a few shorter entries (600 characters max).'; renderFuel(); return; }
    P.busy = true; P.status = 'Understanding your meal…'; renderFuel();
    // 1) Your own recipes and Liftly's starter dishes, calculated from ingredient-level reference data. Works offline.
    var local = F.resolveText(text, { recipes: research.recipes, usual: F.usualPortions(app.meals) });
    var rest = local.unmatched.map(function (u) { return u.text; }).join(', ');
    var finish = function (r) {
      // Keep the order the person typed things in: local items sit at their position, the rest follow in order.
      var merged = [], restItems = (r && r.items || []).slice(), li = local.items, placed = false;
      for (var i = 0; i < local.entries.length; i++) {
        var hit = li.find(function (x) { return x.at === i; });
        if (hit) merged.push(hit.item); else if (!placed) { restItems.forEach(function (x) { merged.push(x); }); placed = true; }
      }
      if (!placed) restItems.forEach(function (x) { merged.push(x); });
      markUncertain(merged);
      var src = !restItems.length ? 'local' : li.length ? 'mixed' : ((r && r.source) || 'ai'), note = r && r.note || '';
      if (src === 'local') note = 'Calculated from ingredient-level reference data using ' + (merged.some(function (x) { return x.recipe && x.recipe.source === 'yours'; }) ? 'your saved recipes and ' : '') + 'Liftly’s starter dishes. Check the oil and portion, then save.';
      else if (src === 'mixed' && r && r.source !== 'offline') note = 'Some items came from your recipes or Liftly’s starter dishes; the rest were interpreted by AI and recomputed from ingredients where possible.';
      P.busy = false; P.items = merged; P.questions = (r && r.questions) || []; P.source = src; P.note = note; P.status = ''; renderFuel(); var f = $('.sl-review'); if (f) { once(f, 'came', 500); f.scrollIntoView({ block: 'nearest' }); }
    };
    if (!rest) return finish({ items: [], questions: [], source: 'local' });
    var offline = function (why) { var o = offlineParse(rest, why); finish(o); };
    // 2) Whatever Liftly does not recognise goes to the AI (if it is on); otherwise the offline list.
    coachAvailable().then(function (s) {
      if (!s) return offline(CLOUD ? 'AI food recognition isn’t switched on for this site yet, so these are offline list matches.' : 'AI isn’t available here, so these are offline list matches.');
      if (navigator.onLine === false) return offline('You’re offline, so these are offline list matches. Your log saves on this device and syncs when you’re back online.');
      var call = typeof s.json === 'function' ? s.json(mealPrompt(rest, P.answers), { kind: 'meal', modelTier: 'default' })
        : s(mealPrompt(rest, P.answers), { kind: 'meal' }).then(function (r) { var m = String(r.text || '').match(/\{[\s\S]*\}/); if (!m) throw new Error('The AI did not return an estimate.'); return JSON.parse(m[0]); });
      return call.then(function (raw) {
        var r = R.normalizeMealParse(raw); r.source = 'ai';
        if (!r.items.length && !r.questions.length) return offline('The AI couldn’t find food in that. Showing offline list matches.');
        finish(r);
      }, function (err) {
        var why = err && err.code === 'rate_limited' ? 'The AI is busy or today’s AI limit is used up' : err && err.code === 'not_granted' ? 'The AI isn’t available for your account right now' : 'The AI request failed';
        offline(why + ', so these are offline list matches. Check the values.');
      });
    });
  }
  function basisLabel(it) {
    if (it.edited && (it.basis === 'my-recipe' || it.basis === 'recipe' || it.basis === 'ingredient' || it.basis === 'ingredients')) return 'Edited by you';
    return it.basis === 'my-recipe' ? 'Your recipe' + (it.recipe && it.recipe.version ? ' v' + it.recipe.version : '')
      : it.basis === 'recipe' ? 'Starter dish estimate' : it.basis === 'ingredient' ? 'From ingredient table'
      : it.basis === 'ingredients' ? 'AI · from ingredients' + (it.coverage < 100 ? ' (' + it.coverage + '% matched)' : '')
      : it.basis === 'ai' ? 'AI estimate' : it.basis === 'catalog' ? 'Offline list' : it.basis === 'edited' ? 'Edited by you' : 'Needs details';
  }
  function parseTotals(items) { return items.reduce(function (a, it) { a.kcal += num(it.kcal); a.p += num(it.p); a.c += num(it.c); a.f += num(it.f); a.fib += num(it.fib); return a; }, { kcal: 0, p: 0, c: 0, f: 0, fib: 0 }); }
  function totalsHtml(t) { return '<b>' + Math.round(t.kcal).toLocaleString() + ' kcal</b><span>' + round1(t.p) + ' g protein · ' + round1(t.c) + ' g carbs · ' + round1(t.f) + ' g fat · ' + round1(t.fib) + ' g fibre</span>'; }
  function smartLogPanel() {
    var P = ui.parse, has = P.items.length || P.questions.length;
    var field = function (i, k, label, val, step) { return '<label><span>' + label + '</span><input type="number" inputmode="decimal" min="0" step="' + (step || 'any') + '" data-sl="' + k + '" data-i="' + i + '" value="' + (val == null || val === '' ? '' : esc(val)) + '"></label>'; };
    var items = P.items.map(function (it, i) {
      var fatI = (it.ingredients || []).findIndex(function (g) { return g.fat; }), fat = fatI >= 0 ? it.ingredients[fatI] : null;
      var canFat = it.recipe || it.basis === 'ingredient' || it.basis === 'ingredients';
      var rangeTxt = it.range && !it.unknown && !(it.edited && !it.recipe) ? '<span class="sl-range" data-sl-range>likely ' + it.range.low + '–' + it.range.high + ' kcal</span>' : '';
      var recipeBtn = (it.ingredients && it.ingredients.length && !it.unknown && it.basis !== 'catalog')
        ? '<button type="button" class="button small ghost" data-action="sl-saverecipe" data-i="' + i + '">' + (it.recipe && it.recipe.source === 'yours' ? 'Save as new version of “' + esc(it.recipe.name) + '”' : 'Save as my version') + '</button>' : '';
      return '<div class="sl-item' + (it.unknown ? ' unknown' : it.needsCheck || it.confidence === 'low' ? ' low' : '') + '" data-sl-item="' + i + '">' +
        '<div class="sl-item-top"><input class="sl-name" data-sl="name" data-i="' + i + '" value="' + esc(it.name) + '" aria-label="Food name" maxlength="80"><button type="button" class="meal-remove" data-action="sl-remove" data-i="' + i + '" aria-label="Remove ' + esc(it.name) + ' from this meal">×</button></div>' +
        '<div class="sl-meta"><span class="sl-badge ' + esc(it.edited ? 'edited' : it.basis) + '">' + esc(basisLabel(it)) + '</span>' + (it.portion ? '<span>' + esc(it.portion) + '</span>' : '') + (it.confidence && !it.unknown ? '<span>' + esc(it.confidence) + ' confidence</span>' : '') + rangeTxt + '</div>' +
        '<div class="sl-grid">' + field(i, 'grams', 'Grams', it.grams || '', 1) + field(i, 'kcal', 'kcal', it.kcal, 1) + field(i, 'p', 'Protein', it.p) + field(i, 'c', 'Carbs', it.c) + field(i, 'f', 'Fat', it.f) + field(i, 'fib', 'Fibre', it.fib) + '</div>' +
        (it.needsCheck ? '<div class="sl-check" role="alert"><p>Liftly can’t pin this down from what you typed, so this is a rough estimate, not a measured value. Change the grams, ingredients or calories, or accept it as an estimate.</p><button type="button" class="button small" data-action="sl-accept" data-i="' + i + '">Accept estimate</button></div>' : '') +
        (it.mismatch ? '<p class="sl-warn">Calories and macros don’t quite add up. Check them.</p>' : '') +
        ((it.questions || []).map(function (q) { return '<div class="sl-fatq"><p>' + esc(q.question) + '</p><div class="sl-opts">' + q.options.map(function (o) { return '<button type="button" class="chip" data-action="sl-fat" data-i="' + i + '" data-g="' + o.grams + '">' + esc(o.label) + '</button>'; }).join('') + '</div></div>'; }).join('')) +
        (it.assumptions.length ? '<ul class="sl-notes">' + it.assumptions.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul>' : '') +
        (canFat ? '<label class="sl-fat"><span>Cooking oil / ghee <small>g in this portion</small></span><input type="number" inputmode="decimal" min="0" step="0.5" data-sl="fat" data-i="' + i + '" value="' + (fat ? Math.round(fat.grams * 10) / 10 : 0) + '"></label>' : '') +
        (it.ingredients.length ? '<details class="sl-ings"><summary>Ingredients used (' + it.ingredients.length + ')</summary><ul>' + it.ingredients.map(function (g, j) { return '<li><span>' + esc(g.name) + (g.ref ? ' <i title="Matched Liftly’s ingredient table">✓</i>' : '') + '</span>' + (canFat ? '<label class="sl-ing-g"><input type="number" inputmode="decimal" min="0" step="0.5" data-sl="ing" data-i="' + i + '" data-j="' + j + '" value="' + Math.round(g.grams * 10) / 10 + '" aria-label="Grams of ' + esc(g.name) + '"> g</label>' : '<b>' + Math.round(g.grams) + ' g</b>') + '</li>'; }).join('') + '</ul></details>' : '') +
        (recipeBtn ? '<div class="sl-item-actions">' + recipeBtn + '</div>' : '') +
        '</div>';
    }).join('');
    var qs = P.questions.map(function (q, qi) {
      var key = (q.item ? q.item + ': ' : '') + q.question, val = P.answers[key] || '';
      return '<div class="sl-q"><p><b>' + esc(q.item || 'Question') + '</b> ' + esc(q.question) + '</p>' + (q.options.length ? '<div class="sl-opts">' + q.options.map(function (o) { return '<button type="button" class="chip' + (val === o ? ' on' : '') + '" data-action="sl-option" data-q="' + qi + '" data-v="' + esc(o) + '" aria-pressed="' + (val === o) + '">' + esc(o) + '</button>'; }).join('') + '</div>' : '') +
        '<input type="text" class="sl-answer" data-sl-answer="' + qi + '" maxlength="200" placeholder="Or type your answer" value="' + esc(val) + '" aria-label="Answer: ' + esc(q.question) + '"></div>';
    }).join('');
    var t = parseTotals(P.items), unknown = P.items.filter(function (it) { return it.unknown && !(num(it.kcal) > 0); }).length;
    var typed = typedMatches(), again = has || P.busy ? '' : addedHtml() + usualFoodsHtml();
    return '<section class="smart-log" aria-labelledby="sl-title">' +
      '<form data-form="smart-food" novalidate' + (P.busy ? ' class="busy"' : '') + '><div class="fh-head"><h4 id="sl-title"><label for="sl-text">What did you eat?</label></h4><label class="sl-slot"><span class="sr-only">Meal</span><select name="slot" aria-label="Meal">' + SLOTS.map(function (s) { return '<option value="' + s[0] + '"' + (P.slot === s[0] ? ' selected' : '') + '>' + s[1] + '</option>'; }).join('') + '</select></label></div>' +
      '<textarea id="sl-text" name="text" rows="2" maxlength="600" placeholder="2 cups rice, 1 bowl pappu and half a serving of yennekatrikai"' + (P.busy ? ' disabled' : '') + '>' + esc(P.text) + '</textarea><i class="sl-load" aria-hidden="true"></i><div class="fd-typed">' + typedHtml(typed) + '</div><span class="fd-say sr-only" role="status"></span>' +
      '<button class="button lime" type="submit"' + (P.busy ? ' disabled' : '') + '>' + estimateLabel(typed) + '</button>' +
      '<p class="sl-status">' + esc(P.status) + '</p></form>' + again +
      (has ? '<div class="sl-review" aria-label="Check before saving">' +
        (P.note ? '<p class="sl-note ' + (P.source === 'offline' ? 'off' : '') + '">' + esc(P.note) + '</p>' : '') +
        (qs ? '<div class="sl-qs"><h5>A few details would make this more accurate</h5>' + qs + '<button type="button" class="button small ghost" data-action="sl-reestimate">Update estimate with my answers</button></div>' : '') +
        items +
        (P.items.length ? '<div class="sl-total" data-sl-total>' + totalsHtml(t) + '</div>' +
          '<div class="sl-actions"><button type="button" class="button lime" data-action="sl-save"' + (unknown ? ' aria-describedby="sl-block"' : '') + '>Save ' + P.items.length + ' item' + (P.items.length === 1 ? '' : 's') + ' to ' + esc(slotLabel(P.slot)) + '</button><button type="button" class="button ghost small" data-action="sl-clear">Clear</button></div>' +
          (unknown ? '<p class="sl-warn" id="sl-block">' + unknown + ' item' + (unknown === 1 ? ' needs' : 's need') + ' details: answer the question, enter calories, or remove it.</p>' : '') : '') +
        '<p class="sl-fine">Estimates. Home recipes, oil and portions vary, so correct anything that looks off. Values are saved as shown.</p></div>' : '') +
      '</section>';
  }
  function updateSlItemDom(i) {
    var it = ui.parse.items[i], box = $('[data-sl-item="' + i + '"]'); if (!it || !box) return;
    ['grams', 'kcal', 'p', 'c', 'f', 'fib'].forEach(function (k) { var inp = $('[data-sl="' + k + '"]', box); if (inp && document.activeElement !== inp) inp.value = it[k] == null ? '' : (k === 'grams' && !it[k] ? '' : it[k]); });
    $$('[data-sl="ing"]', box).forEach(function (inp) { var g = it.ingredients[Number(inp.dataset.j)]; if (g && document.activeElement !== inp) inp.value = Math.round(g.grams * 10) / 10; });
    var fi = it.ingredients.find(function (g) { return g.fat; }), fin = $('[data-sl="fat"]', box); if (fin && document.activeElement !== fin) fin.value = fi ? Math.round(fi.grams * 10) / 10 : 0;
    var b = $('.sl-badge', box); if (b) { b.textContent = basisLabel(it); b.className = 'sl-badge ' + (it.edited ? 'edited' : it.basis); }
    var rg = $('[data-sl-range]', box); if (rg) { if (it.range) rg.textContent = 'likely ' + it.range.low + '–' + it.range.high + ' kcal'; }
    var chk = $('.sl-check', box); if (chk && !it.needsCheck) chk.remove();
    var tot = $('[data-sl-total]'); if (tot) tot.innerHTML = totalsHtml(parseTotals(ui.parse.items));
  }
  function itemFromRecipeBacked(it) { return !!(it.recipe || it.basis === 'ingredient' || it.basis === 'ingredients'); }
  function onSlInput(t) {
    var i = Number(t.dataset.i), it = ui.parse.items[i], k = t.dataset.sl; if (!it) return;
    if (k === 'name') { it.name = t.value; return; }
    var v = t.value === '' ? null : num(t.value);
    it.needsCheck = false; it.accepted = true;
    if (k === 'ing') {
      var g = it.ingredients[Number(t.dataset.j)]; if (!g) return; g.grams = v || 0;
      var keep = it.grams; F.recompute(it); it.grams = Math.round(it.ingredients.filter(function (x) { return !x.fat; }).reduce(function (s2, x) { return s2 + num(x.grams); }, 0) + 0) || keep;
      it.edited = true; if (it.range) it.range = F.rangeFor(it, null, { explicitGrams: true, fatGrams: 0 }); updateSlItemDom(i); return;
    }
    if (k === 'fat') { F.setFat(it, v || 0); it.edited = true; if (it.recipe == null) it.basis = it.basis === 'ai' ? 'ingredients' : it.basis; updateSlItemDom(i); return; }
    if (k === 'grams') {
      if (v > 0 && itemFromRecipeBacked(it) && it.ingredients.length) { F.rescalePortion(it, v); it.edited = true; it.range = F.rangeFor(it, null, { explicitGrams: true }); }
      else if (v > 0 && it.base && it.base.grams > 0) R.scaleMealItem(it, v); else it.grams = v || 0;
    } else {
      it[k] = v; it.basis = 'edited'; it.edited = true; if (k === 'kcal' && v > 0) it.unknown = false;
      it.base = { grams: it.grams, kcal: num(it.kcal), p: num(it.p), c: num(it.c), f: num(it.f), fib: it.fib == null ? null : num(it.fib) };
      it.range = null;
    }
    updateSlItemDom(i);
  }
  function saveItemAsRecipe(i) {
    var it = ui.parse.items[i]; if (!it || !it.ingredients.length) return;
    var name = String(it.name || '').trim(); if (!name) { toast('Give it a name first.'); return; }
    var r = F.saveRecipeVersion(research.recipes, it, { name: name }, new Date().toISOString());
    research.recipes = r.recipes; var rec = research.recipes[r.id];
    it.recipe = { id: r.id, source: 'yours', version: r.version, name: rec.name, variant: '' }; it.basis = 'my-recipe'; it.edited = false; it.needsCheck = false; it.accepted = true;
    ui.recipesOpen = true; save(); renderFuel();
    toast(r.created ? 'Saved “' + rec.name + '” as your recipe. Next time you log it, your version is used.' : '“' + rec.name + '” is now version ' + r.version + '. Your earlier version is kept in My recipes.');
  }
  function saveParsed() {
    var P = ui.parse;
    var bad = P.items.find(function (it) { return it.unknown && !(num(it.kcal) > 0); });
    if (bad) { toast('“' + bad.name + '” needs details first: answer the question, enter calories, or remove it.'); return; }
    var unchecked = P.items.find(function (it) { return it.needsCheck; });
    if (unchecked) { toast('“' + unchecked.name + '” is a rough estimate: change it or choose “Accept estimate” before saving.'); var ub = $('[data-sl-item="' + P.items.indexOf(unchecked) + '"]'); if (ub && ub.scrollIntoView) ub.scrollIntoView({ block: 'nearest' }); return; }
    var nameless = P.items.find(function (it) { return !String(it.name).trim(); });
    if (nameless) { toast('Give every item a name.'); return; }
    var big = P.items.find(function (it) { return num(it.kcal) > 6000 || num(it.p) > 400 || num(it.c) > 800 || num(it.f) > 400; });
    if (big) { toast('“' + big.name + '” looks too large for one item. Check the values.'); return; }
    var stamp = new Date().toISOString();
    P.items.forEach(function (it) {
      app.meals.push({
        id: uid('m'), name: String(it.name).trim(), amount: it.grams > 0 ? Math.round(it.grams) : 1, unit: it.grams > 0 ? 'g' : 'serving',
        kcal: Math.round(num(it.kcal)), p: round1(num(it.p)), c: round1(num(it.c)), f: round1(num(it.f)), fib: it.fib == null ? undefined : round1(num(it.fib)),
        date: foodDay(), slot: P.slot, source: it.basis === 'catalog' ? 'catalog' : (it.edited || it.basis === 'edited') ? 'edited' : (it.basis === 'my-recipe' || it.basis === 'recipe' || it.basis === 'ingredient') ? 'recipe' : 'ai', at: stamp,
        est: { basis: it.basis, confidence: it.confidence, portion: it.portion, input: it.input, assumptions: it.assumptions, recipe: it.recipe || undefined, range: it.range || undefined, edited: it.edited || undefined, accepted: it.accepted && !it.recipe ? true : undefined, ingredients: it.ingredients.map(function (g) { return { name: g.name, grams: Math.round(g.grams) }; }) }
      });
    });
    var n = P.items.length, kc = Math.round(parseTotals(P.items).kcal), slot = slotLabel(P.slot);
    ui.parse = blankParse(); ui.parse.slot = P.slot; ui.added = null;
    save(); renderFuel(); showDayBar();
    var left = targets().calories - mealTotals(dayMeals(foodDay())).kcal;
    toast('Saved ' + n + ' item' + (n === 1 ? '' : 's') + ' to ' + slot + (onToday() ? '' : ', ' + dayName(foodDay())) + ' · ' + kc.toLocaleString() + ' kcal' + (!onToday() ? '' : ' · ' + (left >= 0 ? Math.round(left).toLocaleString() + ' left' : Math.round(-left).toLocaleString() + ' over')));
  }
  function mealLine(m) { return (m.amount ? esc(m.amount) + ' ' + esc(m.unit || 'g') + ', ' : '') + round1(num(m.p)) + ' g protein, ' + round1(num(m.c)) + ' carbs, ' + round1(num(m.f)) + ' fat' + (m.fib != null ? ', ' + round1(num(m.fib)) + ' fibre' : ''); }
  function todayLogHtml(day) {
    var meals = dayMeals(day);
    if (!meals.length) return '<p class="empty fh-line">' + (day === today() ? 'Nothing logged yet today.' : 'Nothing was logged on this day. Anything you add is saved to it.') + '</p>';
    return slotGroups(meals).map(function (g) {
      if (!g.list.length) return g.key === 'other' ? '' : '<div class="slot-group none"><div class="slot-head fh-line"><h5>' + g.name + '</h5><b>–</b></div></div>';
      var kcal = Math.round(g.t.kcal);
      return '<div class="slot-group"><div class="slot-head fh-line"><h5>' + g.name + '<small>' + round1(g.t.p) + ' g protein</small></h5><b data-roll="f:' + day + ':' + g.key + '" data-to="' + kcal + '">' + kcal.toLocaleString() + '<span class="sr-only"> kcal</span></b></div>' +
        g.list.map(function (m) {
          var i = app.meals.indexOf(m), src = m.est && m.est.basis ? basisLabel(m.est) : m.source === 'ai' ? 'AI estimate' : m.source === 'edited' ? 'edited' : m.source === 'quick' ? 'quick total' : '';
          return '<div class="meal-row fh-line' + (ui.food.editIndex === i ? ' editing' : '') + '" data-row="' + esc(S.recId(m)) + '"><span>' + esc(m.name) + '<small>' + mealLine(m) + (src ? '. ' + esc(src) : '') + '</small></span><b>' + Math.round(num(m.kcal)).toLocaleString() + ' kcal</b><button type="button" class="meal-edit" data-action="edit-meal" data-index="' + i + '" ' + keyAttr(m) + ' aria-label="Edit ' + esc(m.name) + '">Edit</button><button type="button" class="meal-remove" data-action="remove-meal" data-index="' + i + '" ' + keyAttr(m) + ' aria-label="Remove ' + esc(m.name) + '">×</button></div>';
        }).join('') + '</div>';
    }).join('');
  }

  /* ================= In-page confirm dialog (browser confirm() is blocked on the hosted page) ================= */
  function askConfirm(title, text, okLabel) {
    return new Promise(function (resolve) {
      var el = document.createElement('div');
      el.className = 'lc-backdrop';
      el.innerHTML = '<div class="lc-dialog" role="alertdialog" aria-modal="true" aria-labelledby="lc-title"' + (text ? ' aria-describedby="lc-msg"' : '') + '><h2 id="lc-title" class="lx-n' + (title.length > 44 ? ' longer' : title.length > 22 ? ' long' : '') + '"></h2>' + (text ? '<p id="lc-msg"></p>' : '') + '<div class="lc-actions"><button type="button" class="lx-b quiet" data-lc="no">Cancel</button><button type="button" class="lx-b" data-lc="yes"></button></div></div>';
      $('#lc-title', el).textContent = title; if (text) $('#lc-msg', el).textContent = text;
      $('[data-lc="yes"]', el).textContent = okLabel || 'Confirm';
      var prev = document.activeElement;
      function done(v) { document.removeEventListener('keydown', key, true); leave(el); if (prev && prev.focus) try { prev.focus({ preventScroll: true }); } catch (_) {} resolve(v); }
      function key(e) { if (e.key === 'Escape') { e.stopPropagation(); done(false); } }
      el.addEventListener('click', function (e) { var b = e.target.closest('[data-lc]'); if (b) done(b.dataset.lc === 'yes'); else if (e.target === el) done(false); });
      document.addEventListener('keydown', key, true);
      document.body.appendChild(el);
      $('[data-lc="yes"]', el).focus();
    });
  }

  /* ================= Hosted mode: claude.ai sign-in, sync, coach, Claude food estimates ================= */
  var HOSTED = !!(window.claude && typeof window.claude.use === 'function');
  var CLOUD = !!window.LIFTLY_CLOUD;            // the standalone Liftly website (accounts via Supabase)
  var IN_CLAUDE = HOSTED && !CLOUD;             // the claude.ai-hosted page
  var ACCOUNT = CLOUD ? 'your Liftly account' : 'your claude.ai account';
  var sync = { status: HOSTED ? 'connecting' : 'local', db: null, base: '', ready: false, lastSent: {}, known: {}, maybe: {}, gen: 0, conflicts: 0, pulling: null, queue: Promise.resolve(), timer: 0, unsub: null };
  function syncLabel() {
    if (saveFailed && spareKept != null) return spareKept ? 'Storage full · kept in spare storage' : 'Storage full · not saved on this device';
    if (CLOUD && window.LiftlyCloud && window.LiftlyCloud.waiting && window.LiftlyCloud.waiting()) return 'Offline · saved on this device, syncs when you’re back';
    return { local: 'Saved on this device', connecting: 'Connecting…', syncing: 'Syncing…', synced: 'Synced to your account', unavailable: CLOUD ? 'This device only · not signed in' : 'This device only · sign-in sync unavailable', error: 'Sync problem · saved on this device' }[sync.status] || '';
  }
  function syncProblem(err) {
    var m = String((err && (err.message || err.code)) || err || '');
    sync.errorText = /permission denied|42501/i.test(m) ? 'Your account’s database won’t let Liftly read or save (permission denied). The site owner needs to run the latest supabase-setup.sql. Your logs are safe on this device and will sync once that is fixed.'
      : /jwt|token|401|not signed/i.test(m) ? 'Your sign-in has expired. Sign out and sign in again; your logs on this device are kept and will sync.'
      : /fetch|network|failed to/i.test(m) ? 'Can’t reach your account right now (offline?). Your logs are safe on this device and will sync when you’re back online.'
      : 'Your account couldn’t be reached' + (m ? ' (' + m.slice(0, 120) + ')' : '') + '. Your logs are safe on this device and will sync when it works again.';
    setSyncStatus('error');
  }
  // Header account control: Sign in / Create account for guests, the account menu when signed in.
  function accountHtml() {
    if (!CLOUD) return '';
    var lc = window.LiftlyCloud, inn = lc && lc.signedIn && lc.signedIn();
    if (lc && lc.waiting && lc.waiting()) return ''; // signed in, waiting for a connection
    if (inn) return '<button type="button" class="acct-btn signed" data-action="account-menu" aria-haspopup="dialog" title="' + esc(lc.email()) + '"><span class="acct-dot" aria-hidden="true"></span><span class="acct-text">Account</span></button>';
    return '<button type="button" class="acct-btn" data-action="open-signin">Sign in</button><button type="button" class="acct-btn primary" data-action="open-signup">Create account</button>';
  }
  function refreshAccount() {
    var el = $('#acct-slot'); if (el) el.innerHTML = accountHtml();
    var top = $('#acct-slot-top'); if (top) top.innerHTML = accountHtml();
    var st = $('#sync-status'); if (st) { st.textContent = syncLabel(); st.dataset.state = saveFailed ? 'error' : sync.status; st.title = saveFailed ? storageFullText() : sync.status === 'error' ? (sync.errorText || '') : ''; }
  }
  function setSyncStatus(st) {
    sync.status = st;
    var el = $('#sync-status');
    if (el) { el.textContent = syncLabel(); el.dataset.state = saveFailed ? 'error' : st; el.title = saveFailed ? storageFullText() : st === 'error' ? (sync.errorText || '') : ''; }
    if (st !== 'error') sync.errorText = '';
    var slot = $('#acct-slot'); if (slot) slot.innerHTML = accountHtml(); var slotTop = $('#acct-slot-top'); if (slotTop) slotTop.innerHTML = accountHtml();
  }
  var OBJECT_DOCS = ['recipes', 'foodDays', 'proposals'];
  function monthOf(k) { return /^\d{4}-\d{2}/.test(k || '') ? String(k).slice(0, 7) : 'undated'; }
  function chunkState() {
    var docs = {}, core = {}, lg = {};
    Object.keys(app).forEach(function (k) { if (['meals', 'weights', 'activities', 'readinessLog', 'targetLog'].indexOf(k) < 0) core[k] = app[k]; });
    Object.keys(logger).forEach(function (k) { if (k !== 'history') lg[k] = logger[k]; });
    var rs = {}; Object.keys(research).forEach(function (k) { if (OBJECT_DOCS.indexOf(k) < 0) rs[k] = research[k]; });
    docs.core = core; docs.logger = lg; docs.research = rs;
    // Per-record documents: two devices editing different recipes or days merge cleanly.
    docs.recipes = research.recipes || {}; docs.fooddays = research.foodDays || {}; docs.proposals = research.proposals || {};
    function chunk(prefix, list, dateOf) { list.forEach(function (x) { var id = prefix + '-' + monthOf(dateOf(x)); (docs[id] = docs[id] || []).push(x); }); }
    chunk('meals', app.meals, function (m) { return m.date; });
    chunk('weights', app.weights, function (w) { return R.dateKey(w.date); });
    chunk('acts', app.activities, function (a) { return a.date; });
    chunk('hist', logger.history, function (h) { return R.dateKey(h.date); });
    chunk('ready', app.readinessLog || [], function (r) { return r.date; });
    chunk('tlog', app.targetLog || [], function (t) { return R.dateKey(t.at) || t.date; });
    var out = {};
    Object.keys(docs).forEach(function (k) { out[k] = JSON.stringify(docs[k]); });
    return out;
  }
  function hasMeaningfulData() { return app.meals.length || app.weights.length || logger.history.length || app.build || app.activities.length || logger.workouts.some(function (w) { return w.source === 'custom'; }); }
  function applyRemote(docs) {
    var core = {}, lg = {}, rs = {}, meals = [], weights = [], acts = [], hist = [], ready = [], tlog = [], rec = {}, fd = {}, prop = {};
    Object.keys(docs).forEach(function (k) {
      var v; try { v = JSON.parse(docs[k]); } catch (_) { return; }
      if (k === 'core') core = v || {}; else if (k === 'logger') lg = v || {}; else if (k === 'research') rs = v || {};
      else if (k === 'recipes') rec = v || {}; else if (k === 'fooddays') fd = v || {}; else if (k === 'proposals') prop = v || {};
      else if (/^ready-/.test(k)) ready = ready.concat(v || []); else if (/^tlog-/.test(k)) tlog = tlog.concat(v || []);
      else if (/^meals-/.test(k)) meals = meals.concat(v || []); else if (/^weights-/.test(k)) weights = weights.concat(v || []);
      else if (/^acts-/.test(k)) acts = acts.concat(v || []); else if (/^hist-/.test(k)) hist = hist.concat(v || []);
    });
    meals.sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
    weights.sort(function (a, b) { return (R.dateKey(a.date) || '').localeCompare(R.dateKey(b.date) || ''); });
    acts.sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
    hist.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
    ready.sort(function (a, b) { return String(a.at || a.date).localeCompare(String(b.at || b.date)); });
    tlog.sort(function (a, b) { return String(a.at).localeCompare(String(b.at)); });
    app = Object.assign({ name: 'Athlete', goal: 'Build strength', days: 3, equipment: 'Full gym', logs: {}, readiness: 'Ready', build: null }, core, { meals: meals, weights: weights, activities: acts, readinessLog: ready, targetLog: tlog });
    logger = Object.assign({ workouts: [], sessions: {}, customExercises: [], restSeconds: 90 }, lg, { history: hist });
    research = Object.assign({ confirmedFood: {} }, rs, { recipes: rec, foodDays: fd, proposals: prop });
    if (!research.confirmedFood) research.confirmedFood = {};
    if (!Array.isArray(logger.workouts)) logger.workouts = [];
    if (!logger.activeId || !findWorkout(logger.activeId)) logger.activeId = logger.workouts[0] ? logger.workouts[0].id : null;
    LIB_INDEX = null;
    followEdit(); writeLocal();
  }
  function schedulePush() {
    if (!sync.ready || !sync.db) return;
    clearTimeout(sync.timer);
    setSyncStatus('syncing');
    sync.timer = setTimeout(pushNow, 900);
  }
  function retryPush(ms) { clearTimeout(sync.retry); sync.retry = setTimeout(schedulePush, ms); }
  function isConflict(err) { return !!err && err.code === 'conflict'; }
  // Another device saved first: read, merge and try again soon. Anything else (offline, signed out): try again later.
  function pushFailed(err) {
    sync.needPull = true; sync.lastError = err;
    if (isConflict(err) && ++sync.conflicts <= 6) { setSyncStatus('syncing'); retryPush(150 * sync.conflicts + Math.random() * 300); return; }
    syncProblem(err); retryPush(15000);
  }
  function pushNow() {
    clearTimeout(sync.timer); sync.timer = 0;
    if (!sync.ready || !sync.db) return Promise.resolve();
    // After being offline, a failed write or a conflict, read the account first and merge, so this device's edits never overwrite another device's.
    if (sync.needPull && sync.onSnap) {
      var colp = sync.db.collection(sync.base);
      if (colp.get) {
        if (!sync.pulling) sync.pulling = colp.get().then(function (snap) { sync.pulling = null; sync.onSnap(snap); if (sync.needPull) retryPush(15000); return sync.queue; }, function (err) { sync.pulling = null; pushFailed(err); });
        return sync.pulling;
      }
    }
    var docs = chunkState(), col = sync.db.collection(sync.base), jobs = [], gen = sync.gen;
    // A job is skipped once newer account data has been merged in (that merge queues its own writes), and not tried after a failed one.
    function ready() { if (sync.gen !== gen) return false; if (sync.needPull) throw sync.lastError; return true; }
    Object.keys(docs).forEach(function (k) {
      if (sync.lastSent[k] === docs[k]) return;
      sync.lastSent[k] = docs[k];
      jobs.push(function () {
        if (!ready()) return;
        // If the reply is lost we cannot know whether this was saved. Remember it, so finding it in the account later is not mistaken for another device's change.
        var maybe = sync.maybe[k] = sync.maybe[k] || []; maybe.push(docs[k]);
        return col.doc(k).set({ key: k, json: docs[k], at: Date.now() }).then(function () { sync.known[k] = docs[k]; delete sync.maybe[k]; }, function (err) { if (isConflict(err)) maybe.pop(); throw err; });
      });
    });
    var gone = Object.keys(sync.lastSent).filter(function (k) { return docs[k] == null; });
    var held = false;
    // Safety: never remove a large share of the account's records on a hunch. A deliberate restore sets allowMassDelete.
    if (gone.length >= 3 && gone.length > Object.keys(sync.lastSent).length / 2 && !sync.allowMassDelete) {
      sync.held = gone.length; held = true;
      sync.errorText = 'Liftly held back deleting ' + gone.length + ' stored records from your account because that looks unintentional. Nothing was removed. If you meant to wipe your data, restore a safety copy or import a backup instead.';
      gone = [];
    }
    sync.allowMassDelete = false;
    gone.forEach(function (k) { delete sync.lastSent[k]; jobs.push(function () { if (!ready()) return; return col.doc(k).delete().then(function () { delete sync.known[k]; }); }); });
    if (!jobs.length) { if (held) setSyncStatus('error'); else setSyncStatus('synced'); return Promise.resolve(); }
    sync.queue = sync.queue.then(function () {
      return jobs.reduce(function (p, job) { return p.then(job); }, Promise.resolve());
    }).then(function () { saveBase(); sync.conflicts = 0; if (held) setSyncStatus('error'); else if (!sync.timer && !sync.needPull) setSyncStatus('synced'); }, function (err) {
      if (!isConflict(err)) console.warn('Liftly sync write failed', err);
      Object.keys(docs).forEach(function (k) { if (sync.lastSent[k] === docs[k] && sync.known[k] !== docs[k]) delete sync.lastSent[k]; });
      saveBase(); pushFailed(err);
    });
    if (held) sync.queue = sync.queue.then(function () { setSyncStatus('error'); });
    return sync.queue;
  }
  // The merge rules live in liftly-sync.js (tested on their own). Recipes keep their own version-aware merge.
  function mergeRecipesDoc(L, Rm, B) {
    try { return JSON.stringify(F.mergeRecipes(JSON.parse(L) || {}, JSON.parse(Rm) || {}, B ? JSON.parse(B) || {} : {})); } catch (_) { return L; }
  }
  // If a merge would drop most of the account's records at once, keep the account's copy instead.
  function keepAgainstMassLoss(merged, remote) {
    var gone = Object.keys(remote).filter(function (k) { return merged[k] == null; });
    if (gone.length >= 3 && gone.length > Object.keys(remote).length / 2) {
      gone.forEach(function (k) { merged[k] = remote[k]; });
      sync.errorText = 'Liftly kept ' + gone.length + ' records in your account that this device’s copy was missing, because losing them looks unintentional. Nothing was removed.';
      sync.heldMerge = true;
    }
    return merged;
  }
  function baseKey() { return 'liftly-sync-base:' + sync.base; }
  function saveBase() { try { localStorage.setItem(baseKey(), JSON.stringify(sync.known)); } catch (_) {} }
  function readBase() { try { return JSON.parse(localStorage.getItem(baseKey()) || 'null'); } catch (_) { return null; } }
  function sameDocs(a, b) { var ka = Object.keys(a), kb = Object.keys(b); return ka.length === kb.length && ka.every(function (k) { return a[k] === b[k]; }); }
  function startSync() {
    if (!HOSTED) return;
    var settled = false;
    var fallback = setTimeout(function () { if (!settled) setSyncStatus('unavailable'); }, 12000);
    Promise.all([window.claude.use('db'), window.claude.use('user')]).then(function (r) {
      var db = r[0], user = r[1];
      if (!db || !user) { settled = true; clearTimeout(fallback); setSyncStatus('unavailable'); return; }
      return user.id().then(function (id) {
        if (!id) throw new Error('No user id');
        sync.db = db; sync.base = 'data/users/' + id;
        var onSnap = function (snap) {
          if (snap.metadata && snap.metadata.fromCache && !snap.docs.length) return; // not known yet
          if (snap.metadata && snap.metadata.hasPendingWrites) return;               // echo of our own write
          var remote = {};
          snap.docs.forEach(function (d) { var v = d.data() || {}; var k = v.key || d.id; if (k && typeof v.json === 'string') remote[k] = v.json; });
          var first = !sync.ready;
          if (first) { settled = true; clearTimeout(fallback); if (CLOUD && !ui.inApp && !ui.landingChosen && !/^#(method|features|home)$/.test(location.hash)) setView('today', { replace: true }); }
          var base = first ? readBase() : sync.known;
          if (!first && !sync.needPull && sameDocs(remote, sync.lastSent)) { if (!sync.timer) setSyncStatus('synced'); return; }
          // A write whose reply was lost did reach the account: what is there is ours, so it is the common ground for this merge.
          if (base) Object.keys(sync.maybe).forEach(function (k) { if (remote[k] != null && sync.maybe[k].indexOf(remote[k]) >= 0) { base = Object.assign({}, base); base[k] = remote[k]; } });
          // This device already had data when it first met this account: keep a safety copy of it before combining the two.
          if (!base && Object.keys(remote).length && hasMeaningfulData()) copyBeforeJoining();
          var local = chunkState(), merged = S.mergeDocs(local, remote, base, mergeRecipesDoc, historyStats);
          merged = keepAgainstMassLoss(merged, remote);
          sync.lastSent = Object.assign({}, remote); sync.known = Object.assign({}, remote); sync.maybe = {}; sync.needPull = false; sync.gen++; sync.ready = true; saveBase();
          if (!sameDocs(merged, local)) {
            applyRemote(merged);
            renderWhenFree();
          }
          if (!sameDocs(merged, remote)) { pushNow(); if (first && !Object.keys(remote).length && hasMeaningfulData()) toast('Your Liftly data is now saved to your account.'); }
          else setSyncStatus('synced');
          if (sync.heldMerge) { sync.heldMerge = false; setSyncStatus('error'); }
          maybeOnboard();
        };
        sync.onSnap = onSnap;
        sync.unsub = db.collection(sync.base).onSnapshot(onSnap, function (err) { console.warn('Liftly sync listen failed', err); settled = true; clearTimeout(fallback); syncProblem(err); });
      });
    }).catch(function (err) { console.warn('Liftly sync unavailable', err); settled = true; clearTimeout(fallback); setSyncStatus('unavailable'); });
  }
  window.addEventListener('online', function () { if (sync.ready && (sync.needPull || sync.status === 'error')) schedulePush(); });
  // Send anything pending when the page is hidden or closed.
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden' && sync.timer) pushNow(); });
  window.addEventListener('pagehide', function () { if (sync.timer) pushNow(); });
  // Redraws nobody asked for (sync, another tab, midnight, the automatic backup) wait until you are free: not while you
  // type, press a button, or have a form part-filled. The data itself is already saved and merged; only the drawing waits.
  var pressing = false;
  function busy() {
    var a = document.activeElement, fields = 'input:not(.pg-scrub), textarea, select';
    if (pressing || editingFood() || $('#view-build.active .build-form[data-dirty]') || (a && a.matches && a.matches(fields) && a.closest('.app-main'))) return true;
    return $$('.app-main .view.active form input, .app-main .view.active form textarea').some(function (f) { return !/^(hidden|checkbox|radio|file|button|submit)$/.test(f.type) && f.value !== f.defaultValue; });
  }
  function renderWhenFree() { if (busy()) sync.pendingRender = true; else if (still > performance.now()) { sync.pendingRender = true; setTimeout(flushRender, still - performance.now()); } else { sync.pendingRender = false; render(); } }
  function flushRender() { if (sync.pendingRender) setTimeout(function () { if (sync.pendingRender) renderWhenFree(); }, 50); }
  document.addEventListener('pointerdown', function () { pressing = true; }, true);
  ['pointerup', 'pointercancel'].forEach(function (n) { document.addEventListener(n, function () { pressing = false; flushRender(); }, true); });
  document.addEventListener('focusout', flushRender);
  // Reading the weight chart: point at it, slide a finger along it, or use the arrow keys. It snaps to days with something in them.
  document.addEventListener('pointermove', function (e) { var s = e.target; if (!s.matches || !s.matches('.pg-scrub') || (e.pointerType !== 'mouse' && !e.buttons)) return; var r = s.getBoundingClientRect(); showDay(s, (e.clientX - r.left) / r.width * scrub.span); });
  document.addEventListener('input', function (e) { if (e.target.matches('.pg-scrub')) showDay(e.target, Number(e.target.value), true); });
  // the browser leaves a half-hidden button where it is: bring the one the keyboard is on fully into the sideways list
  document.addEventListener('focusin', function (e) { if (e.target.matches('.lp-chips button:focus-visible')) e.target.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
  document.addEventListener('focusin', function (e) { if (e.target.matches('.pg-scrub') && e.target.matches(':focus-visible')) showDay(e.target, Number(e.target.value)); });
  document.addEventListener('focusout', function (e) { if (e.target.matches('.pg-scrub')) hideDay(e.target.closest('.pg-chart')); });
  document.addEventListener('pointerout', function (e) { if (e.target.matches && e.target.matches('.pg-scrub') && e.pointerType === 'mouse' && document.activeElement !== e.target) hideDay(e.target.closest('.pg-chart')); });

  /* ---------- Backup export / import (moves data between the local app and the online one) ---------- */
  /* A backup is one JSON file with the data, counts of what is in it, and a checksum, so a damaged or half-written
     copy is caught before anything is replaced. Version 1 files (no checksum) still import. */
  function fnv(str) { var h = 0x811c9dc5; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return ('00000000' + h.toString(16)).slice(-8); }
  function dataCounts(a, l, r) {
    return { meals: (a.meals || []).length, weights: (a.weights || []).length, activities: (a.activities || []).length, workouts: (l.history || []).length, readiness: (a.readinessLog || []).length, targetChanges: (a.targetLog || []).length, recipes: Object.keys((r && r.recipes) || {}).length, foodDays: Object.keys((r && r.foodDays) || {}).length };
  }
  function makeBackup() {
    var body = JSON.stringify({ app: app, logger: logger, research: research });
    return { liftlyBackup: 2, exportedAt: new Date().toISOString(), counts: dataCounts(app, logger, research), checksum: fnv(body), app: app, logger: logger, research: research };
  }
  function backupJson() { return JSON.stringify(makeBackup()); }
  // Returns { ok, error, counts } for a parsed backup object (version 1 or 2).
  function validateBackup(data) {
    if (!data || typeof data !== 'object' || (data.liftlyBackup !== 1 && data.liftlyBackup !== 2) || !data.app || typeof data.app !== 'object' || !data.logger || typeof data.logger !== 'object') return { ok: false, error: 'That file is not a Liftly backup.' };
    ['meals', 'weights', 'activities'].forEach(function (k) { if (data.app[k] != null && !Array.isArray(data.app[k])) data.app[k] = null; });
    if ((data.app.meals === null) || (data.app.weights === null) || (data.app.activities === null) || (data.logger.history != null && !Array.isArray(data.logger.history))) return { ok: false, error: 'This backup’s data is damaged (lists are not lists). Nothing was changed.' };
    var counts = dataCounts(data.app, data.logger, data.research || {});
    if (data.liftlyBackup === 2) {
      var sum = fnv(JSON.stringify({ app: data.app, logger: data.logger, research: data.research }));
      if (sum !== data.checksum) return { ok: false, error: 'This backup file was changed or damaged after it was saved (checksum mismatch). Nothing was changed.' };
      var c0 = data.counts || {}, bad = Object.keys(counts).filter(function (k) { return c0[k] != null && c0[k] !== counts[k]; });
      if (bad.length) return { ok: false, error: 'This backup’s counts do not match its contents (' + bad.join(', ') + '). Nothing was changed.' };
    }
    return { ok: true, counts: counts };
  }

  /* ---------- Safety copies: kept in this browser (IndexedDB) so any change of data can be rolled back ---------- */
  var SAFE_DB = 'liftly-safety', SAFE_KEEP = 4;
  function idb() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) return reject(new Error('no indexedDB'));
      var r = indexedDB.open(SAFE_DB, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('copies', { keyPath: 'id' }); };
      r.onsuccess = function () { resolve(r.result); };
      r.onerror = function () { reject(r.error || new Error('idb')); };
    });
  }
  function idbDo(mode, fn) {
    return idb().then(function (db) { return new Promise(function (resolve, reject) {
      var tx = db.transaction('copies', mode), st = tx.objectStore('copies'), out = fn(st);
      tx.oncomplete = function () { db.close(); resolve(out && out.result !== undefined ? out.result : undefined); };
      tx.onerror = tx.onabort = function () { db.close(); reject(tx.error || new Error('idb tx')); };
    }); });
  }
  // Save a copy, read it back and confirm it matches before reporting success.
  function makeSafetyCopy(reason, backup) {
    var b = backup || makeBackup(), json = JSON.stringify(b), id = Date.now() + '-' + Math.random().toString(36).slice(2, 6);
    var rec = { id: id, owner: ownerTag(), at: b.exportedAt, reason: reason, counts: b.counts, checksum: b.checksum, json: json };
    return idbDo('readwrite', function (st) { st.put(rec); }).then(function () {
      return idbDo('readonly', function (st) { return st.get(id); });
    }).then(function (back) {
      var v = back && back.json ? validateBackup(JSON.parse(back.json)) : { ok: false };
      if (!v.ok) throw new Error('safety copy did not verify');
      return pruneSafety().then(function () { return { id: id, at: rec.at, counts: rec.counts, reason: reason }; });
    });
  }
  // Taken from the data as it is now, before the merge. At most one a day, so repeats can't push older copies out.
  function copyBeforeJoining() {
    var why = 'before joining this account', b = JSON.parse(backupJson());
    listSafety().then(function (list) {
      if (!list.some(function (c) { return c.reason === why && Date.now() - Date.parse(c.at) < 864e5; })) return makeSafetyCopy(why, b);
    }).catch(function () {});
  }
  function listSafety() {
    return idbDo('readonly', function (st) { return st.getAll(); }).then(function (all) {
      return (all || []).filter(function (r) { return r.owner === ownerTag(); }).map(function (r) { return { id: r.id, at: r.at, reason: r.reason, counts: r.counts }; }).sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
    });
  }
  function pruneSafety() {
    return listSafety().then(function (list) { var drop = list.slice(SAFE_KEEP); if (!drop.length) return; return idbDo('readwrite', function (st) { drop.forEach(function (d) { st.delete(d.id); }); }); });
  }
  function fillSafetyList() {
    var el = $('[data-safety-list]'); if (!el) return;
    if (ui.safetyUnavailable) { el.innerHTML = '<p class="progress-note">This browser can’t keep safety copies (private window or storage blocked). Use Export backup to keep a copy.</p>'; return; }
    listSafety().then(function (list) {
      var host = $('[data-safety-list]'); if (!host) return;
      host.innerHTML = list.length ? '<p class="progress-note"><b>Safety copies on this device</b> (only this account’s). Each was read back and checked when saved.</p>' + list.map(function (c) { return '<div class="safety-row"><span>' + esc(new Date(c.at).toLocaleString()) + ' · ' + esc(c.reason) + '<small>' + c.counts.meals + ' food · ' + c.counts.weights + ' weigh-ins · ' + c.counts.workouts + ' workouts · ' + c.counts.activities + ' activities</small></span><button type="button" class="button small ghost" data-action="restore-safety" data-id="' + esc(c.id) + '">Restore</button></div>'; }).join('') : '<p class="progress-note">No safety copy yet. Tap “Save safety copy” before big changes.</p>';
    }, function () { ui.safetyUnavailable = true; });
  }
  function getSafety(id) { return idbDo('readonly', function (st) { return st.get(id); }).then(function (r) { return r && r.owner === ownerTag() ? r : null; }); }
  // Which account's data this browser copy belongs to. Copies of one account are never offered to another.
  function ownerTag() { try { return localStorage.getItem('liftly-owner') || 'guest'; } catch (_) { return 'guest'; } }
  // On load: if there is data and no recent verified copy, take one (at most weekly).
  function autoSafety() {
    if (!hasMeaningfulData()) return;
    listSafety().then(function (list) {
      var recent = list.find(function (c) { return /^automatic/.test(c.reason) && Date.now() - Date.parse(c.at) < 7 * 864e5; });
      if (recent) return;
      var before = dataCounts(app, logger, research);
      return makeSafetyCopy('automatic copy').then(function (c) {
        research.safetyCheck = { at: c.at, ok: JSON.stringify(before) === JSON.stringify(c.counts) }; save();
        if (ui.view === 'progress') renderWhenFree();
      });
    }).catch(function () { ui.safetyUnavailable = true; });
  }
  // Replace the data here with a verified backup object. The caller has already taken a safety copy of what is being replaced.
  function applyBackup(data) {
    var core = Object.assign({}, data.app, { meals: undefined, weights: undefined, activities: undefined, readinessLog: undefined, targetLog: undefined });
    var rs = Object.assign({}, data.research || {}); var rec = rs.recipes || {}, fd = rs.foodDays || {}, prop = rs.proposals || {};
    delete rs.recipes; delete rs.foodDays; delete rs.proposals;
    applyRemote({ core: JSON.stringify(core), logger: JSON.stringify(Object.assign({}, data.logger, { history: undefined })), research: JSON.stringify(rs), recipes: JSON.stringify(rec), fooddays: JSON.stringify(fd), proposals: JSON.stringify(prop),
      'meals-import': JSON.stringify(data.app.meals || []), 'weights-import': JSON.stringify(data.app.weights || []), 'acts-import': JSON.stringify(data.app.activities || []), 'hist-import': JSON.stringify(data.logger.history || []),
      'ready-import': JSON.stringify(data.app.readinessLog || []), 'tlog-import': JSON.stringify(data.app.targetLog || []) });
    migrateAfterLoad();
    sync.allowMassDelete = true;
    save(); if (sync.ready) pushNow(); render();
  }
  function migrateAfterLoad() {
    if (!Array.isArray(app.readinessLog)) app.readinessLog = [];
    if (!Array.isArray(app.targetLog)) app.targetLog = [];
    ['recipes', 'foodDays', 'proposals'].forEach(function (k) { if (!research[k] || typeof research[k] !== 'object') research[k] = {}; });
    Object.keys(research.confirmedFood || {}).forEach(function (d) { var c = research.confirmedFood[d]; if (c && !research.foodDays[d]) research.foodDays[d] = { state: 'complete', kcal: num(c.kcal), count: num(c.count), at: c.confirmedAt || '' }; });
  }
  function exportBackup() {
    var json = backupJson(), name = 'liftly-backup-' + today() + '.json';
    if (!IN_CLAUDE) {
      try { var url = URL.createObjectURL(new Blob([json], { type: 'application/json' })); var a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 2000); toast('Backup downloaded: ' + name); return; } catch (_) {}
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(json).then(function () { toast('Backup copied. Paste it into a text file to keep it.'); }, function () { toast('Could not copy the backup here.'); });
    else toast('Could not export here.');
  }
  // VXS history: adds to what is here, never replaces. Takes a safety copy first; importing twice adds nothing new.
  function importVxs(data) {
    var v = R.validateVxsImport(data); if (!v.ok) { toast(v.error); return; }
    var n = v.counts;
    askConfirm('Add your VXS history?', n.meals + ' food items, ' + n.steps + ' step days and ' + n.sessions + ' workouts (top set per exercise only, as VXS showed them). Nothing already here is changed or removed, and a safety copy is saved first. Imported food days stay Unknown until you mark them.', 'Add VXS history').then(function (ok) {
      if (!ok) return;
      var go = function () {
        var r = R.mergeVxsImport({ meals: app.meals, activities: app.activities, history: logger.history }, data);
        app.meals = r.meals; app.activities = r.activities; logger.history = r.history;
        app.vxsImports = (app.vxsImports || []).concat([{ at: new Date().toISOString(), capturedAt: data.capturedAt, added: r.added, skipped: r.skipped }]).slice(-10);
        save(); render(); if (typeof schedulePush === 'function') schedulePush();
        toast('Added ' + r.added.meals + ' food items, ' + r.added.steps + ' step days and ' + r.added.sessions + ' workouts from VXS' + (r.skipped.meals + r.skipped.steps + r.skipped.sessions ? ' (' + (r.skipped.meals + r.skipped.steps + r.skipped.sessions) + ' already here, skipped)' : '') + '.');
      };
      makeSafetyCopy('before adding VXS history').then(go, function () {
        askConfirm('Add without a safety copy?', 'Liftly could not save one here, so this could not be undone from a safety copy. It is safer to export a backup first and then try again.', 'Add anyway').then(function (y) { if (y) go(); });
      });
    });
  }
  function importBackup(file) {
    var reader = new FileReader();
    reader.onload = function () {
      var data; try { data = JSON.parse(String(reader.result)); } catch (_) { toast('That file is not a Liftly backup.'); return; }
      if (data && data.liftlyVxsImport != null) { importVxs(data); return; }
      var v = validateBackup(data);
      if (!v.ok) { toast(v.error); return; }
      var n = v.counts;
      askConfirm('Replace the data here?', 'This backup is from ' + (fmtDate(R.dateKey(data.exportedAt)) || 'an earlier date') + '. It has ' + n.meals + ' food entries, ' + n.weights + ' weigh-ins and ' + n.workouts + ' finished workouts. A safety copy of what is here now is saved first, so you can undo this' + (sync.ready ? '. The restore applies to every device signed in to this account.' : '.'), 'Replace with backup').then(function (ok) {
        if (!ok) return;
        makeSafetyCopy('before importing a backup').then(function () {
          applyBackup(data); toast('Backup restored. Your previous data is saved as a safety copy.');
        }, function () {
          askConfirm('Import without a safety copy?', 'Liftly could not save a copy of your current data in this browser, so this import could not be undone. It is safer to download a backup first (Export backup) and then try again.', 'Import anyway').then(function (go) { if (go) { applyBackup(data); toast('Backup restored.'); } });
        });
      });
    };
    reader.readAsText(file);
  }
  function restoreSafety(id) {
    getSafety(id).then(function (rec) {
      if (!rec) { toast('That safety copy is gone.'); return; }
      var data = JSON.parse(rec.json), v = validateBackup(data);
      if (!v.ok) { toast(v.error); return; }
      askConfirm('Restore this safety copy?', 'It is from ' + new Date(rec.at).toLocaleString() + ' and has ' + v.counts.meals + ' food entries and ' + v.counts.workouts + ' workouts. What is here now is saved as a new safety copy first.', 'Restore').then(function (ok) {
        if (!ok) return;
        makeSafetyCopy('before restoring a safety copy').then(function () { applyBackup(data); toast('Safety copy restored.'); render(); }, function () { toast('Could not save a copy of the current data, so nothing was restored.'); });
      });
    });
  }

  /* ---------- Coach ---------- */
  var coach = { sample: null, checked: false, busy: false, abort: null, streaming: '' };
  function coachAvailable() {
    if (!HOSTED) return Promise.resolve(null);
    if (coach.checked) return Promise.resolve(coach.sample);
    return window.claude.use('sample').then(function (s) { coach.sample = s || null; coach.checked = true; return coach.sample; }, function () { coach.checked = true; return null; });
  }
  function insights() { // text: the whole check, also sent to the coach. n and s: the same check as a number and a few words
    var out = [], t = targets(), dk = averageDays(daysAgoKey(14), daysAgoKey(1)), add = function (level, n, s, text) { out.push({ level: level, n: n, s: s, text: text }); };
    if (!app.build) add('todo', 'No plan', 'Save a Build setup so targets and the split are personal.', 'Save a Build setup so targets and the split are personal.');
    if (dk.length < 7) add('todo', dk.length + ' of 14', 'days with food logged. Full days make every estimate better.', 'Food is logged on ' + dk.length + ' of the last 14 days. Full days make every estimate better.');
    else {
      var pAvg = mean(dk, 'p');
      var hit = dk.filter(function (d) { return d.p >= t.protein * 0.9; }).length;
      add(pAvg < t.protein * 0.85 ? 'warn' : 'good', Math.round(pAvg) + ' g', 'protein a day, target ' + t.protein + ' g. Within 10% on ' + hit + ' of ' + dk.length + ' logged days.', 'Protein averages ' + Math.round(pAvg) + ' g against a ' + t.protein + ' g target (within 10% on ' + hit + ' of ' + dk.length + ' logged days).');
    }
    var trend = weightTrend28(), lw = latestWeight();
    if (trend != null && lw) {
      var pct = trend / num(lw.kg) * 100, goal = app.build && app.build.goal;
      var msg = 'Weight trend over 4 weeks: ' + signed(trend, 2) + ' kg/week (' + signed(pct, 2) + '% of bodyweight).', but = '';
      var lvl = 'good';
      if (goal === 'lose' && pct > -0.1) { lvl = 'warn'; but += ' That is flat for a fat-loss goal.'; }
      if (goal === 'lose' && pct < -1) { lvl = 'warn'; but += ' That is faster than about 1%/week.'; }
      if (goal === 'gain' && pct < 0.05) { lvl = 'warn'; but += ' That is flat for a muscle-gain goal.'; }
      add(lvl, signed(trend, 2) + ' kg', 'a week over 4 weeks, ' + signed(pct, 2) + '% of bodyweight.' + but, msg + but);
    } else add('todo', 'No trend', 'Weigh in on several different days to see a reliable one.', 'Weigh in on several different days to see a reliable trend.');
    var sets = weeklyMuscleSets(), trained = Object.keys(sets).length;
    if (trained) {
      var low = MAJOR_MUSCLES.filter(function (g) { return (sets[g] || 0) < 6; }), one = low.length === 1 ? sets[low[0]] || 0 : 0;
      add(low.length > 3 ? 'warn' : low.length ? 'todo' : 'good', low.length === 1 ? one + (one === 1 ? ' set' : ' sets') : low.length ? low.length + ' low' : 'All ' + MAJOR_MUSCLES.length, low.length === 1 ? 'for ' + low[0].toLowerCase() + ' in 7 days, under 6.' : low.length ? 'Under 6 sets in 7 days: ' + low.join(', ') + '.' : 'major muscle groups got 6 or more sets in 7 days.', low.length ? 'Under 6 working sets this week: ' + low.join(', ') + '.' : 'Every major muscle group got 6+ working sets this week.');
    }
    var lifts = topSetTrends().filter(function (x) { return x.count >= 3; });
    var down = lifts.filter(function (x) { return x.pct < 0; }), names = down.map(function (x) { return x.name + ' ' + x.pct + '%'; }).join(', ');
    if (lifts.length) add(down.length >= Math.ceil(lifts.length / 2) ? 'warn' : 'good', (lifts.length - down.length) + ' of ' + lifts.length, 'tracked lifts are level or up over 12 weeks.' + (down.length ? ' Down: ' + names.replace(/ -/g, ' −') + '.' : ''), lifts.length - down.length + ' of ' + lifts.length + ' tracked lifts are level or up over 12 weeks' + (down.length ? '. Down: ' + names : '') + '.');
    var block = R.blockInfo(app.goal, research.blockStart);
    if (block.deload) add('todo', 'Deload', 'week: lighter loads and fewer sets, by design.', 'This is a deload week: lighter loads and fewer sets, by design.');
    var ws = weekStatus();
    if (ws.planned) add(ws.done >= ws.planned ? 'good' : 'todo', ws.done + ' of ' + ws.planned, 'planned workouts done this week.' + (ws.next ? ' Next: ' + ws.next.name + (ws.next.day ? ', ' + ws.next.day : '') + '.' : ''), ws.done + ' of ' + ws.planned + ' planned workouts done this week' + (ws.next ? '. Next up: ' + ws.next.name + (ws.next.day ? ' (' + ws.next.day + ')' : '') + '.' : '.'));
    return out;
  }
  function coachContext() {
    var t = targets(), b = app.build || {}, eb = energyBalance(), lw = latestWeight();
    var w28 = R.datedWeights(app.weights).filter(function (w) { return w.date >= daysAgoKey(28); }).map(function (w) { return w.date + ' ' + w.kg; });
    var intake = {}; app.meals.filter(function (m) { return m.date >= daysAgoKey(14); }).forEach(function (m) { intake[m.date] = intake[m.date] || { kcal: 0, p: 0 }; intake[m.date].kcal += num(m.kcal); intake[m.date].p += num(m.p); });
    var sessions = logger.history.slice(0, 10).map(function (h) { return R.dateKey(h.date) + ' ' + h.name + ': ' + (h.exercises || []).map(function (e) { var ws = workingSets(e); return e.name + ' ' + ws.map(function (s) { return num(s.weight) + 'x' + num(s.reps) + (s.rpe ? '@' + s.rpe : ''); }).join(','); }).filter(function (x) { return !/ $/.test(x); }).join('; '); });
    var lines = [
      'Date: ' + today() + ' (' + weekdayName() + ')',
      'Profile: ' + (R.buildValid(b) ? b.sex + ', ' + b.age + ' y, ' + b.height + ' cm, goal ' + b.goal + ' (' + (b.pace || 'balanced') + '), target weight ' + (b.targetWeight || 'none') + (b.eventEnabled && b.eventDate ? ' by ' + b.eventDate : '') + ', ' + b.days + ' days x ' + b.sessionLength + ' min, ' + b.equipment + ', experience ' + (b.experience || 'unknown') + ', protein preference ' + (b.protein || 'moderate') : 'no Build setup saved'),
      'Targets (' + t.source + '): ' + t.calories + ' kcal, protein ' + t.protein + ' g, carbs ' + t.carbs + ' g, fat ' + t.fat + ' g. Calorie floor in app: ' + (b.sex === 'female' ? 1200 : 1500) + ' kcal.',
      'Maintenance: formula ' + (eb.formula || 'n/a') + ' kcal; measured from log ' + (eb.measured || 'not yet (' + eb.learning.confirmedCount + '/14 Complete food days, ' + eb.learning.weighIns + '/14 weigh-in days)'),
      'Latest weight: ' + (lw ? num(lw.kg).toFixed(1) + ' kg' : 'none') + '. Weigh-ins last 28 days: ' + (w28.join(', ') || 'none'),
      'Food last 14 days (kcal/protein g; state = what the person confirmed, Unknown means not confirmed so do not assume it is complete): ' + (Object.keys(intake).sort().map(function (k) { return k + ' ' + Math.round(intake[k].kcal) + '/' + Math.round(intake[k].p) + ' ' + dayState(k).state; }).join(', ') || 'none logged'),
      'Training block: ' + R.blockInfo(app.goal, research.blockStart).type + ' week ' + R.blockInfo(app.goal, research.blockStart).week + ' of 4. Readiness: ' + app.readiness + (readinessDay() && readinessDay() !== today() ? ' (last set ' + readinessDay() + ', not updated today)' : '') + '.',
      'Split: ' + (logger.workouts.map(function (w) { return (w.day || 'any day') + ' ' + w.name + ' [' + w.exercises.map(function (e) { return e.name + ' ' + e.sets + 'x' + e.reps; }).join(', ') + ']'; }).join(' | ') || 'none'),
      'Working sets per muscle, last 7 days: ' + (JSON.stringify(weeklyMuscleSets()) || '{}'),
      'Top-set trends 12 weeks: ' + (topSetTrends().map(function (x) { return x.name + ' ' + x.first + '→' + x.last + ' kg (' + x.count + ' sessions)'; }).join('; ') || 'none'),
      'Recent sessions (weight x reps @RPE): ' + (sessions.join(' || ') || 'none'),
      'Steps/cardio last 7 days: ' + (app.activities.filter(function (a) { return a.date >= daysAgoKey(6); }).map(function (a) { return a.date + ' ' + a.kind + ' ' + a.value; }).join(', ') || 'none'),
      'Sodium/potassium today (estimates, mg): ' + (function () { var m = microTotals(todayMeals()); return Math.round(m.na) + ' / ' + Math.round(m.k); })() + '. Vacation mode: ' + (vacationState().active ? 'ON until ' + (vacationState().until || 'further notice') : 'off') + '.',
      'App checks: ' + insights().map(function (i) { return i.text; }).join(' ')
    ];
    return lines.join('\n');
  }
  var COACH_RULES = 'You are Liftly Coach, a strength-training and nutrition coach inside the Liftly app. Answer using ONLY the user data below; quote their real numbers. If the data is too thin to answer, say exactly what to log. Calorie and maintenance figures are estimates, so say so when it matters. Never suggest eating below the app calorie floor or losing more than about 1% of bodyweight per week. Do not diagnose; for pain, injury, illness, disordered eating or medication questions, suggest a qualified professional. Be direct and warm. Keep answers under 170 words unless asked for more. Plain text: short paragraphs, "- " bullets, **bold** sparingly, no headings or tables. When useful, end with up to 3 concrete actions for this week.';
  function coachHtml(text) {
    var lines = esc(text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').split('\n'), out = '', inList = false;
    lines.forEach(function (l) {
      var m = l.match(/^\s*(?:[-•*]|\d+\.)\s+(.*)$/);
      if (m) { if (!inList) { out += '<ul>'; inList = true; } out += '<li>' + m[1] + '</li>'; return; }
      if (inList) { out += '</ul>'; inList = false; }
      if (l.trim()) out += '<p>' + l + '</p>';
    });
    if (inList) out += '</ul>';
    return out;
  }
  /* The headline on Coach. It only ever repeats something Liftly already worked out from your log: "ready" is the same
     add-weight rule Training uses (every working set reached the top of the range, none all-out, no deload week). */
  function liftWeeks(name) { // the heaviest working set in each of the last 12 weeks you trained it
    var from = mondayKey(11), key = R.exerciseKey(name), by = {};
    logger.history.forEach(function (h) {
      var k = R.dateKey(h.date); if (!k || k < from) return;
      (h.exercises || []).forEach(function (e) { if (R.exerciseKey(e.name) !== key) return; var top = Math.max.apply(null, [0].concat(workingSets(e).map(function (s) { return num(s.weight); }))); if (!top) return; var d = new Date(k + 'T12:00:00'); d.setDate(d.getDate() - (d.getDay() + 6) % 7); var m = R.localDay(d); by[m] = Math.max(by[m] || 0, top); });
    });
    return Object.keys(by).sort().map(function (k) { return { week: k, kg: by[k] }; });
  }
  function coachStory() {
    var lifts = topSetTrends(), main = lifts[0] ? lifts[0].name : '', of = function (n) { return lifts.find(function (x) { return x.name === n; }); }, recs = prRecords(), block = R.blockInfo(app.goal, research.blockStart), a = bwAnalysis();
    var up = lifts.filter(function (x) { return x.count >= 3; }), level = up.filter(function (x) { return x.pct >= 0; }).length, facts = [], next = weekStatus().next, planned = todaysWorkout();
    var maxOf = function (n) { var st = recs.exercises[R.exerciseKey(n)]; return st && st.best ? Math.round(st.best.e1rm * 10) / 10 : 0; };
    if (vacationState().active) return { kicker: 'Vacation mode is on', say: 'Enjoy the break', facts: [], lift: main };
    if (block.deload && logger.history.length) return { kicker: 'Week ' + block.week + ' of 4 in your block', say: 'Deload week, go lighter', facts: [], lift: main };
    var order = logger.workouts.slice().sort(function (x, y) { var r = function (w) { return planned && w.id === planned.id ? 0 : next && w.id === next.id ? 1 : 2; }; return r(x) - r(y); }), hit = null;
    order.some(function (w) { return w.exercises.some(function (e) { var p = repPlanFor(e); if (p.addWeight) hit = { e: e, p: p, w: w }; return !!hit; }); });
    if (hit) {
      var t = of(hit.e.name), add = hit.p.addWeight, reps = hit.p.prev.map(function (s) { return s.reps; });
      facts.push([reps.slice(0, 5).join(', '), 'reps at ' + add.from + ' kg last time']);
      if (t && t.count >= 3 && t.pct > 0) facts.push(['+' + t.pct + '%', 'top set in 12 weeks']);
      if (maxOf(hit.e.name)) facts.push([String(maxOf(hit.e.name)), 'kg estimated max']);
      return { kicker: 'From your last session', say: hit.e.name + ' is\u00a0ready for\u00a0' + add.to, facts: facts, lift: hit.e.name, next: add.to, why: 'Every set reached ' + hit.p.range[1] + ' reps, the top of your range. That is Liftly’s rule for adding weight.' };
    }
    var pr = recs.prs.filter(function (p) { return R.dateKey(p.date) >= daysAgoKey(6) && p.types.indexOf('e1rm') >= 0; }).sort(function (x, y) { return y.e1rm - x.e1rm; })[0];
    if (pr) { var ex = recs.exercises[pr.key]; return { kicker: 'In the last 7 days', say: 'New best on ' + ex.name, facts: [[String(Math.round(pr.e1rm * 10) / 10), 'kg estimated max'], [pr.weight + ' × ' + pr.reps, 'on ' + shortDate(pr.date)]].concat(pr.prev && pr.prev.e1rm ? [['+' + (Math.round((pr.e1rm - pr.prev.e1rm.e1rm) * 10) / 10), 'kg on your old best']] : []), lift: ex.name }; }
    if (up.length) {
      var top = up.slice().sort(function (x, y) { return y.pct - x.pct; })[0];
      return { kicker: 'From your last 12 weeks', say: level === up.length ? (up.length === 1 ? up[0].name + ' is holding' : 'All ' + up.length + ' lifts level or up') : level + ' of ' + up.length + ' lifts level or up', facts: (top.pct > 0 ? [['+' + top.pct + '%', top.name + ', your fastest']] : []).concat(a.rate ? [[signed(a.rate.kgWeek, 2), 'kg a week on the scale']] : []), lift: top.name };
    }
    if (logger.history.length) return { kicker: 'So far', say: logger.history.length === 1 ? 'First workout logged' : logger.history.length + ' workouts logged', facts: a.rate ? [[signed(a.rate.kgWeek, 2), 'kg a week on the scale']] : [], lift: main, why: 'Log the same lift 3 times and your trend shows here.' };
    return { kicker: 'Your coach', say: 'Log your first workout', facts: [], lift: '', why: 'Your coach works from your own numbers. Start with one session.', go: app.build ? 'training' : 'build' };
  }
  function sayLines(text) { // short lines for giant type; long words set the size
    var out = [], width = function (s) { return s.split('').reduce(function (k, c) { return k + (/[mw]/i.test(c) ? 0.69 : /[i1.,'’!|: \u00a0-]/i.test(c) ? 0.27 : 0.5); }, 0); };
    var max = Math.max.apply(null, [5].concat(text.split(' ').map(width)));
    text.split(' ').forEach(function (w) { var l = out.length - 1; if (l >= 0 && width(out[l] + ' ' + w) <= max) out[l] += ' ' + w; else out.push(w); });
    return { lines: out, long: Math.max.apply(null, out.map(width)) };
  }
  function weekBars(st) {
    var w = st.lift ? liftWeeks(st.lift).slice(st.next ? -11 : -12) : []; if (!w.length) return '';
    var top = Math.max.apply(null, w.map(function (x) { return x.kg; }).concat(st.next || 0)), bar = function (kg, cls, tip) { return '<span class="' + cls + '" title="' + esc(tip) + '"><i style="height:' + (kg / top * 100).toFixed(1) + '%"></i><b>' + (Math.round(kg * 10) / 10) + '</b></span>'; };
    return '<section class="cs-lift"><h4>' + esc(st.lift) + ', top set each week</h4><div class="cs-bars" role="img" aria-label="' + esc(st.lift + ', heaviest set in kilograms, from ' + w[0].kg + ' to ' + w[w.length - 1].kg + (st.next ? '. Next: ' + st.next : '')) + '" style="--n:' + (w.length + (st.next ? 1 : 0)) + '">' +
      w.map(function (x, i) { return bar(x.kg, i === w.length - 1 ? 'last' : '', 'Week of ' + fmtDate(x.week) + ': ' + x.kg + ' kg'); }).join('') + (st.next ? bar(st.next, 'next', 'Next time: ' + st.next + ' kg') : '') + '</div>' + (st.next ? '<p class="pg-dim">Kilograms. The outlined bar is your next weight.</p>' : '<p class="pg-dim">Kilograms, in the weeks you trained it.</p>') + '</section>';
  }
  function bubbleHtml(m) { return '<div class="cbubble ' + (m.role === 'user' ? 'me' : 'coach') + '">' + (m.role === 'user' ? '<p>' + esc(m.text) + '</p>' : coachHtml(m.text)) + '</div>'; }
  /* The bar for next time, loaded: what you add is red. Barbell lifts from your plan only, and only weights your plates can make. */
  function barData(st) {
    if (vacationState().active || R.blockInfo(app.goal, research.blockStart).deload) return null;
    var planned = todaysWorkout(), seen = {}, list = [], order = logger.workouts.slice().sort(function (x, y) { return (planned && y.id === planned.id ? 1 : 0) - (planned && x.id === planned.id ? 1 : 0); });
    order.forEach(function (w) { w.exercises.forEach(function (e) {
      var k = R.exerciseKey(e.name), L = loadSetting(e), p = repPlanFor(e); if (seen[k] || L.type !== 'barbell' || !(L.bar > 0) || !p.prev.length) return; seen[k] = 1;
      var last = num(p.prev[0].weight), same = p.prev.every(function (s) { return Math.abs(num(s.weight) - last) < 0.25; }), next = p.addWeight ? p.addWeight.to : last, a = R.platesPerSide(last, L.bar), b = R.platesPerSide(next, L.bar), fine = function (x) { return x && (x.kind === 'plates' || x.kind === 'empty'); };
      if (!same || !fine(a) || !fine(b)) return; var left = (a.plates || []).slice(), load = (b.plates || []).map(function (kg) { var i = left.indexOf(kg); if (i >= 0) left.splice(i, 1); return { kg: kg, fresh: i < 0 }; });
      list.push({ key: k, name: e.name, last: last, next: next, up: next > last, reps: p.prev.map(function (s) { return num(s.reps); }), top: p.range[1], bar: L.bar, was: (a.plates || []).map(function (kg) { return { kg: kg, fresh: false }; }), load: load });
    }); });
    if (!list.length) return null;
    var main = list.find(function (x) { return x.key === ui.bar; }) || list.find(function (x) { return st.lift && x.key === R.exerciseKey(st.lift); }) || list.find(function (x) { return x.up; }) || list[0], at = list.indexOf(main);
    return { list: at > 5 ? list.slice(0, 5).concat(main) : list.slice(0, 6), lift: main, old: !!ui.barOld && main.up };
  }
  function barSay(d) {
    var l = d.lift, r = l.reps.slice(0, 5).join(', ');
    if (!l.up) return '<b>' + l.next + '</b><span>kg again, ' + esc(l.name) + '<small>' + r + ' reps last time. All sets at ' + l.top + ' and it goes up</small></span>';
    return '<b>' + (d.old ? l.last : l.next) + '</b><span>kg ' + (d.old ? 'last' : 'next') + ' time, ' + esc(l.name) + '<small>' + r + ' reps' + (d.old ? '' : ' at ' + l.last + ' kg last time') + '</small></span>';
  }
  function barChoice(d) { return !d.lift.up ? '' : [['Last time, ' + d.lift.last, d.old, 1], ['Next time, ' + d.lift.next, !d.old, 0]].map(function (x) { return '<button type="button" data-action="bar-time" data-old="' + x[2] + '" class="' + (x[1] ? 'selected' : '') + '" aria-pressed="' + x[1] + '">' + x[0] + '</button>'; }).join(''); }
  function barBand(st) {
    var d = barData(st); if (!d) return '';
    return '<section class="dt-band cs-bar">' + dotPane('bar', '<div class="dt-top"><h4>The bar, loaded</h4></div>', barSay(d), 'Turn the bar', '<div class="range-chips cs-times" role="group" aria-label="Which session">' + barChoice(d) + '</div>') + '<div class="dt-list"><h4>Next time</h4><ul class="dt-rows">' + d.list.map(function (l) {
      var part = Math.min(1, Math.min.apply(null, l.reps) / l.top); return '<li><button type="button" class="muscle-row' + (l.up ? '' : ' white') + '" data-action="bar" data-bar="' + esc(l.key) + '" aria-pressed="' + (l === d.lift) + '" aria-label="' + esc(l.name + ', ' + l.next + ' kg' + (l.up ? ', up from ' + l.last : ' again') + '. ' + l.reps.join(', ') + ' reps last time') + '"><span>' + esc(l.name) + '</span><div><i style="transform:scaleX(' + part.toFixed(3) + ')"></i></div><b>' + l.next + '</b></button></li>'; }).join('') +
      '</ul><p class="fh-dim">The line is your lowest set last time. When every set is full, the weight goes up and the line turns red.</p></div></section>';
  }
  function pickBar(key, old) {
    var band = $('#view-coach .cs-bar'), d; ui.bar = key || ui.bar; ui.barOld = old; if (!band || !(d = barData(coachStory()))) return;
    $$('[data-bar]', band).forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.bar === d.lift.key); });
    var c = $('.cs-times', band), had = c.contains(document.activeElement); c.innerHTML = barChoice(d); if (had) { var on = $('.selected', c); if (on) on.focus({ preventScroll: true }); }
    tell($('.dt-say', band), barSay(d)); drawAgain('bar');
  }
  function barScene() {
    var d = barData(coachStory()), l = d.lift, p = d.old ? l.was : l.load; return { kind: 'bar', plates: p, label: p.length ? [p.map(function (x) { return x.kg; }).join(' + '), 'a side'] : [String(l.bar), 'kg, the empty bar'], slide: barShown !== l.key + d.old && !!(barShown = l.key + d.old) };
  }
  var barShown = '';
  function renderCoach() {
    var host = $('#view-coach'); if (!host) return;
    var chat = Array.isArray(app.coachChat) ? app.coachChat : [], st = coachStory(), say = sayLines(st.say), list = insights();
    var old = $('.coach-form textarea', host), draft = old ? old.value : '', typing = old && document.activeElement === old; // a question you are typing survives a redraw
    host.innerHTML = '<div class="cs"><section class="cs-say"><p class="cs-kicker">' + esc(st.kicker) + '</p><h3 class="cs-name" style="--long:' + say.long.toFixed(2) + ';--lines:' + say.lines.length + '">' + say.lines.map(function (l) { return '<span>' + esc(l) + ' </span>'; }).join('') + '</h3>' +
      (st.facts.length ? '<ul class="cs-facts">' + st.facts.map(function (f) { return '<li><strong>' + esc(f[0]) + '</strong><small>' + esc(f[1]) + '</small></li>'; }).join('') + '</ul>' : '') + (st.why ? '<p class="cs-why">' + esc(st.why) + '</p>' : '') + (st.go ? '<button class="button cs-go" type="button" data-go="' + st.go + '">' + (st.go === 'build' ? 'Set up Build' : 'Open Training') + '</button>' : '') + '</section>' +
      '<div class="cs-side">' + weekBars(st) + '<section class="coach-panel"><div class="pg-head"><h4>Ask your coach</h4>' + (chat.length ? '<button type="button" class="text-link" data-action="coach-clear">Clear chat</button>' : '') + '</div>' +
      '<div class="coach-log" id="coach-log" aria-live="polite">' + (chat.length ? chat.map(bubbleHtml).join('') : '<p class="coach-empty">Ask about your training, food or progress. The answer uses your own numbers.</p>') + '</div>' +
      '<div class="coach-chips">' + ['Brief me on today', 'Why am I plateauing?', 'Should I deload?', 'Should I adjust my calories?', 'Am I eating enough protein?', 'What should I change in my split?'].map(function (q) { return '<button type="button" data-action="coach-ask" data-q="' + esc(q) + '">' + esc(q) + '</button>'; }).join('') + '</div>' +
      '<form class="coach-form" data-form="coach"><textarea name="q" rows="1" maxlength="600" placeholder="Ask your coach" aria-label="Message your coach"></textarea><button class="button lime" type="submit">Send</button></form>' +
      '<p class="coach-status" id="coach-status">' + (HOSTED ? (CLOUD ? 'Uses Claude AI. A summary of your logs is sent with each question' + (window.LIFTLY_CLOUD_CONFIG && window.LIFTLY_CLOUD_CONFIG.aiDailyLimit ? ' (up to ' + window.LIFTLY_CLOUD_CONFIG.aiDailyLimit + ' AI requests a day)' : '') + '. Advice, not medical care.' : 'Uses Claude through your claude.ai account. Your data summary is sent with each question. Advice, not medical care.') : 'The written coach works in the online version of Liftly. The checks below work here.') + '</p></section></div></div>' + barBand(st) +
      '<section class="cs-checks" aria-label="Today’s checks"><ul class="insight-list" style="--n:' + list.length + '">' + list.map(function (i) { return '<li class="insight ' + i.level + '"><strong>' + esc(i.n) + '</strong><small>' + esc(i.s) + '</small></li>'; }).join('') + '</ul><p class="pg-dim">Rule-based checks from your logs, the same numbers the coach sees. They work offline.</p></section>';
    var log = $('#coach-log'), box = $('.coach-form textarea', host); if (log) log.scrollTop = log.scrollHeight;
    showDots(host);
    if (box && draft) box.value = draft; if (box && typing) box.focus({ preventScroll: true });
    var had = shown.chat; shown.chat = chat.length; if (had != null && chat.length > had && !arriving && log) come(log.lastElementChild);
    coachAvailable().then(function (s) {
      var form = $('#view-coach .coach-form'), st = $('#coach-status');
      if (!s) { if (form) $$('textarea, button', form).forEach(function (x) { x.disabled = true; }); $$('#view-coach [data-action="coach-ask"]').forEach(function (b) { b.disabled = true; }); if (HOSTED && st) st.textContent = CLOUD ? ((window.LiftlyCloud && window.LiftlyCloud.signedIn()) ? 'The coach isn’t switched on for this site yet. The checks below still work.' : 'Sign in to use the coach. The checks below still work.') : 'Asking Claude isn’t available in this view. The checks below still work.'; }
    });
  }
  function askCoach(question) {
    question = String(question || '').trim();
    if (!question || coach.busy) return;
    coachAvailable().then(function (s) {
      if (!s) { toast('The coach needs the online version of Liftly.'); return; }
      if (!Array.isArray(app.coachChat)) app.coachChat = [];
      app.coachChat.push({ role: 'user', text: question, at: Date.now() });
      app.coachChat = app.coachChat.slice(-40);
      var sent = $('.coach-form textarea'); if (sent && sent.value.trim() === question) sent.value = ''; // sent, so not a draft any more
      save(); renderCoach();
      coach.busy = true;
      var log = $('#coach-log'), bubble = document.createElement('div');
      bubble.className = 'cbubble coach pending'; bubble.innerHTML = '<p>Reading your logs…</p><i aria-hidden="true"></i>';
      if (log) { var empty = $('.coach-empty', log); if (empty) empty.remove(); log.appendChild(bubble); come(bubble, 90); log.scrollTop = log.scrollHeight; }
      var recent = app.coachChat.slice(-9, -1).map(function (m) { return (m.role === 'user' ? 'User: ' : 'Coach: ') + m.text; }).join('\n');
      var input = COACH_RULES + '\n\n<user_data>\n' + coachContext() + '\n</user_data>\n' + (recent ? '\n<conversation_so_far>\n' + recent + '\n</conversation_so_far>\n' : '') + '\nUser question: ' + question;
      coach.abort = new AbortController();
      s(input, { modelTier: 'default', cache: false, signal: coach.abort.signal, onText: function (p) { if (p && p.text && p.text !== 'Thinking...') { bubble.classList.remove('pending'); bubble.innerHTML = coachHtml(p.text); if (log) log.scrollTop = log.scrollHeight; } } })
        .then(function (res) {
          var text = String(res && res.text || '').trim() || 'I could not produce an answer. Try asking again.';
          app.coachChat.push({ role: 'coach', text: text, at: Date.now() });
          app.coachChat = app.coachChat.slice(-40); shown.chat = app.coachChat.length; // it is already on screen
          save(); return true;
        }, function (err) {
          var code = err && err.code;
          bubble.classList.remove('pending');
          bubble.innerHTML = '<p>' + esc(code === 'rate_limited' ? 'The coach is busy right now. Try again in a minute.' : code === 'not_granted' ? 'Asking Claude was not allowed in this view.' : 'The coach could not answer: ' + (err && err.message || 'unknown error') + '.') + '</p>';
        }).then(function (ok) { coach.busy = false; if (ok && ui.view === 'coach') renderCoach(); });
    });
  }

  /* ---------- Claude food estimate: by name, or from a photo (hosted only) ---------- */
  var FOOD_JSON = 'Return ONLY a JSON object with keys: name (short food name), amount (number), unit (one of g, ml, piece, cup, tbsp, tsp, serving), kcal, p, c, f (totals for that exact portion, numbers), confidence ("low"|"medium"|"high"), note (one short sentence on assumptions). Use typical values for a common preparation; Indian dishes are common for this user.';
  function parseFoodJson(v) {
    if (typeof v === 'string') { var m = v.match(/\{[\s\S]*\}/); v = m ? JSON.parse(m[0]) : null; }
    if (!v || typeof v !== 'object') throw new Error('No estimate returned.');
    var r = { name: String(v.name || '').slice(0, 60), amount: num(v.amount) || 1, unit: ['g', 'ml', 'piece', 'cup', 'tbsp', 'tsp', 'serving'].indexOf(v.unit) >= 0 ? v.unit : 'serving', kcal: Math.round(num(v.kcal)), p: round1(num(v.p)), c: round1(num(v.c)), f: round1(num(v.f)), confidence: String(v.confidence || ''), note: String(v.note || '').slice(0, 200) };
    if (r.kcal < 0 || r.kcal > 5000 || r.p > 300 || r.c > 600 || r.f > 300 || r.kcal + r.p + r.c + r.f === 0) throw new Error('The estimate looked wrong. Try again or enter values from the label.');
    return r;
  }
  function applyFoodEstimate(form, r, fromPhoto) {
    if (r.name && (fromPhoto || !String(form.elements.name.value).trim())) form.elements.name.value = r.name;
    if (fromPhoto) { form.elements.amount.value = r.amount; form.elements.unit.value = r.unit; }
    form.dataset.aiEstimate = 'true';
    setMacroFields(form, r);
    form.elements.kcal.dispatchEvent(new Event('input', { bubbles: true }));
    var st = $('#claude-food-status', form);
    if (st) st.textContent = 'Claude estimate' + (r.confidence ? ' · ' + r.confidence + ' confidence' : '') + (r.note ? ' · ' + r.note : '') + ' Check the values, then add.';
  }
  function claudeFoodEstimate(form, file) {
    var st = $('#claude-food-status', form), btns = $$('[data-action="claude-food"], .photo-label', form);
    coachAvailable().then(function (s) {
      if (!s) { if (st) st.textContent = 'Claude isn’t available in this view.'; return; }
      var name = String(form.elements.name.value || '').trim(), amount = num(form.elements.amount.value), unit = form.elements.unit.value;
      if (!file && (!name || !(amount > 0))) { if (st) st.textContent = 'Enter a food name and portion first, or use a photo.'; return; }
      btns.forEach(function (b) { b.classList.add('busy'); });
      if (st) st.textContent = file ? 'Looking at your photo…' : 'Estimating ' + name + '…';
      var prep = file ? shrinkImage(file) : Promise.resolve(null);
      prep.then(function (img) {
        var prompt = file ? 'Estimate the nutrition of the food in this photo. Judge the portion from the plate, utensils and packaging; if several items, total them and name the meal. ' + (name ? 'The user says it is: ' + name + '. ' : '') + FOOD_JSON
          : 'Estimate the nutrition of this food portion: "' + name + '", ' + amount + ' ' + unit + '. Keep amount and unit exactly as given. ' + FOOD_JSON;
        var call = typeof s.json === 'function' ? s.json(prompt, img ? { images: [img], modelTier: 'default' } : { modelTier: 'quick' }) : s(prompt, img ? { images: [img] } : {}).then(function (r) { return r.text; });
        return call;
      }).then(function (v) {
        var r = parseFoodJson(v);
        if (!file) { r.amount = amount; r.unit = unit; }
        applyFoodEstimate(form, r, !!file);
      }).catch(function (err) {
        if (st) st.textContent = (err && err.code === 'rate_limited') ? 'Claude is busy. Try again in a minute.' : (err && err.code === 'not_granted') ? 'Asking Claude was not allowed.' : (err && err.message) || 'Could not estimate this food.';
      }).then(function () { btns.forEach(function (b) { b.classList.remove('busy'); }); });
    });
  }
  function shrinkImage(file) {
    return new Promise(function (resolve) {
      if (!/^image\//.test(file.type)) return resolve(file);
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var max = 1024, k = Math.min(1, max / Math.max(img.width, img.height));
        if (k >= 1 && file.size < 1500000) { URL.revokeObjectURL(url); return resolve(file); }
        var c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        c.toBlob(function (b) { resolve(b || file); }, 'image/jpeg', 0.85);
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve(file); };
      img.src = url;
    });
  }

  /* ================= Toast ================= */
  var toastTimer = 0;
  function toast(msg, ms) {
    var el = $('#liftly-toast');
    if (!el) { el = document.createElement('div'); el.id = 'liftly-toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = msg; el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.classList.remove('show'); }, ms || 2600);
  }
  function scrollToApp() { if (ui.inApp) return; var t = $('#trainer'); if (t && t.getBoundingClientRect().top < 0) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }

  /* ================= Events: one delegated listener per event type ================= */
  document.addEventListener('click', function (e) {
    var sum = e.target.closest('summary'); if (sum && !sum.parentElement.open) once(sum.parentElement, 'opening', 220);
    var tab = e.target.closest('.tab[data-view]');
    if (tab) { setView(tab.dataset.view); return; }
    var go = e.target.closest('[data-go]');
    if (go) { e.preventDefault(); setView(go.dataset.go); scrollToApp(); return; }
    if (e.target.id === 'workout-modal' || e.target.closest('[data-close-workout]')) { closeWorkoutModal(); return; }
    if (e.target.id === 'exercise-picker') { closePicker(); return; }
    if (e.target.id === 'past-foods') { closePast(); return; }
    if (e.target.id === 'liftly-exercise-demo' || e.target.closest('.led-close')) { closeCue(); return; }
    var el = e.target.closest('[data-action]');
    if (!el || el.disabled) return;
    var act = el.dataset.action, w = activeWorkout(), s = w ? session(w) : null, eid = el.dataset.eid;
    var exIdx = w && eid ? w.exercises.findIndex(function (x) { return x.id === eid; }) : -1;
    if (!aimSet(el)) return;
    if (el.dataset.fx) ui.focusFx = act;   // Focus: move keyboard focus / announce after the shared action re-renders
    if (el.dataset.fx && w && exIdx >= 0 && el.dataset.si != null) { var fp = viewPrefs(); fp.ptr = fp.ptr || {}; fp.ptr[w.id] = { eid: w.exercises[exIdx].id, si: Number(el.dataset.si), sid: el.dataset.sid }; saveViewPrefs(fp); }   // Focus stays on the set it acted on (device-local pointer only; set records untouched)
    if (act === 'toggle-set' || act === 'set-rir' || act === 'skip-rir') { ui.focusStarted = null; ui.focusPick = null; ui.focusMore = false; }
    switch (act) {
      case 'view-mode': { var vp = viewPrefs(); vp.pick = el.dataset.mode; delete vp.mode; saveViewPrefs(vp); liveShut(); ui.focusStarted = null; ui.focusPick = null; ui.focusMore = false; renderTraining(); var vt = $('#view-training'); if (vt && vt.scrollIntoView) try { vt.scrollIntoView({ block: 'start' }); } catch (_) {} break; }
      case 'focus-go': if (w && exIdx >= 0) { setFocus(w, { e: w.exercises[exIdx], si: Number(el.dataset.si), x: s.sets[eid][Number(el.dataset.si)] }); renderTraining(); } break;
      case 'focus-prev': case 'focus-next': if (w) { var fa = focusAt(w, s); if (fa) { var nk = fa.k + (act === 'focus-next' ? 1 : -1); if (fa.list[nk]) setFocus(w, fa.list[nk]); } renderTraining(); } break;
      case 'focus-next-ex': if (w) { var fb = focusAt(w, s), ne = fb && w.exercises[fb.cur.ei + 1]; if (ne) { var nr = s.sets[ne.id] || [], ni = Math.max(0, nr.findIndex(function (y) { return !y.done; })); setFocus(w, { e: ne, si: ni, x: nr[ni] }); } renderTraining(); } break;
      case 'focus-start': if (w && exIdx >= 0) { ui.focusStarted = eid + '|' + el.dataset.sid; ui.focusStartAt = Date.now(); if (!s.startedAt) { s.startedAt = Date.now(); save(); } ui.focusFx = 'start'; renderTraining(); } break;
      case 'focus-pick': {
        ui.focusPick = { key: eid + '|' + el.dataset.sid, v: Number(el.dataset.rir) };
        $$('[data-action="focus-pick"]').forEach(function (b) { b.setAttribute('aria-checked', String(b === el)); });
        var sb = $('.fx-bar [data-action="set-rir"]'); if (sb) { sb.dataset.rir = el.dataset.rir; sb.disabled = false; sb.textContent = 'Save set'; }
        break;
      }
      case 'focus-step': stepSet(el); break;
      case 'live-open': liveShow(eid); break;
      case 'live-whole': liveShow('', 'all'); break;
      case 'live-part': liveShow('', el.dataset.part); break;
      case 'live-close': liveShut(true); break;
      case 'live-go': if (w) { liveGo(w, s, eid); renderTraining(); } break;
      case 'live-next': if (w) { var ln = focusAt(w, s), lo = function (o) { return !o.x.done; }, lt = ln && (ln.list.slice(ln.k + 1).find(lo) || ln.list.find(lo)); if (lt) { setFocus(w, lt); ui.focusFx = null; live.look = false; live.touch = true; } renderTraining(); } break;
      case 'focus-guide': ui.focusGuide = !ui.focusGuide; renderTraining(); break;
      case 'focus-more': ui.focusMore = !ui.focusMore; renderTraining(); break;
      case 'readiness': setReadiness(el.dataset.value); break;
      case 'open-workout': liveShut(); live.look = false; logger.activeId = el.dataset.id; save(); setView('training'); scrollToApp(); break;
      case 'new-workout': openWorkoutModal(); break;
      case 'vac-day': setVacDay(el.dataset.day); break;
      case 'vac-later': { ui.vacLater = true; el.hidden = true; var ad = $('.aw-date'); if (ad) { ad.hidden = false; $('input', ad).focus(); } break; }
      case 'vac-plan': { setView('build'); var aw = $('.bd-away'); if (aw) { aw.scrollIntoView({ block: 'start' }); var ap = $('[data-action="vac-day"][aria-pressed="true"]', aw); if (ap) ap.focus({ preventScroll: true }); } break; }
      case 'look': {
        var look = LOOKS.find(function (l) { return l.id === el.dataset.look; }), form = $('#build-form');
        if (!look || !form) break;
        Object.keys(look.set).forEach(function (k) { var f = form.elements[k]; if (!f) return; if (f.type === 'checkbox') f.checked = look.set[k]; else f.value = look.set[k]; });
        form.elements.look.value = look.id;
        $$('.build-look', form).forEach(function (b) { var on = b.dataset.look === look.id; b.classList.toggle('selected', on); b.setAttribute('aria-pressed', on); });
        form.dataset.dirty = '1'; refreshBuild(); break;
      }
      case 'build-pick': {
        var bf = $('#build-form'); if (!bf || !bf.elements[el.dataset.field]) break;
        bf.elements[el.dataset.field].value = el.dataset.value; bf.dataset.dirty = '1'; refreshBuild(); break;
      }
      case 'toggle-set': {
        var x = s && s.sets[eid] && s.sets[eid][Number(el.dataset.si)]; if (!x) break;
        x.done = !x.done; touchSet(x);
        var tex = w.exercises[exIdx], si = Number(el.dataset.si), rowsT = s.sets[eid];
        if (x.done) {
          if (!s.startedAt) s.startedAt = Date.now();
          if (x.type !== 'Warm-up') { logger.restSeconds = restFor(tex ? tex.name : ''); s.restUntil = Date.now() + logger.restSeconds * 1000; s.pausedRest = 0; }
          if (tex && workingForNext(x)) {
            // what this set was meant to be, kept apart from what you did
            var tgt = acceptedHere(x) ? x.suggestion.reps : (setTarget(tex, si, x.weight, x.type) || {}).reps;
            x.target = { reps: tgt != null ? tgt : num(x.reps), rir: repPlanFor(tex).rir };
            x.doneAt = new Date().toISOString();
            if (x.suggestion && x.suggestion.status === 'pending') x.suggestion.status = Math.abs(num(x.weight) - num(x.suggestion.weight)) < 0.01 && num(x.reps) === num(x.suggestion.reps) ? 'matched' : 'overridden';
            suggestNext(tex, rowsT, si);
          }
        } else if (rowsT) clearSuggestionFrom(rowsT, si);
        if (trainMode() === 'live') liveDid(w, s, eid, el.dataset.sid || x.id, x.done, el.dataset.live);
        save(); renderTraining(); if (x.done) landed(el.dataset.sid); break;
      }
      case 'set-rir': {
        var xr = s && s.sets[eid] && s.sets[eid][Number(el.dataset.si)]; if (!xr || exIdx < 0) break;
        var rv = Math.max(0, Math.min(5, Number(el.dataset.rir)));
        xr.rir = rv; delete xr.rirSkipped; touchSet(xr);
        if (xr.rpe === '' || xr.rpe == null) { xr.rpe = String(10 - rv); xr.rpeFromRir = true; }
        suggestNext(w.exercises[exIdx], s.sets[eid], Number(el.dataset.si));
        save(); renderTraining(); break;
      }
      case 'skip-rir': { var xk = s && s.sets[eid] && s.sets[eid][Number(el.dataset.si)]; if (xk) { xk.rirSkipped = true; touchSet(xk); save(); renderTraining(); } break; }
      case 'sug-accept': {
        var ya = s && s.sets[eid] && s.sets[eid][Number(el.dataset.si)]; if (!ya || !ya.suggestion) break;
        if (num(ya.suggestion.weight) > 0) ya.weight = String(ya.suggestion.weight);
        ya.reps = String(ya.suggestion.reps); ya.suggestion.status = 'accepted'; ya.suggestion.decidedAt = new Date().toISOString(); touchSet(ya);
        save(); renderTraining(); break;
      }
      case 'sug-dismiss': {
        var yd = s && s.sets[eid] && s.sets[eid][Number(el.dataset.si)]; if (!yd || !yd.suggestion) break;
        yd.suggestion.status = 'dismissed'; yd.suggestion.decidedAt = new Date().toISOString(); touchSet(yd);
        save(); renderTraining(); break;
      }
      case 'add-set': if (exIdx >= 0) { var rows = s.sets[eid], last = rows[rows.length - 1]; var nw = last ? last.weight : '', nt = setTarget(w.exercises[exIdx], rows.length, nw, 'Normal'); rows.push({ weight: nw, reps: nt ? String(nt.reps) : (last ? last.reps : String(R.repRange(w.exercises[exIdx].reps)[1])), rpe: '', type: 'Normal', done: false, id: uid('s') }); w.exercises[exIdx].sets = rows.length; save(); renderTraining(); } break;
      case 'remove-set': if (exIdx >= 0) { var rs = s.sets[eid]; if (rs.length <= 1) { toast('An exercise needs at least one set. Remove the exercise instead.'); break; } rs.splice(Number(el.dataset.si), 1); w.exercises[exIdx].sets = rs.length; save(); renderTraining(); } break;
      case 'remove-ex': if (exIdx >= 0) { var ex = w.exercises[exIdx], logged = (s.sets[eid] || []).some(function (r) { return r.done; }); var doRemove = function () { var f = dropExercise(w, eid); save(); renderTraining(); if (f) toast(f.name + ' is back.'); }; if (logged) askConfirm('Remove ' + ex.name + '?', 'Its logged sets in this session go with it.', 'Remove').then(function (ok) { if (ok) doRemove(); }); else doRemove(); } break;
      case 'move-ex': { var to = exIdx + Number(el.dataset.dir); if (exIdx >= 0 && to >= 0 && to < w.exercises.length) { var tmp = w.exercises[exIdx]; w.exercises[exIdx] = w.exercises[to]; w.exercises[to] = tmp; save(); renderTraining(); } break; }
      case 'add-exercise': if (w) openPicker('add'); break;
      case 'replace-ex': openPicker('replace', eid); break;
      case 'swap-undo': { var bk = undoSwap(w, eid); if (!bk) break; save(); focusOn(w, bk.id); renderTraining(); toast(bk.name + ' is back.'); landOn(bk.id); break; }
      case 'swap-when': ui.picker.keep = el.dataset.when === 'plan'; drawWhen(); break;
      case 'picker-close': closePicker(); break;
      case 'picker-group': ui.pickerGroup = el.dataset.group || ''; renderPickerList(); break;
      case 'pick-exercise': pickExercise(el.dataset.name); break;
      case 'cue': openCue(el.dataset.name || 'Exercise'); break;
      case 'finish': {   // Live and Focus put Finish in the thumb zone, so ask once when sets are still unticked (Table unchanged)
        var fl = w && trainMode() !== 'table' ? focusList(w, s).filter(function (q) { return !q.x.done; }).length : 0;
        if (fl && sessionStats(w, s).sets) askConfirm('Finish with ' + fl + ' set' + (fl === 1 ? '' : 's') + ' not ticked?', 'Ticked sets count toward your history and progress; the unticked ones are kept as not done.', 'Finish workout').then(function (ok) { if (ok) finishWorkout(); });
        else finishWorkout();
        break;
      }
      case 'discard-session': if (w) askConfirm('Discard all sets?', 'This clears everything logged in this session. Finished workouts in history are not affected.', 'Discard').then(function (ok) { if (ok) { liveShut(); live.look = false; delete logger.sessions[w.id]; endSwaps(w); clearFocus(w); save(); renderTraining(); } }); break;
      case 'delete-workout': if (w) askConfirm('Delete “' + w.name + '”?', 'The workout leaves your week. Finished sessions stay in your history.', 'Delete workout').then(function (ok) { if (!ok) return; logger.workouts = logger.workouts.filter(function (x) { return x.id !== w.id; }); delete logger.sessions[w.id]; logger.activeId = logger.workouts[0] ? logger.workouts[0].id : null; save(); renderTraining(); toast('Workout deleted.'); }); break;
      case 'delete-history': { var h = logger.history[pressed(logger.history, el)]; if (h) askConfirm('Delete this workout?', h.name + ', ' + fmtDate(R.dateKey(h.date)) + ', leaves your history and your strength estimates.', 'Delete').then(function (ok) { var j = recordIndex(logger.history, S.recId(h), logger.history.indexOf(h)); if (ok && j >= 0) { logger.history.splice(j, 1); save(); render(); } }); break; }
      case 'rest-add': if (s) { if (s.restUntil) s.restUntil += 15000; else { s.restUntil = Date.now() + (s.pausedRest || 0) + 15000; s.pausedRest = 0; } save(); renderTraining(); } break;
      case 'rest-toggle': if (s) { if (s.restUntil) { s.pausedRest = Math.max(0, s.restUntil - Date.now()); s.restUntil = null; } else { s.restUntil = Date.now() + (s.pausedRest || logger.restSeconds * 1000); s.pausedRest = 0; } save(); renderTraining(); } break;
      case 'rest-skip': if (s) { s.restUntil = null; s.pausedRest = 0; save(); renderTraining(); closeBigRest(); } break;
      case 'rest-big': openBigRest(); break;
      case 'rest-close': closeBigRest(); break;
      case 'load-open': ui.loadOpen = ui.loadOpen === el.dataset.eid ? null : el.dataset.eid; renderTraining(); { var lf = $('[data-load-form="' + el.dataset.eid + '"] input[type=radio]:checked') || $('[data-load-form="' + el.dataset.eid + '"] input[type=radio]'); if (lf) lf.focus(); } break;
      case 'load-cancel': ui.loadOpen = null; renderTraining(); break;
      case 'load-save': {
        var le = w && w.exercises.find(function (q) { return q.id === el.dataset.eid; }), lform = $('[data-load-form="' + el.dataset.eid + '"]');
        if (!le || !lform) break;
        var lpick = lform.querySelector('input[type=radio]:checked'), lerr = lform.querySelector('[data-load-err]');
        if (!lpick) { if (lerr) lerr.textContent = 'Pick one first.'; break; }
        var lval = { type: lpick.value };
        if (lpick.value === 'barbell' || lpick.value === 'smith-total') {
          var lb = Number((lform.querySelector('[data-load-bar="' + lpick.value + '"]') || {}).value);
          if (!(lb >= 1 && lb <= 60)) { if (lerr) lerr.textContent = 'Enter the bar weight in kg (1–60).'; break; }
          lval.bar = Math.round(lb * 2) / 2;
        }
        lval.at = new Date().toISOString();
        if (!logger.loads || typeof logger.loads !== 'object') logger.loads = {};
        logger.loads[loadKey(le)] = lval;   // labels only: nothing else is read from or written to sets, steps or history
        ui.loadOpen = null; save(); renderTraining(); break;
      }
      case 'edit-meal': resetFoodForm(); { var ei = pressed(app.meals, el); if (ei < 0) break; ui.food.editIndex = ei; ui.food.editRec = app.meals[ei]; } renderFuel(); var ff = foodForm(); if (ff) { ff.scrollIntoView({ block: 'center', behavior: 'smooth' }); ff.elements.amount.focus({ preventScroll: true }); } break;
      case 'food-cancel': resetFoodForm(); renderFuel(); break;
      case 'remove-meal': { var mi = pressed(app.meals, el), meal = app.meals[mi]; if (!meal) break;
        var removeMeal = function () { var at = recordIndex(app.meals, S.recId(meal), app.meals.indexOf(meal)); if (at < 0) return; noteGap(meal); app.meals.splice(at, 1); if (ui.food.editIndex === at) resetFoodForm(); else followEdit(); save(); renderFuel(); toast('Removed ' + meal.name + '.'); };
        if (meal.date && meal.date < today()) askConfirm('Remove ' + meal.name + '?', Math.round(num(meal.kcal)).toLocaleString() + ' kcal on ' + fmtDateY(meal.date) + '. This changes your food history.', 'Remove').then(function (ok) { if (ok) removeMeal(); }); else removeMeal();
        break; }
      case 'food-day': openFoodDay(el.dataset.day != null ? el.dataset.day : dayStep(foodDay(), Number(el.dataset.step)), el.dataset.step); break;
      case 'food-again': logAgain(el); break;
      case 'food-amount': setAdded(Number(el.dataset.f)); break;
      case 'food-undo': undoAdded(); break;
      case 'past-foods': openPast(); break;
      case 'past-close': closePast(); break;
      case 'past-by': if (ui.past) { ui.past.by = el.dataset.by; ui.past.order = null; renderPast(); } break;
      case 'food-pick': { var fd = foods[Number(el.dataset.index)], fm = foodForm(); if (!fd || !fm) break; if (ui.food.editIndex != null) { resetFoodForm(); renderFuel(); fm = foodForm(); } ui.food.override = false; delete fm.dataset.aiEstimate; fm.elements.name.value = fd.name; fm.elements.amount.value = fd.defaultAmount || 100; fm.elements.unit.value = fd.defaultUnit || 'g'; updateFoodEstimate(); fm.closest('details').open = true; fm.scrollIntoView({ block: 'center', behavior: 'smooth' }); fm.elements.amount.focus({ preventScroll: true }); fm.elements.amount.select(); break; }
      case 'food-reset': { var fr = foodForm(); if (!fr) break; ui.food.override = false; delete fr.dataset.aiEstimate; updateFoodEstimate(); break; }
      case 'preset': addPreset(el.dataset.preset); break;
      case 'confirm-food': { var tm = todayMeals(); if (!tm.length) break; setDayState(today(), 'complete'); save(); renderFuel(); once($('.fh-check'), 'landed', 300); toast('Today’s food log is confirmed for calibration.'); break; }
      case 'day-state': { var dk = el.dataset.day, ds = el.dataset.state; if (ds === 'complete' && !dayActual(dk).count) break; setDayState(dk, ds); save(); render(); if (dk === foodDay()) once($('.fh-check'), 'landed', 300); toast(fmtDate(dk) + ': ' + (ds === 'complete' ? 'Complete' : ds === 'incomplete' ? 'Incomplete (kept out of calibration)' : 'Unknown') + '.'); break; }
      case 'prop-accept': { var pa = research.proposals[el.dataset.id]; if (pa && pa.status === 'pending') { applyTargets(pa.id, pa.to, 'accepted'); save(); render(); toast('Targets updated to ' + pa.to.calories.toLocaleString() + ' kcal. You can see the change in Target history.'); } break; }
      case 'prop-edit': ui.propEdit = el.dataset.id; render(); break;
      case 'prop-edit-cancel': ui.propEdit = null; render(); break;
      case 'prop-decline': { var pd = research.proposals[el.dataset.id]; if (pd && pd.status === 'pending') { pd.status = 'declined'; pd.decidedAt = new Date().toISOString(); targetLogAdd(pd.kind, 'declined', approvedTargets(), approvedTargets(), 'You declined a proposed change to ' + pd.to.calories + ' kcal.'); save(); render(); toast('Declined. Your targets stay as they are.'); } break; }
      case 'recipe-archive': { var ra = research.recipes[el.dataset.id]; if (ra) { ra.archived = !ra.archived; ra.updatedAt = new Date().toISOString(); ui.recipesOpen = true; save(); renderFuel(); } break; }
      case 'recipe-restore': { var rr = F.restoreVersion(research.recipes, el.dataset.id, Number(el.dataset.v), new Date().toISOString()); if (rr.ok) { research.recipes = rr.recipes; ui.recipesOpen = true; save(); renderFuel(); toast('Restored as version ' + rr.version + '. Nothing was deleted.'); } break; }
      case 'sl-accept': { var ai0 = ui.parse.items[Number(el.dataset.i)]; if (ai0) { ai0.needsCheck = false; ai0.accepted = true; renderFuel(); } break; }
      case 'sl-fat': { var fi = ui.parse.items[Number(el.dataset.i)]; if (fi) { F.setFat(fi, Number(el.dataset.g)); renderFuel(); } break; }
      case 'sl-saverecipe': { saveItemAsRecipe(Number(el.dataset.i)); break; }
      case 'remove-weight': { var wt = app.weights[pressed(app.weights, el)]; if (wt) askConfirm('Remove this weigh-in?', num(wt.kg).toFixed(1) + ' kg' + (R.dateKey(wt.date) ? ', ' + fmtDateY(R.dateKey(wt.date)) : '') + '. Your trend is worked out again without it.', 'Remove').then(function (ok) { var j = recordIndex(app.weights, S.recId(wt), app.weights.indexOf(wt)); if (ok && j >= 0) { app.weights.splice(j, 1); save(); render(); } }); break; }
      case 'coach-ask': askCoach(el.dataset.q); break;
      case 'sl-remove': ui.parse.items.splice(Number(el.dataset.i), 1); if (!ui.parse.items.length && !ui.parse.questions.length) ui.parse = Object.assign(blankParse(), { text: ui.parse.text, slot: ui.parse.slot }); renderFuel(); break;
      case 'sl-option': { var q = ui.parse.questions[Number(el.dataset.q)]; if (q) { ui.parse.answers[(q.item ? q.item + ': ' : '') + q.question] = el.dataset.v; renderFuel(); } break; }
      case 'sl-reestimate': runMealParse(); break;
      case 'sl-save': saveParsed(); break;
      case 'sl-clear': ui.parse = Object.assign(blankParse(), { slot: ui.parse.slot }); renderFuel(); var ta = $('#sl-text'); if (ta) ta.focus(); break;
      case 'vac-end': askConfirm('End vacation now?', 'Training returns to normal. Your calorie target does not change by itself: if you accepted a vacation target, Liftly will propose going back for you to decide.', 'End vacation').then(function (ok) { if (ok) { endVacation(today()); save(); render(); toast('Welcome back. Vacation mode ended.'); } }); break;
      case 'brief-dismiss': app.briefDismissed = today(); save(); render(); break;
      case 'brief-coach': setView('coach'); askCoach('Brief me on today'); break;
      case 'history-all': ui.historyAll = !ui.historyAll; renderFuel(); break;
      case 'copy-day': { var cd = el.dataset.day, src = app.meals.filter(function (m) { return m.date === cd; }); if (!src.length) break; src.forEach(function (m) { var c = Object.assign({}, m, { id: uid('m'), date: today() }); delete c.updatedAt; app.meals.push(c); }); save(); renderFuel(); toast('Copied ' + src.length + ' entr' + (src.length === 1 ? 'y' : 'ies') + ' from ' + fmtDate(cd) + ' to today.'); break; }
      case 'coach-clear': askConfirm('Clear this conversation?', 'Your logs and targets stay as they are.', 'Clear').then(function (ok) { if (ok) { app.coachChat = []; save(); renderCoach(); } }); break;
      case 'claude-food': { var cf = foodForm(); if (cf) claudeFoodEstimate(cf); break; }
      case 'export-data': exportBackup(); break;
      case 'make-safety': makeSafetyCopy('saved by you').then(function () { toast('Safety copy saved and checked.'); fillSafetyList(); }, function () { toast('Could not save a safety copy in this browser. Use Export backup.'); }); break;
      case 'restore-safety': restoreSafety(el.dataset.id); break;
      case 'open-signin': if (window.LiftlyCloud) window.LiftlyCloud.openSignIn('signin'); break;
      case 'open-signup': if (window.LiftlyCloud) window.LiftlyCloud.openSignIn('signup'); break;
      case 'sync-info': if (saveFailed) { askConfirm(storageFullText(), 'OK'); break; } askConfirm(sync.status === 'error' ? (sync.errorText || 'Liftly couldn’t sync.') + ' Try again now?' : syncLabel(), sync.status === 'error' ? 'Try again' : 'OK').then(function (ok) { if (ok && sync.status === 'error') { if (sync.ready) pushNow(); else location.reload(); } }); break;
      case 'account-menu': askConfirm('Sign out on this device?', 'Signed in as ' + (window.LiftlyCloud ? window.LiftlyCloud.email() : '') + '. ' + syncLabel() + '. Your logs here are set aside for this account, not deleted, and come back when you sign in again.', 'Sign out').then(function (ok) { if (ok && window.LiftlyCloud) Promise.resolve(sync.ready ? pushNow() : null).catch(function () {}).then(function () { window.LiftlyCloud.signOut(); }); }); break;
      case 'sign-out': askConfirm('Sign out of Liftly?', 'Your data stays safe in your account; this device’s copy is removed.', 'Sign out').then(function (ok) { if (ok) { Promise.resolve(pushNow()).catch(function () {}).then(function () { window.LiftlyCloud.signOut(); }); } }); break;
      case 'sign-in': if (window.LiftlyCloud) window.LiftlyCloud.openSignIn(); break;
      case 'install-app': if (window.LiftlyInstall) window.LiftlyInstall.show(); break;
      case 'range': ui.range = Number(el.dataset.range) || 28; renderProgress(); break;
      case 'muscle': pickMuscle(Number(el.dataset.muscle)); bringDots(el); break;
      case 'body-day': showBodyDay(el.dataset.day); break;
      case 'mark': pickMark(Number(el.dataset.mark)); bringDots(el); break;
      case 'bar': pickBar(el.dataset.bar, false); bringDots(el); break;
      case 'bar-time': pickBar('', el.dataset.old === '1'); break;
      case 'plot': pickPlot(el.dataset.plot); bringDots(el); break;
      case 'tower': pickTower(Number(el.dataset.tower)); bringDots(el); break;
      case 'lift': ui.liftOpen = ui.liftOpen === el.dataset.key ? null : el.dataset.key; showLift(); break;
      case 'remove-activity': { var ri = pressed(app.activities, el); if (ri < 0) break; app.activities.splice(ri, 1); save(); render(); break; }
    }
  });

  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t.matches('[data-picker-search]')) { pickerSearch(t.value); return; }
    if (t.form && t.form.dataset.form === 'treadmill') { updateTreadmill(t.form); return; }
    if (t.matches('[data-sl]')) { onSlInput(t); return; }
    if (t.id === 'sl-text') { ui.parse.text = t.value; typedSoon(); return; }
    if (t.matches('[data-past-search]')) { pastSearch(t.value); return; }
    if (t.matches('[data-sl-answer]')) { var q = ui.parse.questions[Number(t.dataset.slAnswer)]; if (q) ui.parse.answers[(q.item ? q.item + ': ' : '') + q.question] = t.value; return; }
    if (t.matches('[data-set-field]')) {
      if (!aimSet(t)) return;
      var w = activeWorkout(), s = session(w), x = s && s.sets[t.dataset.eid] && s.sets[t.dataset.eid][Number(t.dataset.si)];
      if (!x) return;
      x[t.dataset.setField] = t.value; touchSet(x);
      if (t.classList.contains('fx-in')) t.style.setProperty('--c', Math.max(1, t.value.length)); // the number shrinks to fit
      if (!s.startedAt && t.value !== '') s.startedAt = Date.now();
      if (t.dataset.setField === 'weight') {
        var we = w.exercises.find(function (q) { return q.id === t.dataset.eid; });
        if (we) {
          var cell = $('[data-target="' + t.dataset.eid + '-' + t.dataset.si + '"]'); if (cell) cell.innerHTML = cell.dataset.aim != null ? focusAim(we, x, Number(t.dataset.si), repPlanFor(we)) : targetHtml(we, x, Number(t.dataset.si));
          var bb = $('.fx-bb'); if (bb && t.classList.contains('fx-in')) bb.innerHTML = barbellHtml(we, x.weight);
          var line = $('[data-target-line="' + t.dataset.eid + '"]'); if (line) line.innerHTML = exerciseTargetLine(we, s.sets[t.dataset.eid]);
          var ll = $('[data-load-line="' + t.dataset.eid + '"]'); if (ll) ll.innerHTML = loadLineInner(we, s.sets[t.dataset.eid]);
        }
      }
      if (t.closest('.sg')) liveTyped();
      refreshTrainingStats(); saveSoon(); return;
    }
    if (t.matches('[data-note]')) { var ws = session(activeWorkout()); if (ws) { ws.notes[t.dataset.note] = t.value; saveSoon(); } return; }
    if (t.id === 'fix-food-search') { ui.foodQuery = t.value; foodSearch(); return; }
    var ff = t.closest('#fix-custom-food');
    if (ff) {
      if (['kcal', 'p', 'c', 'f'].indexOf(t.name) >= 0) {
        if (ff.dataset.aiEstimate !== 'true') ui.food.override = true;
        else { ui.food.override = false; ui.food.base = { amount: num(ff.elements.amount.value) || 1, unit: ff.elements.unit.value, macros: readMacroFields(ff), label: 'ai' }; ui.food.originalName = String(ff.elements.name.value || '').trim(); }
      } else if (t.name === 'name' || t.name === 'amount' || t.name === 'unit') {
        if (t.name !== 'name') ff.dataset.amountTouched = 'true';
        if (ff.dataset.aiEstimate === 'true') { delete ff.dataset.aiEstimate; ff.dataset.autofilled = 'true'; }
      }
      updateFoodEstimate(); return;
    }
    if (t.closest('#build-form')) { t.closest('#build-form').dataset.dirty = '1'; refreshBuild(); return; }
  });
  var foodSearch = debounce(function () { var list = $('#fix-food-options'); if (list) list.innerHTML = foodChoices(ui.foodQuery); }, 80);

  document.addEventListener('toggle', function (e) { if (e.target.matches && e.target.matches('[data-tm-details]')) ui.treadOpen = e.target.open; if (e.target.matches && e.target.matches('[data-manual-food]')) ui.manualOpen = e.target.open; if (e.target.dataset && e.target.dataset.keep && e.target.isConnected) { if (e.target.open && !ui[e.target.dataset.keep]) { var ch = $('.wc-chart', e.target); if (ch && moves()) wipe(ch); } ui[e.target.dataset.keep] = e.target.open; } }, true);
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.form && t.form.dataset.form === 'treadmill') { updateTreadmill(t.form); return; }
    if (t.form && t.form.dataset.form === 'smart-food' && t.name === 'slot') { ui.parse.slot = t.value; showTyped(); var sb = $('[data-action="sl-save"]'); if (sb) sb.textContent = 'Save ' + ui.parse.items.length + ' item' + (ui.parse.items.length === 1 ? '' : 's') + ' to ' + slotLabel(t.value); return; }
    if (t.matches('[data-food-day]')) { if (t.value) openFoodDay(t.value); return; }
    if (t.matches('[data-food-photo]')) { var pf = t.files && t.files[0], ff0 = foodForm(); if (pf && ff0) claudeFoodEstimate(ff0, pf); t.value = ''; return; }
    if (t.matches('[data-import]')) { var bf0 = t.files && t.files[0]; if (bf0) importBackup(bf0); t.value = ''; return; }
    if (t.matches('[data-load-opt]')) { var lfm = t.closest('[data-load-form]'), lsb = lfm && lfm.querySelector('[data-action="load-save"]'); if (lfm) lfm.querySelectorAll('.hl-opt').forEach(function (l) { l.classList.toggle('on', l.contains(t)); }); if (lsb) { lsb.disabled = false; lsb.textContent = 'Save'; } var le0 = lfm && lfm.querySelector('[data-load-err]'); if (le0) le0.textContent = ''; return; }
    if (t.matches('[data-action-change="select-workout"]')) { logger.activeId = t.value; save(); renderTraining(); return; }
    if (t.matches('[data-action-change="focus-jump"]')) {
      var wj = activeWorkout(), jv = String(t.value);
      if (jv.indexOf('w:') === 0) { logger.activeId = jv.slice(2); save(); }
      else if (wj) { var ej = wj.exercises.find(function (q) { return q.id === jv.slice(2); }), rj = ej ? session(wj).sets[ej.id] || [] : [], ij = Math.max(0, rj.findIndex(function (y) { return !y.done; })); if (ej) setFocus(wj, { e: ej, si: ij, x: rj[ij] }); }
      renderTraining(); return;
    }
    if (t.matches('[data-set-field], [data-step-for]') && !aimSet(t)) return;
    if (t.matches('[data-set-field="type"]')) { var w = activeWorkout(), x = session(w).sets[t.dataset.eid][Number(t.dataset.si)]; x.type = t.value; touchSet(x); save(); renderTraining(); return; }
    if (t.matches('[data-step-for]')) {
      var wsx = activeWorkout(), ssx = wsx && session(wsx), exs = wsx && wsx.exercises.find(function (q) { return q.id === t.dataset.stepFor; });
      if (!exs) return;
      logger.steps[String(exs.name).toLowerCase()] = Number(t.value);
      var rowsS = ssx.sets[exs.id], ys = rowsS[Number(t.dataset.si)];
      if (ys && ys.suggestion) { var from = ys.suggestion.from; delete ys.suggestion; suggestNext(exs, rowsS, from); }
      save(); renderTraining(); return;
    }
    if (t.matches('[data-set-field="rpe"], [data-set-field="weight"], [data-set-field="reps"]')) {
      var wr = activeWorkout(), sr = wr && session(wr), rowsR = sr && sr.sets[t.dataset.eid], xr2 = rowsR && rowsR[Number(t.dataset.si)];
      var exr = wr && wr.exercises.find(function (q) { return q.id === t.dataset.eid; });
      if (!xr2 || !exr || !xr2.done) return;
      // a finished set changed: records and the top set may change too
      if (!workingForNext(xr2)) { setTimeout(renderTraining, 0); return; }
      if (t.dataset.setField === 'rpe') { delete xr2.rpeFromRir; delete xr2.rir; }
      var hadPending = rowsR.some(function (y) { return y.suggestion && y.suggestion.from === Number(t.dataset.si) && y.suggestion.status === 'pending'; });
      // render after this event: a change event can fire while the table is being replaced (focused input removed)
      if (hadPending || t.dataset.setField === 'rpe') { suggestNext(exr, rowsR, Number(t.dataset.si)); save(); }
      setTimeout(renderTraining, 0);
      return;
    }
    if (t.matches('[data-ex-field]')) { var wa = activeWorkout(), ex = wa && wa.exercises.find(function (x) { return x.id === t.dataset.eid; }); if (ex) { ex.reps = String(t.value).trim().replace('–', '-') || ex.reps; save(); } return; }
    if (t.matches('[data-w-field]')) {
      var ww = activeWorkout(); if (!ww) return;
      var f = t.dataset.wField;
      if (f === 'name') ww.name = t.value.trim() || ww.name;
      else if (f === 'day') ww.day = t.value;
      else if (f === 'minutes') ww.minutes = Math.max(10, Math.min(180, num(t.value) || ww.minutes));
      save(); renderTraining(); var d = $('.hl-edit'); if (d) d.open = true; toast('Workout updated.'); return;
    }
    var ff = t.closest('#fix-custom-food');
    if (ff && t.name === 'name') {
      var food = matchFood(t.value), p = food ? portionFromName(t.value, food) : null;
      if (p && p.explicit && !ui.food.override) { ff.elements.amount.value = p.amount; ff.elements.unit.value = p.unit; }
      else if (food && !p.explicit && ui.food.editIndex == null && ff.dataset.amountTouched !== 'true') { ff.elements.amount.value = p.amount; ff.elements.unit.value = p.unit; }
      updateFoodEstimate(); return;
    }
    if (ff && (t.name === 'amount' || t.name === 'unit')) { ff.dataset.amountTouched = 'true'; updateFoodEstimate(); return; }
    if (t.closest('#build-form')) { t.closest('#build-form').dataset.dirty = '1'; refreshBuild(); }
  });

  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (form.id === 'build-form') { e.preventDefault(); saveBuild(form); return; }
    if (form.id === 'fix-custom-food') { e.preventDefault(); saveFood(form); return; }
    if (form.id === 'workout-form') { e.preventDefault(); createWorkout(form); return; }
    if (form.dataset.form === 'prop-edit') {
      e.preventDefault(); var pe = research.proposals[form.dataset.id], a0 = approvedTargets(); if (!pe || !a0) return;
      var kc = Math.round(num(form.elements.calories.value) / 25) * 25, fl = app.build.sex === 'female' ? 1200 : 1500;
      if (!(kc >= fl && kc <= 6000)) { toast('Calories should be between ' + fl.toLocaleString() + ' and 6,000.'); return; }
      var mac = macrosForCalories(app.build, kc, a0); mac.protein = Math.round(num(form.elements.protein.value)) || a0.protein;
      mac.carbs = Math.max(0, Math.round((kc - mac.protein * 4 - mac.fat * 9) / 4));
      applyTargets(pe.id, Object.assign({}, pe.to, mac), 'edited'); ui.propEdit = null; save(); render(); toast('Targets set to your numbers: ' + kc.toLocaleString() + ' kcal.'); return;
    }
    if (form.dataset.form === 'smart-food') {
      e.preventDefault();
      var txt = String(form.elements.text.value || '');
      if (txt.trim() !== ui.parse.text.trim()) ui.parse.answers = {};
      ui.parse.text = txt; ui.parse.slot = form.elements.slot.value;
      runMealParse(); return;
    }
    var kind = form.dataset.form;
    if (!kind) return;
    e.preventDefault();
    var fd = new FormData(form);
    if (kind === 'vacation') {
      var until = String(fd.get('until') || '');
      if (until && until < today()) { toast('Pick a return date from today onward.'); return; }
      app.vacation = { from: today(), until: until, id: uid('v') }; refreshProposals(); save(); render(); toast('Vacation mode on' + (until ? ' until ' + fmtDate(until) : '') + '.' + (pendingProposals(['vacation']).length ? ' A calorie change is proposed on Today for your approval.' : '')); return;
    }
    if (kind === 'weight') {
      var kg = num(fd.get('weight')), date = String(fd.get('date') || today()), dateEl = form.elements.date;
      if (dateEl && dateEl.value === dateEl.defaultValue) date = today(); // the pre-filled date means today, even if midnight has passed since
      if (!(kg >= 30 && kg <= 300)) { toast('Enter a weight between 30 and 300 kg.'); return; }
      if (date > today()) date = today();
      var firstToday = date === today() && !weighedToday();
      var entry = { id: uid('b'), date: date, kg: round1(kg) }; if (date === today()) entry.at = nowHM();
      app.weights.push(entry);
      save(); render(); toast('Logged ' + round1(kg).toFixed(1) + ' kg for ' + fmtDate(date) + (entry.at ? ' at ' + entry.at : '') + '.');
      if (firstToday && app.yesterdayCheck !== today()) setTimeout(yesterdayCheck, 350);
    } else if (kind === 'treadmill') {
      var tr = R.treadmill({ kmh: fd.get('kmh'), incline: fd.get('incline'), minutes: fd.get('minutes'), kg: fd.get('kg'), mode: fd.get('mode') });
      if (tr.error) { toast(tr.error); return; }
      app.treadmill = { kmh: num(fd.get('kmh')), incline: num(fd.get('incline')), minutes: num(fd.get('minutes')), mode: String(fd.get('mode') || 'auto') };
      app.activities.push({ id: uid('a'), kind: 'cardio', value: Math.round(num(fd.get('minutes'))), kcal: tr.kcal, netKcal: tr.netKcal, note: 'treadmill · ' + num(fd.get('kmh')) + ' km/h · ' + num(fd.get('incline')) + '%', date: today() });
      save(); render(); toast('Logged ' + Math.round(num(fd.get('minutes'))) + ' min treadmill · ' + tr.kcal + ' kcal.');
    } else if (kind === 'activity') {
      var v = num(fd.get('value')), k = String(fd.get('kind') || 'steps');
      if (!(v > 0 && v < 200001) || (k === 'cardio' && v > 1440)) { toast('Enter a realistic amount.'); return; }
      if (k === 'cardio') { app.activities.push({ id: uid('a'), kind: 'cardio', value: Math.round(v), date: today() }); save(); render(); toast('Cardio logged.'); return; }
      var stepDay = today(), had = stepsOn(stepDay), saveSteps = function () { setSteps(stepDay, v); save(); render(); toast('Steps: ' + Math.round(v).toLocaleString() + (had ? ' (was ' + had.toLocaleString() + ')' : '') + '.'); };
      if (Math.round(v) < had) askConfirm('Replace ' + had.toLocaleString() + ' steps with ' + Math.round(v).toLocaleString() + '?', 'Enter the whole day’s total, not just the new steps.', 'Replace').then(function (ok) { if (ok) saveSteps(); }); else saveSteps();
    } else if (kind === 'coach') {
      var q = String(fd.get('q') || '').trim(); if (q) askCoach(q);
    } else if (kind === 'custom-exercise') {
      var name = String(fd.get('name') || '').trim().replace(/\s+/g, ' ');
      if (!name) { form.elements.name.focus(); return; }
      if (!libraryNames().some(function (n) { return n.toLowerCase() === name.toLowerCase(); })) { logger.customExercises.unshift(name); LIB_INDEX = null; }
      pickExercise(name);
    }
  });

  /* ---------- New workout modal ---------- */
  function openWorkoutModal() {
    var m = $('#workout-modal'); if (!m) return; remember();
    var f = $('#workout-form'); if (f) { f.reset(); f.elements.day.value = weekdayName(); }
    unshut(m); m.classList.add('open');
    setTimeout(function () { var n = $('#workout-name'); if (n) n.focus(); }, 30);
  }
  function closeWorkoutModal() { var m = $('#workout-modal'); if (m && m.classList.contains('open')) giveBack(); if (m) shut(m, function () { m.classList.remove('open'); }); }
  function createWorkout(form) {
    var fd = new FormData(form), name = String(fd.get('name') || '').trim();
    if (!name) { form.elements.name.focus(); return; }
    var lines = String(fd.get('exercises') || '').split(/\n|,/).map(function (x) { return x.trim(); }).filter(Boolean);
    var w = { id: uid('w'), name: name, day: String(fd.get('day') || ''), type: String(fd.get('type') || 'Strength'), minutes: Math.max(10, Math.min(180, num(fd.get('duration')) || 45)), equipment: String(fd.get('equipment') || ''), source: 'custom', exercises: lines.map(function (n) { return { id: uid('e'), name: n, sets: 3, reps: isCompound(n) ? '6-10' : '10-12', weight: '' }; }) };
    liveShut(); live.look = false; logger.workouts.push(w); logger.activeId = w.id;
    closeWorkoutModal(); save(); setView('training'); scrollToApp();
    toast(w.name + ' created' + (w.exercises.length ? '.' : '. Add exercises to get started.'));
    if (!w.exercises.length) openPicker('add');
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.matches && e.target.matches('.sg-val')) { e.preventDefault(); e.target.blur(); return; } // the phone's own keyboard: Done puts it away
    if (e.key === 'Enter' && !e.shiftKey && e.target.matches && e.target.matches('.coach-form textarea')) { e.preventDefault(); var f = e.target.form; if (f && f.requestSubmit) f.requestSubmit(); return; }
    if (e.key !== 'Escape') return;
    if (bigRest) { closeBigRest(); return; }
    if (story && !$('.lc-backdrop')) { story.run++; if (story.z < 3) { manGone(story); drawStory(3); } else closeStory(true); return; }
    if ($('#liftly-exercise-demo.is-open')) closeCue();
    else if (ui.picker) closePicker();
    else if (ui.past) closePast();
    else if ($('#workout-modal.open')) closeWorkoutModal();
    else if (ui.view === 'training' && trainMode() === 'live' && !$('.lc-backdrop')) liveShut(true);
  });

  /* ---------- Clocks: only touch two text nodes, only while Training is visible ---------- */
  setInterval(function () {
    if (ui.view !== 'training') return;
    var w = activeWorkout(), host = $('#view-training'); if (!w || !host) return;
    var s = logger.sessions[w.id]; if (!s) return;
    var el = $('.hl-elapsed', host); if (el) el.textContent = fmtTime(s.startedAt ? (Date.now() - s.startedAt) / 1000 : 0);
    if (s.restUntil) {
      var left = restLeft(s), r = $('.hl-rest-countdown', host), lab = $('.hl-rest-label', host);
      var fl = $('.hl-rest .fl', host);
      if (r) r.textContent = fmtRest(left);
      if (fl) fl.style.transform = 'scaleY(' + (left / Math.max(1, Number(fl.dataset.full))).toFixed(4) + ')';
      if (lab) lab.textContent = left ? 'Rest' : 'Rest over';
      var lc = $('.sg[data-mode="rest"] .sg-clock', host); if (lc && left) lc.textContent = fmtRest(left);
      if (!left && trainMode() === 'live') { liveOver(); return; }
      if (!left) { s.restUntil = null; save(); once($('.hl-rest', host), 'over', 700); var b = $('[data-action="rest-toggle"]', host); if (b) b.textContent = 'Start'; }
      drawBigRest(w, s); restOn(w, s);
    }
    var sc = $('.fx-setclock', host); if (sc) sc.textContent = fmtRest(Math.floor((Date.now() - Number(sc.dataset.since)) / 1000));
  }, 1000);
  document.addEventListener('toggle', function (e) { if (e.target.matches && e.target.matches('[data-estimate]')) ui.estimateOpen = e.target.open; }, true);

  // Left open past midnight: show the new day. Never while you are typing or part-way through a food entry.
  function newDay() {
    if (document.visibilityState === 'hidden') return;
    if (ui.day !== today() || sync.pendingRender) renderWhenFree(); else burnOn();
  }
  setInterval(newDay, 20000);
  document.addEventListener('visibilitychange', newDay);
  window.addEventListener('pageshow', newDay);

  // Another tab changed saved data: reload state, then re-render.
  window.addEventListener('storage', function (e) {
    if ([KEY.app, KEY.logger, KEY.research].indexOf(e.key) < 0 || !e.newValue) return;
    try { var v = JSON.parse(e.newValue); if (e.key === KEY.app) app = Object.assign(app, v); else if (e.key === KEY.logger) logger = Object.assign(logger, v); else research = Object.assign(research, v); followEdit(); renderWhenFree(); } catch (_) {}
  });

  /* ================= Front page ================= */
  // The set demo shows what the workout screen would answer for a set aimed at 90 kg x 8 with 2 reps left (nextSetHint; the
  // tests compare the two). Drawings play once, when you reach them.
  var DEMO = [['90', 'kg for 6 reps', 'Keep 90 kg and aim for 6 reps.'], ['90', 'kg for 7 reps', 'Keep 90 kg and aim for 7 reps.'], ['90', 'kg for 8 reps', 'Right on this week’s aim. Do the same again.'], ['92.5', 'kg for 8 reps', 'One rep easier than planned, so the bar goes up.'], ['95', 'kg for 8 reps', 'Two reps easier than planned, so the bar goes up.'], ['97.5', 'kg for 8 reps', 'At least three reps easier than planned. Pick a weight that feels right.']];
  function frontPage() {
    var spot = $('#fp-plate'); if (!spot) return; spot.outerHTML = plateHtml({ id: 'front' }, 9, 16);
    $('.fp-keys').addEventListener('click', function (e) {
      var b = e.target.closest('[data-left]'); if (!b) return; var a = DEMO[b.dataset.left], kg = $('#fp-kg'), up = kg.textContent !== a[0];
      $$('.fp-keys button').forEach(function (x) { x.setAttribute('aria-pressed', x === b); });
      kg.textContent = a[0]; $('#fp-reps').textContent = a[1]; $('#fp-why').textContent = a[2];
      if (up && canMove()) kg.animate([{ transform: 'translateY(32px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: OUT });
    });
    if (!window.IntersectionObserver || (calmMq && calmMq.matches)) return;
    var see = new IntersectionObserver(function (list) { list.forEach(function (x) { if (x.isIntersecting) { see.unobserve(x.target); x.target.classList.add('go'); } }); }, { threshold: 0.35 });
    $$('.fp-v,.fp-eq>div:first-child').forEach(function (el) { see.observe(el); });
  }

  /* ================= Start ================= */
  frontPage();
  var y = $('#year'); if (y) y.textContent = new Date().getFullYear();
  save();
  // Open straight into the app for anyone already using it; first-time visitors see the landing page.
  var startView = routeFromHash(), qs = new URLSearchParams(location.search);
  // older installed-app shortcuts look like ?app=1&view=fuel#trainer: the ?view= wins over #trainer
  if ((!startView || location.hash === '#trainer') && VIEWS.indexOf(qs.get('view')) >= 0) startView = qs.get('view');
  if (!startView && !location.hash && (IN_CLAUDE || qs.get('app') === '1' || hasMeaningfulData())) startView = 'today';
  if (startView) setView(startView, { replace: true }); else setView('today', { stay: true });
  window.LiftlyApp = { plate: plateHtml, refreshAccount: function () { refreshAccount(); }, version: 5, setView: setView, hosted: HOSTED, cloud: CLOUD };
  recoverSpare().then(startSync);
  setTimeout(autoSafety, 4000);
  // Test harness only: present when the fake Supabase used by the automated tests is loaded.
  if (window.LIFTLY_CLOUD_TEST) window.__liftlyTest = { app: function () { return app; }, logger: function () { return logger; }, research: function () { return research; }, save: save, pushNow: pushNow, sync: sync, makeBackup: makeBackup, validateBackup: validateBackup };

  window.LiftlyToast = toast;
  if (!IN_CLAUDE && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('./service-worker.js').catch(function () {}); }, { once: true });
  }
})();
