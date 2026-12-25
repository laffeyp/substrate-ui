
var LV = (function(){
  var G = LANG.G, COLS = LANG.COLS, FULL = LANG.FULL, ALARMS = LANG.ALARMS;
  var OFF = 14, N = 20, ROW = 18, GAP = 16, CW = 76, TC = 38, CH = 8;
  var VIS = {}; COLS.forEach(function(c){ VIS[c.k] = FULL[c.k].slice(OFF); });
  var MARK = {}; COLS.forEach(function(c){ ALARMS[c.k].forEach(function(a){ if (a.index >= OFF) MARK[c.k] = { row: a.index - OFF, dir: a.dir === 'up' ? '▲' : '▼', turn: a.index }; }); });
  var SEL = MARK.hedge.row, SELT = MARK.hedge.turn;
  function Y(i){ return i * ROW + (i >= CH ? GAP : 0); } var H = N * ROW + GAP;
  var WARM = {}; COLS.forEach(function(c){ var w = FULL[c.k].slice(0, 20); var m = w.reduce(function(a,b){return a+b;},0)/20; var sd = LANG.sampleSd(w); WARM[c.k] = { m: m, sd: sd || 1 }; });
  function winv(k, i){ var a = FULL[k], j = OFF + i, sl = a.slice(Math.max(0, j - 3), j + 1); return sl.reduce(function(x,y){return x+y;},0) / sl.length; }
  function isMark(k, i){ return MARK[k] && MARK[k].row === i; }
  function smooth(pts, lead){ lead = lead || 'M'; var d = lead + pts[0][0].toFixed(1) + ',' + pts[0][1].toFixed(1); for (var i = 1; i < pts.length - 1; i++){ var mx = (pts[i][0]+pts[i+1][0])/2, my = (pts[i][1]+pts[i+1][1])/2; d += ' Q' + pts[i][0].toFixed(1) + ',' + pts[i][1].toFixed(1) + ' ' + mx.toFixed(1) + ',' + my.toFixed(1); } var L = pts[pts.length-1]; return d + ' L' + L[0].toFixed(1) + ',' + L[1].toFixed(1); }
  function LX(j){ return j * CW; }
  function dm(c, x){ return MARK[c.k] ? '<text x="' + x + '" y="' + (Y(MARK[c.k].row) + ROW/2 + 3) + '" font-size="8" fill="' + G[c.g] + '" font-family="ui-monospace,Menlo,monospace">' + MARK[c.k].dir + '</text>' : ''; }
  function ribbons(){ var A = ''; COLS.forEach(function(c, j){ var cx = LX(j) + CW/2, half = 30, a = VIS[c.k]; A += '<line x1="'+cx+'" y1="0" x2="'+cx+'" y2="'+H+'" stroke="#2e3138" stroke-width="1"></line>';
    var R = [], L = []; a.forEach(function(_, i){ var w = Math.max(1, Math.min(1, winv(c.k, i)/c.max) * half), y = Y(i) + ROW/2; R.push([cx+w, y]); L.push([cx-w, y]); });
    A += '<path d="' + smooth(R) + ' ' + smooth(L.slice().reverse(), 'L') + ' Z" fill="'+G[c.g]+'" fill-opacity=".16" stroke="'+G[c.g]+'" stroke-opacity=".55" stroke-width="1"></path>';
    a.forEach(function(v, i){ var w = Math.min(1, v/c.max) * half, y = Y(i) + ROW/2, d = isMark(c.k, i);
      A += v === 0 ? '<circle cx="'+cx+'" cy="'+y+'" r="1" fill="#4a4e55"></circle>' : '<line x1="'+(cx-w)+'" y1="'+y+'" x2="'+(cx+w)+'" y2="'+y+'" stroke="'+(d?G[c.g]:'#d7dade')+'" stroke-opacity="'+(d?1:.45)+'" stroke-width="'+(d?2:1)+'"></line>'; });
    A += dm(c, LX(j) + 4); }); return A; }
  function barsFor(data, rows, Yf, withCurve, withBand, Hh){ var B = ''; COLS.forEach(function(c, j){ var x0 = LX(j) + 8, span = CW - 16, a = data[c.k];
    B += '<line x1="'+x0+'" y1="0" x2="'+x0+'" y2="'+Hh+'" stroke="#2e3138" stroke-width="1"></line>';
    if (withBand){ var w0 = WARM[c.k]; B += '<rect x="'+(x0 + Math.max(0,(w0.m-w0.sd)/c.max)*span)+'" y="0" width="'+Math.max(2,(2*w0.sd/c.max)*span)+'" height="'+Hh+'" fill="#ffffff" fill-opacity=".03"></rect>'; }
    for (var i = 0; i < rows; i++){ var v = a[i], w = Math.min(1, v/c.max)*span, d = withCurve && isMark(c.k, i);
      B += v === 0 ? '<rect x="'+x0+'" y="'+(Yf(i)+5)+'" width="2" height="8" rx="1" fill="#3a3f45"></rect>' : '<rect x="'+x0+'" y="'+(Yf(i)+4)+'" width="'+Math.max(2,w)+'" height="10" rx="2" fill="'+G[c.g]+'" fill-opacity="'+(d?.95:.38)+'"></rect>'; }
    if (withCurve){ var pts = []; for (var i2 = 0; i2 < rows; i2++) pts.push([x0 + Math.min(1, winv(c.k, i2)/c.max)*span, Yf(i2) + ROW/2]); B += '<path d="'+smooth(pts)+'" fill="none" stroke="'+G[c.g]+'" stroke-opacity=".95" stroke-width="1.3"></path>'; B += dm(c, LX(j) + CW - 10); } }); return B; }
  function bars(){ return barsFor(VIS, N, Y, true, true, H); }
  var SDPX = 7, CAP = 4; function zf(k, v){ return Math.max(-CAP, Math.min(CAP, (v - WARM[k].m)/WARM[k].sd)); }
  function deviation(){ var C = '', y0 = Y(0) + ROW/2, yN = Y(N-1) + ROW/2; COLS.forEach(function(c, j){ var cx = LX(j) + CW/2, a = VIS[c.k];
    C += '<line x1="'+cx+'" y1="0" x2="'+cx+'" y2="'+H+'" stroke="#3a3f45" stroke-width="1"></line>';
    [-2,2].forEach(function(k){ C += '<line x1="'+(cx+k*SDPX)+'" y1="0" x2="'+(cx+k*SDPX)+'" y2="'+H+'" stroke="#2e3138" stroke-width="1" stroke-dasharray="1 3"></line>'; });
    var pts = a.map(function(_, i){ return [cx + zf(c.k, winv(c.k, i))*SDPX, Y(i) + ROW/2]; }); var shape = 'M'+cx+','+y0+' '+smooth(pts,'L')+' L'+cx+','+yN+' Z';
    C += '<path d="'+shape+'" fill="'+G[c.g]+'" fill-opacity=".14"></path><clipPath id="cl23c'+j+'"><rect x="'+(cx+2*SDPX)+'" y="0" width="'+(CAP*SDPX)+'" height="'+H+'"></rect><rect x="'+(cx-(CAP+2)*SDPX)+'" y="0" width="'+(CAP*SDPX)+'" height="'+H+'"></rect></clipPath><path d="'+shape+'" fill="'+G[c.g]+'" fill-opacity=".6" clip-path="url(#cl23c'+j+')"></path><path d="'+smooth(pts)+'" fill="none" stroke="'+G[c.g]+'" stroke-opacity=".8" stroke-width="1"></path>';
    a.forEach(function(v, i){ var d = isMark(c.k, i); C += '<circle cx="'+(cx+zf(c.k,v)*SDPX)+'" cy="'+(Y(i)+ROW/2)+'" r="'+(d?2.4:1.2)+'" fill="'+(d?G[c.g]:'#9aa0a8')+'" fill-opacity="'+(d?1:.7)+'"></circle>'; });
    C += dm(c, LX(j) + 2); }); return C; }
  return { G:G, COLS:COLS, VIS:VIS, MARK:MARK, SEL:SEL, SELT:SELT, Y:Y, H:H, N:N, ROW:ROW, GAP:GAP, CW:CW, TC:TC, CH:CH, OFF:OFF, WARM:WARM, winv:winv, isMark:isMark, ribbons:ribbons, bars:bars, barsFor:barsFor, deviation:deviation };
})();
