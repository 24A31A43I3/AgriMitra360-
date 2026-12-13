/* Small dependency-free SVG chart with axes and tooltips. */
window.AgriChart = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const el = (name, attrs = {}, text) => {
    const node = document.createElementNS(NS, name);
    Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const message = (box, text) => {
    const p = document.createElement('p');
    p.className = 'am-empty';
    p.textContent = text;
    box.replaceChildren(p);
  };

  /* series: [{ name, color, unit, points: [{ t, v }] }] ; type: 'line' | 'bar' */
  function draw(box, { series, type = 'line', range, yLabel }) {
    const clean = series.map((s) => ({ ...s, points: (s.points || []).filter((p) => Number.isFinite(p.v) && !Number.isNaN(Date.parse(p.t))) }));
    const all = clean.flatMap((s) => s.points);
    if (!all.length) return message(box, 'No history recorded for this period.');

    const W = Math.max(box.clientWidth || 600, 260), H = 240, L = 46, R = 12, T = 22, B = 40;
    const times = all.map((p) => Date.parse(p.t));
    let t0 = Math.min(...times), t1 = Math.max(...times);
    const pad = type === 'bar' ? Math.max((t1 - t0) / Math.max(all.length, 2), 36e5) : 0;
    t0 -= pad; t1 += pad;
    const max = Math.max(...all.map((p) => p.v), 1) * 1.15;
    const min = Math.min(0, ...all.map((p) => p.v));
    const x = (t) => L + ((Date.parse(t) - t0) / (t1 - t0 || 1)) * (W - L - R);
    const y = (v) => H - B - ((v - min) / (max - min || 1)) * (H - T - B);
    const fmt = (t) => new Date(t).toLocaleString([], range === 'today' ? { hour: 'numeric', minute: '2-digit' } : { day: 'numeric', month: 'short' });

    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', height: H, role: 'img', 'aria-label': `${yLabel} chart` });
    for (let i = 0; i <= 4; i += 1) {
      const v = min + ((max - min) * i) / 4;
      svg.append(el('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'am-grid' }),
        el('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, Math.abs(v) >= 10 ? Math.round(v) : v.toFixed(1)));
    }
    const ticks = W < 450 ? 3 : 5;
    for (let i = 0; i < ticks; i += 1) {
      const t = t0 + ((t1 - t0) * i) / (ticks - 1);
      svg.append(el('text', { x: L + ((W - L - R) * i) / (ticks - 1), y: H - 20, 'text-anchor': i === 0 ? 'start' : i === ticks - 1 ? 'end' : 'middle' }, fmt(t)));
    }
    svg.append(el('text', { x: 4, y: 11 }, yLabel), el('text', { x: W - R, y: H - 3, 'text-anchor': 'end' }, 'Time'));

    const tip = document.createElement('div');
    tip.className = 'am-tip';
    tip.hidden = true;
    const barW = Math.max(3, Math.min(28, ((W - L - R) / Math.max(clean[0].points.length, 1)) * 0.55));

    clean.forEach((s) => {
      if (type === 'line' && s.points.length > 1) {
        const d = s.points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`).join('');
        svg.append(el('path', { d, class: 'am-line', stroke: s.color, pathLength: 1 }));
      }
      s.points.forEach((p) => {
        const mark = type === 'bar'
          ? el('rect', { x: x(p.t) - barW / 2, y: y(p.v), width: barW, height: Math.max(H - B - y(p.v), 0), rx: 3, fill: s.color, class: 'am-bar' })
          : el('circle', { cx: x(p.t), cy: y(p.v), r: 3.5, fill: s.color });
        mark.setAttribute('tabindex', '0');
        const label = `${s.name}: ${p.v} ${s.unit} at ${new Date(p.t).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`;
        mark.setAttribute('aria-label', label);
        const show = () => {
          tip.textContent = label;
          tip.hidden = false;
          const scale = svg.clientWidth / W;
          tip.style.left = `${Math.min(Math.max(x(p.t) * scale, 90), svg.clientWidth - 90)}px`;
          tip.style.top = `${y(p.v) * scale - 8}px`;
        };
        ['pointerenter', 'focus', 'click'].forEach((ev) => mark.addEventListener(ev, show));
        ['pointerleave', 'blur'].forEach((ev) => mark.addEventListener(ev, () => { tip.hidden = true; }));
        svg.append(mark);
      });
    });

    const legend = document.createElement('p');
    legend.className = 'am-legend';
    clean.forEach((s) => {
      const item = document.createElement('span');
      item.style.setProperty('--c', s.color);
      item.textContent = `${s.name} (${s.unit})`;
      legend.append(item);
    });
    box.replaceChildren(svg, legend, tip);
  }
  return { draw, message };
})();
