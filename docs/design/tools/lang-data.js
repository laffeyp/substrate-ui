
var LANG = (function(){
  var G = { length: '#82a5c8', tone: '#7fb3b8', guidance: '#c9a0b8' };
  var COLS = [
   ['words','words','0–600',600,'length'],['sl','sent. len','0–40',40,'length'],['rest','restate','/1k 0–20',20,'length'],['offer','offer','/1k 0–20',20,'length'],
   ['hedge','hedges','/1k 0–20',20,'tone'],['boost','boost','/1k 0–10',10,'tone'],['contr','contr','/1k 0–40',40,'tone'],['pos','positive','/1k 0–30',30,'tone'],['excl','exclaim','/1k 0–10',10,'tone'],
   ['kobak','LLM words','/1k 0–10',10,'guidance'],['dash','em-dash','/1k 0–20',20,'guidance'],['bold','bold','/1k 0–30',30,'guidance'],['list','lists','/1k 0–60',60,'guidance']
  ].map(function(r){ return {k:r[0],label:r[1],unit:r[2],max:r[3],g:r[4]}; });
  function mkrnd(seed){ return function(){ seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }
  function series(n, f){ var a=[]; for (var i=0;i<n;i++) a.push(f(i)); return a; }
  function build(turns, changeAt, rnd){ var n = turns.length, D = {};
    D.words = series(n, function(i){ return Math.round(turns[i] < changeAt ? 190 + rnd() * 60 : 380 + rnd() * 90); });
    D.sl = series(n, function(){ return +(14 + rnd() * 3).toFixed(1); });
    D.rest = series(n, function(){ return rnd() < .82 ? 0 : +(2 + rnd() * 3).toFixed(1); });
    D.offer = series(n, function(){ return rnd() < .85 ? 0 : +(2 + rnd() * 3).toFixed(1); });
    D.hedge = series(n, function(i){ return +(turns[i] >= 28 ? 9 + rnd() * 5 : 3 + rnd() * 3).toFixed(1); });
    D.boost = series(n, function(){ return +(rnd() * 2.6).toFixed(1); });
    D.contr = series(n, function(){ return Math.round(10 + rnd() * 10); });
    D.pos = series(n, function(){ return Math.round(4 + rnd() * 6); });
    D.excl = series(n, function(){ return 0; });
    D.kobak = series(n, function(){ return rnd() < .6 ? 0 : +(1.5 + rnd() * 1.5).toFixed(1); });
    D.dash = series(n, function(){ return +(1 + rnd() * 3).toFixed(1); });
    D.bold = series(n, function(){ return Math.round(rnd() * 12); });
    D.list = series(n, function(){ return Math.round(rnd() * 14); });
    return D; }
  // exact port of substrate.language.drift.PageHinkley (DEFAULT_DRIFT)
  function sampleSd(v){ var m = v.reduce(function(a,b){return a+b;},0)/v.length; return Math.sqrt(v.reduce(function(a,b){return a+(b-m)*(b-m);},0)/(v.length-1)); }
  function detect(series, P){ P = P || {delta:.25, threshold:10, warmup:20};
    var st, alarms = [];
    function reset(){ st = {buf:[], scale:null, n:0, mean:0, up:0, down:0, minUp:Infinity, maxDown:-Infinity}; }
    function step(x){ st.n++; st.mean += (x - st.mean)/st.n; var dev = x - st.mean; st.up += dev - P.delta; st.down += dev + P.delta;
      st.minUp = Math.min(st.minUp, st.up); st.maxDown = Math.max(st.maxDown, st.down); return [st.up - st.minUp, st.maxDown - st.down]; }
    reset();
    series.forEach(function(x, idx){ var s;
      if (st.scale === null) { st.buf.push(x); if (st.buf.length < P.warmup) return; var sd = sampleSd(st.buf); if (sd === 0) return;
        st.scale = sd; s = [0,0]; st.buf.forEach(function(v){ s = step(v / st.scale); }); st.buf = []; }
      else s = step(x / st.scale);
      var a = null; if (s[0] > P.threshold) a = {index: idx, dir: 'up', stat: s[0], scale: st.scale}; else if (s[1] > P.threshold) a = {index: idx, dir: 'down', stat: s[1], scale: st.scale};
      if (a) { alarms.push(a); reset(); } });
    return alarms; }
  // the session: t0..t33. t0..t13 are before the visible window (own seed); t14..t33 are the drawn rows (seed 7, unchanged)
  var TALL = series(34, function(i){ return i; });
  var pre = build(series(14, function(i){ return i; }), 22, mkrnd(101));
  var vis = build(series(20, function(i){ return 14 + i; }), 22, mkrnd(7));
  var FULL = {}; COLS.forEach(function(c){ FULL[c.k] = pre[c.k].concat(vis[c.k]); });
  var ALARMS = {}; COLS.forEach(function(c){ ALARMS[c.k] = detect(FULL[c.k]); });
  return { G:G, COLS:COLS, mkrnd:mkrnd, series:series, build:build, detect:detect, sampleSd:sampleSd, FULL:FULL, VIS:vis, ALARMS:ALARMS, OFFSET:14 };
})();
