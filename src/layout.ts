import { html, raw } from 'hono/html';
export function baseLayout(title: string, content: any, opts?: { darkHeader?: boolean }) {
  return html`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} — Opsfinitive</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap" rel="stylesheet">
  <style>
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; }
    body {
      font-family: 'IBM Plex Sans', system-ui, sans-serif;
      color: #0c0e12;
      min-height: 100vh;
      background: #eceef1;
    }
    ::selection { background: #FBC408; color: #0c0e12; }
    @keyframes kioskFade { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
    @keyframes kioskBlink { 0%, 49% { opacity: 1; } 50%, 100% { opacity: .16; } }
    .k-fade { animation: kioskFade .5s ease both; }
    .k-fade-fast { animation: kioskFade .35s ease both; }

    /* Typography */
    .font-space { font-family: 'Space Grotesk', system-ui, sans-serif; }
    .font-mono { font-family: 'IBM Plex Mono', monospace; }

    /* Buttons */
    .btn-primary {
      font-family: 'Space Grotesk', system-ui;
      font-weight: 600; font-size: 16px;
      color: #fff; background: #0c0e12;
      border: none; border-radius: 10px;
      padding: 15px 28px; cursor: pointer;
      display: inline-flex; align-items: center; gap: 10px;
      transition: transform .12s ease, background .15s ease;
    }
    .btn-primary:hover { background: #1a1d24; transform: translateY(-1px); }

    .btn-gold {
      font-family: 'Space Grotesk', system-ui;
      font-weight: 600; font-size: 15px;
      color: #0c0e12; background: #FBC408;
      border: none; border-radius: 10px;
      padding: 13px 22px; cursor: pointer; width: 100%;
    }
    .btn-gold:hover { background: #f2b100; }

    /* Option buttons */
    .opt-btn {
      display: flex; align-items: center; gap: 14px; width: 100%;
      background: #fff; border: 1.5px solid #e7e9ee;
      border-radius: 12px; padding: 15px 16px; cursor: pointer;
      text-align: left; transition: border-color .12s ease, background .12s ease;
      box-shadow: 0 1px 2px rgba(12,14,18,.03);
    }
    .opt-btn:hover { border-color: #d8c890; background: #fafbfd; }
    .opt-btn.selected { background: #FEF6D6; border-color: #FBC408; box-shadow: 0 2px 10px rgba(251,196,8,.22); }

    .opt-dot {
      width: 18px; height: 18px; border-radius: 50%; flex-shrink: 0;
      border: 2px solid #cdd2db; background: #fff;
      display: flex; align-items: center; justify-content: center;
    }
    .selected .opt-dot { border: 5px solid #FBC408; }

    /* Cards */
    .card {
      background: #fff; border: 1px solid #e7e9ee;
      border-radius: 16px; padding: 24px;
      box-shadow: 0 2px 16px rgba(12,14,18,.04);
    }
    .card-ops { border: 1.5px solid #FBC408; box-shadow: 0 2px 16px rgba(251,196,8,.18); }
    .card-dark {
      background: #0c0e12; border-radius: 16px;
      padding: 26px; box-shadow: 0 6px 24px rgba(12,14,18,.18);
    }

    /* Tags */
    .tag { font-family: 'IBM Plex Mono'; font-size: 11px; font-weight: 500; border-radius: 4px; padding: 3px 8px; letter-spacing: .03em; }
    .tag-gold { color: #8A6300; background: #FEF6D6; }
    .tag-green { color: #0e9f6e; background: #e7f7ef; }

    /* Scrollbar */
    .k-scroll::-webkit-scrollbar { width: 10px; height: 10px; }
    .k-scroll::-webkit-scrollbar-thumb { background: #cfd3da; border-radius: 10px; border: 3px solid transparent; background-clip: padding-box; }

    /* Input */
    .k-input {
      font-family: 'IBM Plex Sans'; font-size: 15px; color: #0c0e12;
      background: #f7f8fa; border: 1.5px solid #e7e9ee;
      border-radius: 9px; padding: 11px 13px; outline: none; width: 100%;
    }
    .k-input:focus { border-color: #FBC408; background: #fff; }

    /* Status badges */
    .status { font-family: 'IBM Plex Mono'; font-size: 10.5px; font-weight: 500; border-radius: 5px; padding: 4px 8px; white-space: nowrap; }
    .status-completed { color: #0e9f6e; background: #e7f7ef; }
    .status-in-progress { color: #8A6300; background: #FEF6D6; }
    .status-invited { color: #9aa0aa; background: #f1f2f5; }

    /* Progress bar */
    .progress-track { height: 5px; background: #e7e9ee; border-radius: 3px; overflow: hidden; }
    .progress-fill { height: 100%; background: linear-gradient(90deg, #FBC408, #E8920A); border-radius: 3px; transition: width .35s cubic-bezier(.4,0,.2,1); }

    /* Layer bar */
    .layer-bar { height: 6px; background: #eef0f3; border-radius: 3px; overflow: hidden; }
    .layer-fill { display: block; height: 100%; border-radius: 3px; }

    /* Table */
    .prospect-row {
      display: flex; align-items: center; gap: 14px; flex-wrap: wrap;
      padding: 14px 16px; background: transparent; border: none;
      border-bottom: 1px solid #ebedf1; text-decoration: none; color: inherit;
      border-radius: 8px; transition: background .12s ease; width: 100%;
    }
    .prospect-row:hover { background: #fff; }
    .prospect-row[data-clickable="false"]:hover { background: transparent; }

    /* Admin layout */
    .admin-wrap { display: flex; min-height: 100vh; }
    .admin-rail {
      background: #0c0e12; color: #fff; flex-shrink: 0; width: 232px;
      padding: 24px 16px; display: flex; flex-direction: column;
    }
    .admin-nav-btn {
      display: flex; align-items: center; gap: 9px; white-space: nowrap;
      font-family: 'IBM Plex Sans'; font-size: 13.5px; font-weight: 500;
      border: none; border-radius: 9px; padding: 10px 12px;
      cursor: pointer; text-align: left; text-decoration: none; width: 100%;
    }
    .admin-content { flex: 1; min-width: 0; background: #f5f6f8; max-height: 100vh; overflow-y: auto; }

    @media (max-width: 860px) {
      .admin-wrap { flex-direction: column; }
      .admin-rail {
        width: 100%; padding: 12px 16px;
        flex-direction: row; align-items: center; gap: 16px;
      }
      .admin-nav { flex-direction: row; gap: 4px; flex: 1; overflow-x: auto; }
      .admin-foot { display: none; }
      .admin-content { max-height: none; }
    }
  </style>
</head>
<body>
  ${content}
</body>
</html>`;
}

export function logoHeader(variant: 'light' | 'dark' = 'light', label: string = 'ASSESSMENT') {
  const invertFilter = variant === 'dark' ? 'filter: invert(1) brightness(2);' : '';
  const textColor = variant === 'dark' ? '#6b7280' : '#888f99';
  const borderColor = variant === 'dark' ? '#23262e' : '#d6d9e0';

  return html`<div style="display: flex; align-items: center; gap: 12px;">
    <img src="/assets/opsfinitive-logo.png" alt="opsfinitive" style="height: ${variant === 'dark' ? '20px' : '26px'}; width: auto; display: block; ${invertFilter}" />
    <span class="font-mono" style="font-size: 11px; color: ${textColor}; border-left: 1px solid ${borderColor}; padding-left: 10px; margin-left: 2px;">${label}</span>
  </div>`;
}

export function radarChart(scores: Record<string, { avg: number; tier: number }>, size: number, opts?: { noLabels?: boolean }) {
  const layers = [
    { id: 'itsm', code: 'ITSM' },
    { id: 'network_ops', code: 'NET' },
    { id: 'devsecops', code: 'DSO' },
    { id: 'app_delivery', code: 'APP' },
    { id: 'ai_agentic', code: 'AGT' },
    { id: 'ml_observability', code: 'OBS' },
  ];

  const cx = size / 2, cy = size / 2;
  const R = size * 0.36;
  const ang = (i: number) => (-90 + i * 60) * Math.PI / 180;
  const pt = (i: number, r: number): [number, number] => [
    cx + Math.cos(ang(i)) * r,
    cy + Math.sin(ang(i)) * r
  ];

  let svg = `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="overflow: visible;">`;

  // Rings
  for (let ring = 1; ring <= 5; ring++) {
    const pts = layers.map((_, i) => pt(i, R * ring / 5).map(n => n.toFixed(1)).join(',')).join(' ');
    svg += `<polygon points="${pts}" fill="none" stroke="${ring === 5 ? '#cfd4dd' : '#e3e6ec'}" stroke-width="1"/>`;
  }

  // Axes
  layers.forEach((_, i) => {
    const [x, y] = pt(i, R);
    svg += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="#e3e6ec" stroke-width="1"/>`;
  });

  // Data polygon
  const dataPts = layers.map((l, i) => {
    const sc = scores[l.id]?.avg || 0;
    return pt(i, R * sc / 5).map(n => n.toFixed(1)).join(',');
  }).join(' ');
  svg += `<polygon points="${dataPts}" fill="rgba(251,196,8,0.18)" stroke="#F2B100" stroke-width="2" stroke-linejoin="round"/>`;

  // Data dots
  layers.forEach((l, i) => {
    const sc = scores[l.id]?.avg || 0;
    const [x, y] = pt(i, R * sc / 5);
    svg += `<circle cx="${x}" cy="${y}" r="3.5" fill="#F2B100" stroke="#fff" stroke-width="1.5"/>`;
  });

  // Labels
  if (!opts?.noLabels) {
    layers.forEach((l, i) => {
      const [x, y] = pt(i, R + size * 0.085);
      const cosVal = Math.cos(ang(i));
      const anchor = Math.abs(cosVal) < 0.3 ? 'middle' : (cosVal > 0 ? 'start' : 'end');
      svg += `<text x="${x}" y="${y - 4}" text-anchor="${anchor}" font-family="IBM Plex Mono" font-size="${size * 0.036}" font-weight="500" fill="#0c0e12">${l.code}</text>`;
      svg += `<text x="${x}" y="${y + size * 0.04}" text-anchor="${anchor}" font-family="IBM Plex Sans" font-size="${size * 0.03}" fill="#9aa0aa">Tier ${scores[l.id]?.tier || '–'}</text>`;
    });
  }

  svg += '</svg>';
  return raw(svg);
}
