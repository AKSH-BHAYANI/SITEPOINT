/**
 * Generates the 7-slide Hackathon Pitch Deck (.pptx) for SITEPOINT
 * matching the website's Obsidian & Amber design system.
 * Output: public/downloads/SITEPOINT_Hackathon_Pitch_Deck.pptx
 */

import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import PptxGenJS from 'pptxgenjs';
import QRCode from 'qrcode';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const ASSETS = path.join(__dirname, 'pitch-assets');
const OUT_DIR = path.join(ROOT, 'public', 'downloads');
const OUT_FILE = path.join(OUT_DIR, 'SITEPOINT_Hackathon_Pitch_Deck.pptx');

const LIVE_URL = 'https://ais-pre-ksj4kdkkzytoserdluqjn4-264842513555.asia-east1.run.app';
const DEMO_EMAIL = 'test@sitepoint.com';
const DEMO_PASS = 'test@1234';

// Obsidian & Amber Theme Palette (exact match to website)
const C = {
  bg: '09090B',
  surface: '111116',
  surfaceAlt: '16161E',
  surfaceAmber: '18120F',
  border: '262632',
  borderAmber: '7C3512',
  amber: 'F97316',
  amberLight: 'FB923C',
  amberPale: 'FDBA74',
  white: 'FFFFFF',
  text: 'E4E4E7',
  muted: 'A1A1AA',
  subtle: '71717A',
  green: '4ADE80',
  greenBg: '0F1F16',
  red: 'F87171',
};

const FONT = 'Calibri';
const MONO = 'Consolas';

function asset(name: string): string {
  return path.join(ASSETS, name);
}

function addTopBar(slide: PptxGenJS.Slide, eyebrow: string, slideNum: string) {
  // Razor-thin amber accent line across top edge
  slide.addShape('rect', {
    x: 0,
    y: 0,
    w: 13.333,
    h: 0.045,
    fill: { color: C.amber },
    line: { color: C.amber, width: 0 },
  });

  // Small SP emblem + brand mark
  slide.addImage({
    path: path.join(ROOT, 'public', 'assets', 'logos', 'sitepoint-circular.png'),
    x: 0.65,
    y: 0.34,
    w: 0.38,
    h: 0.38,
  });

  slide.addText('SITEPOINT', {
    x: 1.12,
    y: 0.36,
    w: 1.8,
    h: 0.34,
    fontFace: FONT,
    fontSize: 12,
    bold: true,
    color: C.white,
    charSpacing: 2.2,
    valign: 'middle',
  });

  // Section eyebrow pill text on right
  slide.addText(`${eyebrow}   ·   ${slideNum} / 07`, {
    x: 8.6,
    y: 0.36,
    w: 4.08,
    h: 0.34,
    fontFace: MONO,
    fontSize: 9.5,
    color: C.amberLight,
    align: 'right',
    valign: 'middle',
  });

  // Subtle horizontal divider rule
  slide.addShape('rect', {
    x: 0.65,
    y: 0.86,
    w: 12.033,
    h: 0.012,
    fill: { color: C.border },
    line: { color: C.border, width: 0 },
  });
}

function addFooter(slide: PptxGenJS.Slide, leftText = 'SITEPOINT — Multi-Site Construction Operations Platform') {
  slide.addShape('rect', {
    x: 0.65,
    y: 6.95,
    w: 12.033,
    h: 0.01,
    fill: { color: '1C1C24' },
    line: { color: '1C1C24', width: 0 },
  });

  slide.addText(leftText, {
    x: 0.65,
    y: 7.03,
    w: 7.8,
    h: 0.3,
    fontFace: FONT,
    fontSize: 8.5,
    color: C.subtle,
  });

  slide.addText('Hackathon Pitch Deck  ·  2026', {
    x: 9.5,
    y: 7.03,
    w: 3.18,
    h: 0.3,
    fontFace: MONO,
    fontSize: 8.5,
    color: C.subtle,
    align: 'right',
  });
}

async function generate() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const qrPath = path.join(ASSETS, 'live_qr.png');
  await QRCode.toFile(qrPath, LIVE_URL, {
    width: 600,
    margin: 2,
    color: { dark: '#09090B', light: '#FFFFFF' },
  });

  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5 in
  pptx.author = 'SITEPOINT Team';
  pptx.title = 'SITEPOINT — Hackathon Pitch Deck';
  pptx.subject = 'Multi-Site Construction Operations Platform';
  pptx.theme = { headFontFace: FONT, bodyFontFace: FONT };

  // =========================================================================
  // SLIDE 1: COVER / HERO
  // =========================================================================
  {
    const s = pptx.addSlide();
    s.background = { color: C.bg };
    s.addImage({ path: asset('slide1_hero_bg.jpg'), x: 0, y: 0, w: 13.333, h: 7.5 });

    // Top razor-thin amber steel edge
    s.addShape('rect', {
      x: 0,
      y: 0,
      w: 13.333,
      h: 0.06,
      fill: { color: C.amber },
      line: { color: C.amber, width: 0 },
    });

    // Brand emblem + wordmark
    s.addImage({
      path: path.join(ROOT, 'public', 'assets', 'logos', 'sitepoint-circular.png'),
      x: 0.8,
      y: 0.72,
      w: 0.78,
      h: 0.78,
    });
    s.addText('SITEPOINT', {
      x: 1.72,
      y: 0.78,
      w: 3.5,
      h: 0.42,
      fontFace: FONT,
      fontSize: 22,
      bold: true,
      color: C.white,
      charSpacing: 3.5,
    });
    s.addText('CONSTRUCTION OPERATIONS OS', {
      x: 1.74,
      y: 1.18,
      w: 4.0,
      h: 0.28,
      fontFace: MONO,
      fontSize: 9,
      color: C.amberLight,
      charSpacing: 1.8,
    });

    // Hero Headline
    s.addText('Run Every Site.', {
      x: 0.8,
      y: 2.35,
      w: 7.8,
      h: 1.0,
      fontFace: FONT,
      fontSize: 54,
      bold: true,
      color: C.white,
    });
    s.addText('Zero Guesswork.', {
      x: 0.8,
      y: 3.22,
      w: 7.8,
      h: 1.05,
      fontFace: FONT,
      fontSize: 54,
      bold: true,
      color: C.amber,
    });

    // Subtitle
    s.addText(
      'One workspace built for multi-site construction teams —\nprojects, stock ledgers, crew roll calls, equipment fleets, and verified daily reports.',
      {
        x: 0.82,
        y: 4.38,
        w: 6.8,
        h: 0.9,
        fontFace: FONT,
        fontSize: 16,
        color: C.text,
        lineSpacingMultiple: 1.32,
      }
    );

    // 3 quiet stat anchors at bottom left
    const stats = [
      { v: '4 Roles', l: 'Boss · PM · Site Eng · Admin' },
      { v: '6 Modules', l: 'Sites, stock, crew & gear' },
      { v: '316 / 316', l: 'Automated tests passing' },
    ];
    s.addShape('rect', {
      x: 0.8,
      y: 5.75,
      w: 6.8,
      h: 0.015,
      fill: { color: '3F3F46' },
      line: { color: '3F3F46', width: 0 },
    });
    stats.forEach((st, i) => {
      const bx = 0.8 + i * 2.32;
      s.addText(st.v, {
        x: bx,
        y: 5.9,
        w: 2.15,
        h: 0.36,
        fontFace: FONT,
        fontSize: 17,
        bold: true,
        color: i === 2 ? C.amberLight : C.white,
      });
      s.addText(st.l, {
        x: bx,
        y: 6.26,
        w: 2.2,
        h: 0.3,
        fontFace: FONT,
        fontSize: 10,
        color: C.muted,
      });
    });

    // Small bottom-right badge text
    s.addText('HACKATHON PITCH DECK  ·  LIVE DEMO INCLUDED', {
      x: 7.9,
      y: 6.88,
      w: 4.75,
      h: 0.3,
      fontFace: MONO,
      fontSize: 8.8,
      color: C.amberPale,
      align: 'right',
    });

    s.addNotes(
      'OPENING HOOK (20 sec): Ask judges — how do most construction companies track a multi-crore jobsite right now? WhatsApp chats, random Excel sheets, and midnight phone calls. SITEPOINT replaces that chaos with one fast, role-based workspace built for real jobsites — and it is completely live and testable today.'
    );
  }

  // =========================================================================
  // SLIDE 2: THE PROBLEM
  // =========================================================================
  {
    const s = pptx.addSlide();
    s.background = { color: C.bg };
    s.addImage({ path: asset('slide_grid_bg.jpg'), x: 0, y: 0, w: 13.333, h: 7.5 });
    addTopBar(s, 'THE PROBLEM', '02');

    s.addText('WHY JOBSITES LOSE TIME & MONEY', {
      x: 0.65,
      y: 1.15,
      w: 8,
      h: 0.28,
      fontFace: MONO,
      fontSize: 10,
      bold: true,
      color: C.amberLight,
      charSpacing: 1.6,
    });
    s.addText('Construction still runs on five disconnected apps —\nand late-night phone calls.', {
      x: 0.65,
      y: 1.48,
      w: 11.4,
      h: 1.1,
      fontFace: FONT,
      fontSize: 33,
      bold: true,
      color: C.white,
      lineSpacingMultiple: 1.12,
    });

    const pains = [
      {
        num: '01',
        title: 'WhatsApp Update Chaos',
        desc: 'Daily progress notes, site photos, and blocked-work alerts get buried inside busy group threads within hours.',
        tag: 'LOST CONTEXT',
      },
      {
        num: '02',
        title: 'Spreadsheet Blind Spots',
        desc: 'Cement, steel, and aggregates tracked in separate files mean nobody trusts the real balance until a site runs dry.',
        tag: 'STOCK WASTE',
      },
      {
        num: '03',
        title: 'Paper Roll Calls',
        desc: 'Attendance sheets are re-typed days later, delaying headcount checks and hiding trade shortages or anomalies.',
        tag: 'DELAYED PAYROLL',
      },
      {
        num: '04',
        title: 'Missing Equipment History',
        desc: 'Cranes, lifts, and mixers move across jobsites without a shared ledger for transfers, downtime, or service dates.',
        tag: 'IDLE FLEET',
      },
    ];

    pains.forEach((p, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 0.65 + col * 6.18;
      const y = 2.86 + row * 1.62;

      s.addShape('roundRect', {
        x,
        y,
        w: 5.86,
        h: 1.4,
        rectRadius: 0.1,
        fill: { color: C.surface },
        line: { color: C.border, width: 1 },
      });
      // Left amber steel strip
      s.addShape('rect', {
        x: x + 0.02,
        y: y + 0.22,
        w: 0.055,
        h: 0.96,
        fill: { color: C.amber },
        line: { color: C.amber, width: 0 },
      });
      s.addText(p.num, {
        x: x + 0.28,
        y: y + 0.22,
        w: 0.7,
        h: 0.42,
        fontFace: MONO,
        fontSize: 20,
        bold: true,
        color: C.amberLight,
      });
      s.addText(p.tag, {
        x: x + 4.05,
        y: y + 0.28,
        w: 1.55,
        h: 0.24,
        fontFace: MONO,
        fontSize: 8.5,
        color: C.subtle,
        align: 'right',
      });
      s.addText(p.title, {
        x: x + 1.02,
        y: y + 0.24,
        w: 3.1,
        h: 0.34,
        fontFace: FONT,
        fontSize: 16,
        bold: true,
        color: C.white,
      });
      s.addText(p.desc, {
        x: x + 1.02,
        y: y + 0.62,
        w: 4.55,
        h: 0.62,
        fontFace: FONT,
        fontSize: 11.5,
        color: C.muted,
        lineSpacingMultiple: 1.24,
      });
    });

    // Bottom punchline banner
    s.addShape('roundRect', {
      x: 0.65,
      y: 6.14,
      w: 12.033,
      h: 0.58,
      rectRadius: 0.08,
      fill: { color: C.surfaceAmber },
      line: { color: C.borderAmber, width: 1 },
    });
    s.addText('REAL IMPACT:', {
      x: 0.92,
      y: 6.26,
      w: 1.5,
      h: 0.34,
      fontFace: MONO,
      fontSize: 10,
      bold: true,
      color: C.amberLight,
      valign: 'middle',
    });
    s.addText(
      'Work stalls waiting for approvals, materials vanish between sites, and owners stay blind until problems get expensive.',
      {
        x: 2.38,
        y: 6.26,
        w: 10.0,
        h: 0.34,
        fontFace: FONT,
        fontSize: 12.5,
        color: C.white,
        valign: 'middle',
      }
    );

    addFooter(s);
    s.addNotes(
      'PROBLEM (30 sec): Highlight that most builders do NOT fail from bad concrete — they lose margin from coordination lag. Updates live in chat, stock lives in Excel, attendance on paper. By the time the boss finds out a site is short on steel or behind on tasks, the day is already lost.'
    );
  }

  // =========================================================================
  // SLIDE 3: THE SOLUTION
  // =========================================================================
  {
    const s = pptx.addSlide();
    s.background = { color: C.bg };
    s.addImage({ path: asset('slide_grid_bg.jpg'), x: 0, y: 0, w: 13.333, h: 7.5 });
    addTopBar(s, 'THE SOLUTION', '03');

    s.addText('ONE OPERATIONAL PLATFORM', {
      x: 0.65,
      y: 1.15,
      w: 6.0,
      h: 0.28,
      fontFace: MONO,
      fontSize: 10,
      bold: true,
      color: C.amberLight,
      charSpacing: 1.6,
    });
    s.addText('One system from\ngroundbreaking to handover.', {
      x: 0.65,
      y: 1.48,
      w: 5.5,
      h: 1.15,
      fontFace: FONT,
      fontSize: 32,
      bold: true,
      color: C.white,
      lineSpacingMultiple: 1.12,
    });

    s.addText(
      'SITEPOINT unifies daily field work and executive oversight in one fast, role-scoped workspace — built for both building sites and infrastructure projects.',
      {
        x: 0.65,
        y: 2.74,
        w: 5.3,
        h: 0.85,
        fontFace: FONT,
        fontSize: 12.8,
        color: C.muted,
        lineSpacingMultiple: 1.32,
      }
    );

    const shifts = [
      { before: 'Scattered chat photos', after: 'Verified daily reports with private photo proof' },
      { before: 'Guessing stock balances', after: 'Idempotent stock ledger & inter-site transfers' },
      { before: 'Delayed paper roll calls', after: 'Live trade rosters & attendance anomaly alerts' },
      { before: 'Lost maintenance records', after: 'Central equipment register & service logs' },
    ];

    shifts.forEach((sh, i) => {
      const y = 3.8 + i * 0.72;
      s.addShape('roundRect', {
        x: 0.65,
        y,
        w: 5.45,
        h: 0.56,
        rectRadius: 0.08,
        fill: { color: C.surface },
        line: { color: C.border, width: 0.9 },
      });
      s.addText('✕  ' + sh.before, {
        x: 0.82,
        y: y + 0.12,
        w: 2.05,
        h: 0.32,
        fontFace: FONT,
        fontSize: 9.8,
        color: C.subtle,
        valign: 'middle',
      });
      s.addText('→', {
        x: 2.72,
        y: y + 0.12,
        w: 0.3,
        h: 0.32,
        fontFace: FONT,
        fontSize: 12,
        bold: true,
        color: C.amber,
        align: 'center',
        valign: 'middle',
      });
      s.addText(sh.after, {
        x: 3.04,
        y: y + 0.1,
        w: 2.94,
        h: 0.36,
        fontFace: FONT,
        fontSize: 10.2,
        bold: true,
        color: C.white,
        valign: 'middle',
      });
    });

    // Right: real Boss Dashboard Preview inside obsidian bezel
    s.addShape('roundRect', {
      x: 6.45,
      y: 1.38,
      w: 6.23,
      h: 4.55,
      rectRadius: 0.14,
      fill: { color: C.surface },
      line: { color: C.borderAmber, width: 1.4 },
    });
    // Window chrome dots
    s.addShape('ellipse', { x: 6.68, y: 1.56, w: 0.11, h: 0.11, fill: { color: '3F3F46' }, line: { width: 0 } });
    s.addShape('ellipse', { x: 6.86, y: 1.56, w: 0.11, h: 0.11, fill: { color: '3F3F46' }, line: { width: 0 } });
    s.addShape('ellipse', { x: 7.04, y: 1.56, w: 0.11, h: 0.11, fill: { color: C.amber }, line: { width: 0 } });
    s.addText('app.sitepoint / executive-overview', {
      x: 7.3,
      y: 1.49,
      w: 4.0,
      h: 0.25,
      fontFace: MONO,
      fontSize: 8.5,
      color: C.muted,
    });
    s.addImage({
      path: asset('boss_16x9.jpg'),
      x: 6.59,
      y: 1.84,
      w: 5.95,
      h: 3.35,
    });
    s.addText('Live multi-site KPIs, task completion analytics, stock alerts & approval queues in one view.', {
      x: 6.66,
      y: 5.34,
      w: 5.8,
      h: 0.44,
      fontFace: FONT,
      fontSize: 10.5,
      color: C.text,
      valign: 'middle',
    });

    // Bottom highlight pill strip under preview
    const badges = ['Multi-Site Ready', 'Audit-Logged', 'Direct Contact Mail', 'Mobile Responsive'];
    badges.forEach((b, i) => {
      s.addShape('roundRect', {
        x: 6.45 + i * 1.59,
        y: 6.1,
        w: 1.46,
        h: 0.36,
        rectRadius: 0.06,
        fill: { color: C.surfaceAmber },
        line: { color: C.borderAmber, width: 0.75 },
      });
      s.addText(b, {
        x: 6.45 + i * 1.59,
        y: 6.1,
        w: 1.46,
        h: 0.36,
        fontFace: FONT,
        fontSize: 8.8,
        bold: true,
        color: C.amberPale,
        align: 'center',
        valign: 'middle',
      });
    });

    addFooter(s);
    s.addNotes(
      'SOLUTION (35 sec): Walk through how every single pain point turns into a structured, live workflow inside SITEPOINT. Point to the actual executive dashboard screenshot on the right — live KPIs, site filters, approvals, and zero spreadsheets.'
    );
  }

  // =========================================================================
  // SLIDE 4: 6 CORE MODULES
  // =========================================================================
  {
    const s = pptx.addSlide();
    s.background = { color: C.bg };
    s.addImage({ path: asset('slide_grid_bg.jpg'), x: 0, y: 0, w: 13.333, h: 7.5 });
    addTopBar(s, 'CORE MODULES', '04');

    s.addText('SIX INTEGRATED MODULES', {
      x: 0.65,
      y: 1.12,
      w: 6,
      h: 0.28,
      fontFace: MONO,
      fontSize: 10,
      bold: true,
      color: C.amberLight,
      charSpacing: 1.6,
    });
    s.addText('Everything happening on site, connected by default.', {
      x: 0.65,
      y: 1.42,
      w: 11.8,
      h: 0.6,
      fontFace: FONT,
      fontSize: 30,
      bold: true,
      color: C.white,
    });

    const modules = [
      {
        n: '01',
        k: 'MATERIALS & LOGISTICS',
        t: 'Inventory Management',
        d: 'Catalog items, site stock balances, receiving logs, daily usage, requests, and multi-truck inter-site transfers.',
      },
      {
        n: '02',
        k: 'VERIFIED EVIDENCE',
        t: 'Daily Site Reports',
        d: 'Structured progress reports with shift notes, weather conditions, and private photo proof tied to every project.',
      },
      {
        n: '03',
        k: 'FLEET & SERVICE',
        t: 'Equipment Tracking',
        d: 'Live equipment register, movement history between sites, breakdown alerts, and timestamped maintenance logs.',
      },
      {
        n: '04',
        k: 'MULTI-SITE EXECUTION',
        t: 'Projects & Tasks',
        d: 'Create sites, assign tasks to PMs & site engineers, track atomic status transitions, and monitor completion.',
      },
      {
        n: '05',
        k: 'ROSTER & ROLL CALL',
        t: 'Workforce Management',
        d: 'Separate craft worker directories from daily roll-call attendance with trade distribution & anomaly flags.',
      },
      {
        n: '06',
        k: 'CONTROLS & ALERTS',
        t: 'Issues & Approvals',
        d: 'Surface low stock, blocked tasks, and equipment breakdowns fast with persistent notifications and audit history.',
      },
    ];

    modules.forEach((m, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const x = 0.65 + col * 4.11;
      const y = 2.18 + row * 1.56;

      s.addShape('roundRect', {
        x,
        y,
        w: 3.82,
        h: 1.38,
        rectRadius: 0.1,
        fill: { color: C.surface },
        line: { color: C.border, width: 1 },
      });
      s.addShape('rect', {
        x: x + 0.2,
        y,
        w: 0.9,
        h: 0.035,
        fill: { color: C.amber },
        line: { color: C.amber, width: 0 },
      });
      s.addText(m.n, {
        x: x + 3.05,
        y: y + 0.12,
        w: 0.56,
        h: 0.3,
        fontFace: MONO,
        fontSize: 13,
        bold: true,
        color: C.amberLight,
        align: 'right',
      });
      s.addText(m.k, {
        x: x + 0.2,
        y: y + 0.16,
        w: 2.7,
        h: 0.22,
        fontFace: MONO,
        fontSize: 8.2,
        color: C.amberPale,
      });
      s.addText(m.t, {
        x: x + 0.2,
        y: y + 0.4,
        w: 3.4,
        h: 0.32,
        fontFace: FONT,
        fontSize: 15,
        bold: true,
        color: C.white,
      });
      s.addText(m.d, {
        x: x + 0.2,
        y: y + 0.74,
        w: 3.42,
        h: 0.54,
        fontFace: FONT,
        fontSize: 9.8,
        color: C.muted,
        lineSpacingMultiple: 1.22,
      });
    });

    // Bottom 3-photo field strip showcasing real construction visuals
    const strip = [
      { img: 'strip_report.jpg', label: 'Daily Field Reporting' },
      { img: 'strip_logistics.jpg', label: 'Material Yard & Transfers' },
      { img: 'strip_fleet.jpg', label: 'Heavy Equipment Fleet' },
    ];
    strip.forEach((st, i) => {
      const x = 0.65 + i * 4.11;
      const y = 5.36;
      s.addShape('roundRect', {
        x,
        y,
        w: 3.82,
        h: 1.4,
        rectRadius: 0.1,
        fill: { color: C.surface },
        line: { color: C.border, width: 1 },
      });
      s.addImage({ path: asset(st.img), x: x + 0.05, y: y + 0.05, w: 3.72, h: 1.02 });
      s.addText(st.label, {
        x: x + 0.14,
        y: y + 1.09,
        w: 3.55,
        h: 0.25,
        fontFace: MONO,
        fontSize: 8.8,
        color: C.amberPale,
      });
    });

    addFooter(s);
    s.addNotes(
      'MODULES (40 sec): Highlight that these are NOT mockups — every single one of these 6 modules is fully wired to live PostgreSQL schemas and Express APIs. Emphasize multi-truck logistics transfers, private photo evidence, and strict audit logging.'
    );
  }

  // =========================================================================
  // SLIDE 5: 4-ROLE ACCESS & WORKSPACES
  // =========================================================================
  {
    const s = pptx.addSlide();
    s.background = { color: C.bg };
    s.addImage({ path: asset('slide_grid_bg.jpg'), x: 0, y: 0, w: 13.333, h: 7.5 });
    addTopBar(s, 'ROLE-BASED WORKSPACES', '05');

    s.addText('TAILORED TO EVERY ROLE', {
      x: 0.65,
      y: 1.12,
      w: 6,
      h: 0.28,
      fontFace: MONO,
      fontSize: 10,
      bold: true,
      color: C.amberLight,
      charSpacing: 1.6,
    });
    s.addText('Every person sees what matters to their job — nothing more.', {
      x: 0.65,
      y: 1.42,
      w: 12,
      h: 0.58,
      fontFace: FONT,
      fontSize: 29,
      bold: true,
      color: C.white,
    });

    const roles = [
      {
        img: 'boss_16x9.jpg',
        eyebrow: 'EXECUTIVE OVERSIGHT',
        title: 'Company Boss',
        points: ['Portfolio KPIs across all sites', 'Approve transfers & access requests', 'Audit logs & team invitations'],
      },
      {
        img: 'pm_16x9.jpg',
        eyebrow: 'SITE COORDINATION',
        title: 'Project Manager',
        points: ['Assign tasks & track deadlines', 'Manage material stock & dispatches', 'Review daily reports & crew stats'],
      },
      {
        img: 'se_16x9.jpg',
        eyebrow: 'FIELD EXECUTION',
        title: 'Site Engineer',
        points: ['Fast daily reports & photo upload', 'Quick trade roll-call attendance', 'Log deliveries & flag breakdowns'],
      },
    ];

    roles.forEach((r, i) => {
      const x = 0.65 + i * 4.11;
      const y = 2.18;
      s.addShape('roundRect', {
        x,
        y,
        w: 3.82,
        h: 3.74,
        rectRadius: 0.12,
        fill: { color: C.surface },
        line: { color: i === 0 ? C.borderAmber : C.border, width: i === 0 ? 1.3 : 1 },
      });
      s.addImage({ path: asset(r.img), x: x + 0.08, y: y + 0.08, w: 3.66, h: 2.06 });
      s.addText(r.eyebrow, {
        x: x + 0.22,
        y: y + 2.26,
        w: 3.4,
        h: 0.22,
        fontFace: MONO,
        fontSize: 8.5,
        color: C.amberLight,
      });
      s.addText(r.title, {
        x: x + 0.22,
        y: y + 2.48,
        w: 3.4,
        h: 0.34,
        fontFace: FONT,
        fontSize: 17,
        bold: true,
        color: C.white,
      });
      r.points.forEach((pt, pi) => {
        s.addText(`•  ${pt}`, {
          x: x + 0.22,
          y: y + 2.88 + pi * 0.25,
          w: 3.4,
          h: 0.24,
          fontFace: FONT,
          fontSize: 9.8,
          color: C.text,
        });
      });
    });

    // Bottom 4th-role bar: Isolated Super Admin Console
    s.addShape('roundRect', {
      x: 0.65,
      y: 6.1,
      w: 12.033,
      h: 0.66,
      rectRadius: 0.1,
      fill: { color: C.surfaceAmber },
      line: { color: C.borderAmber, width: 1.1 },
    });
    s.addText('4TH ROLE  ·  ISOLATED SUPER ADMIN CONSOLE', {
      x: 0.92,
      y: 6.21,
      w: 4.3,
      h: 0.44,
      fontFace: MONO,
      fontSize: 9.5,
      bold: true,
      color: C.amberLight,
      valign: 'middle',
    });
    s.addText(
      'Approval-based company onboarding · Single-use 72h setup tokens · Strict cross-tenant isolation enforced on every API route & DB query.',
      {
        x: 5.0,
        y: 6.21,
        w: 7.45,
        h: 0.44,
        fontFace: FONT,
        fontSize: 10.6,
        color: C.white,
        valign: 'middle',
      }
    );

    addFooter(s);
    s.addNotes(
      'ROLES & MULTI-TENANCY (30 sec): Explain true B2B SaaS isolation. An engineer assigned to Site A cannot view Site B. Company X can never access Company Y. New companies apply and get approved by the isolated Super Admin console using single-use 72-hour onboarding tokens.'
    );
  }

  // =========================================================================
  // SLIDE 6: TECH STACK, ARCHITECTURE & ENGINEERING DEPTH
  // =========================================================================
  {
    const s = pptx.addSlide();
    s.background = { color: C.bg };
    s.addImage({ path: asset('slide_grid_bg.jpg'), x: 0, y: 0, w: 13.333, h: 7.5 });
    addTopBar(s, 'ARCHITECTURE & SECURITY', '06');

    s.addText('PRODUCTION-GRADE ENGINEERING', {
      x: 0.65,
      y: 1.12,
      w: 6,
      h: 0.28,
      fontFace: MONO,
      fontSize: 10,
      bold: true,
      color: C.amberLight,
      charSpacing: 1.6,
    });
    s.addText('Not a hackathon prototype. Built to ship safely.', {
      x: 0.65,
      y: 1.42,
      w: 11.8,
      h: 0.56,
      fontFace: FONT,
      fontSize: 30,
      bold: true,
      color: C.white,
    });

    // 4 Hero Metric Tiles
    const metrics = [
      { v: '316 / 316', l: 'Automated Tests Passing', s: '24 test suites · 0 failures' },
      { v: '18 SQL', l: 'Database Migrations', s: '8,710 lines · RLS + RPCs' },
      { v: '16 Suites', l: 'Modular API Routes', s: 'Strict RBAC & validation' },
      { v: '0 Leaks', l: 'Server-Only Secrets', s: 'Rate-limited & fail-closed' },
    ];
    metrics.forEach((m, i) => {
      const x = 0.65 + i * 3.07;
      s.addShape('roundRect', {
        x,
        y: 2.18,
        w: 2.82,
        h: 1.24,
        rectRadius: 0.1,
        fill: { color: i === 0 ? C.surfaceAmber : C.surface },
        line: { color: i === 0 ? C.amber : C.border, width: i === 0 ? 1.3 : 1 },
      });
      s.addText(m.v, {
        x: x + 0.22,
        y: 2.34,
        w: 2.4,
        h: 0.48,
        fontFace: FONT,
        fontSize: 24,
        bold: true,
        color: i === 0 ? C.amberPale : C.white,
      });
      s.addText(m.l, {
        x: x + 0.22,
        y: 2.84,
        w: 2.4,
        h: 0.26,
        fontFace: FONT,
        fontSize: 10.5,
        bold: true,
        color: C.text,
      });
      s.addText(m.s, {
        x: x + 0.22,
        y: 3.08,
        w: 2.4,
        h: 0.22,
        fontFace: MONO,
        fontSize: 8.2,
        color: C.subtle,
      });
    });

    // Bottom Left Card: Full-Stack Tech
    s.addShape('roundRect', {
      x: 0.65,
      y: 3.68,
      w: 5.86,
      h: 3.05,
      rectRadius: 0.12,
      fill: { color: C.surface },
      line: { color: C.border, width: 1 },
    });
    s.addText('TECH STACK', {
      x: 0.92,
      y: 3.88,
      w: 4.0,
      h: 0.24,
      fontFace: MONO,
      fontSize: 9.5,
      bold: true,
      color: C.amberLight,
    });
    const stackRows = [
      ['Frontend', 'React 19 · TypeScript · Vite 8 · Tailwind CSS v4'],
      ['3D & Motion', 'Three.js interactive tower + Motion scroll stages'],
      ['Backend API', 'Node.js · Express (`server.ts`) · Zod-grade checks'],
      ['Database', 'Supabase PostgreSQL · RLS · Atomic RPCs'],
      ['Direct Mail', 'Server-side Nodemailer SMTP & Resend HTTPS'],
      ['Deployment', 'Cloud Run · Render Blueprint · Cloudflare parity'],
    ];
    stackRows.forEach(([k, v], i) => {
      const ry = 4.24 + i * 0.39;
      s.addText(k, {
        x: 0.92,
        y: ry,
        w: 1.4,
        h: 0.3,
        fontFace: MONO,
        fontSize: 9.2,
        bold: true,
        color: C.amberPale,
        valign: 'middle',
      });
      s.addText(v, {
        x: 2.38,
        y: ry,
        w: 3.9,
        h: 0.3,
        fontFace: FONT,
        fontSize: 10.6,
        color: C.text,
        valign: 'middle',
      });
      if (i < stackRows.length - 1) {
        s.addShape('rect', {
          x: 0.92,
          y: ry + 0.33,
          w: 5.3,
          h: 0.008,
          fill: { color: '1F1F28' },
          line: { width: 0 },
        });
      }
    });

    // Bottom Right Card: Hardened Safeguards
    s.addShape('roundRect', {
      x: 6.82,
      y: 3.68,
      w: 5.86,
      h: 3.05,
      rectRadius: 0.12,
      fill: { color: C.surface },
      line: { color: C.border, width: 1 },
    });
    s.addText('ENGINEERING & SECURITY HIGHLIGHTS', {
      x: 7.09,
      y: 3.88,
      w: 4.8,
      h: 0.24,
      fontFace: MONO,
      fontSize: 9.5,
      bold: true,
      color: C.amberLight,
    });
    const safeguards = [
      'Atomic RPC task transitions prevent partial / split writes',
      'Optimistic concurrency guards block stale edits (409 Conflict)',
      'Idempotent stock ledger stops duplicate receipt/usage math',
      'Fail-closed 403/404 isolation across sites & companies (IDOR-safe)',
      'Sliding-window rate limits + bot honeypot + HTML escaping',
      'Append-only audit trail for every security & status change',
    ];
    safeguards.forEach((sg, i) => {
      const ry = 4.26 + i * 0.39;
      s.addShape('roundRect', {
        x: 7.09,
        y: ry + 0.05,
        w: 0.2,
        h: 0.2,
        rectRadius: 0.04,
        fill: { color: C.amber },
        line: { width: 0 },
      });
      s.addText('✓', {
        x: 7.09,
        y: ry + 0.04,
        w: 0.2,
        h: 0.2,
        fontFace: FONT,
        fontSize: 8.5,
        bold: true,
        color: C.bg,
        align: 'center',
        valign: 'middle',
      });
      s.addText(sg, {
        x: 7.4,
        y: ry,
        w: 5.05,
        h: 0.3,
        fontFace: FONT,
        fontSize: 10.6,
        color: C.text,
        valign: 'middle',
      });
    });

    addFooter(s);
    s.addNotes(
      'TECHNICAL DEPTH (35 sec): This wins technical judging points. Mention 316 passing tests across 24 suites, 18 SQL migrations totaling 8,710 lines, atomic RPC task transitions, optimistic concurrency protection against race conditions, idempotent stock math, and strict cross-tenant isolation.'
    );
  }

  // =========================================================================
  // SLIDE 7: LIVE DEMO & JUDGE ACCESS CREDENTIALS + QR CODE
  // =========================================================================
  {
    const s = pptx.addSlide();
    s.background = { color: C.bg };
    s.addImage({ path: asset('slide7_bg.jpg'), x: 0, y: 0, w: 13.333, h: 7.5 });
    addTopBar(s, 'LIVE DEMO & JUDGE ACCESS', '07');

    s.addText('TRY IT RIGHT NOW', {
      x: 0.65,
      y: 1.15,
      w: 6,
      h: 0.28,
      fontFace: MONO,
      fontSize: 10,
      bold: true,
      color: C.amberLight,
      charSpacing: 1.6,
    });
    s.addText("Don't just read the slides.\nExplore the live site.", {
      x: 0.65,
      y: 1.48,
      w: 7.8,
      h: 1.15,
      fontFace: FONT,
      fontSize: 36,
      bold: true,
      color: C.white,
      lineSpacingMultiple: 1.08,
    });

    // Left Hero Card: Judge Access Credentials
    s.addShape('roundRect', {
      x: 0.65,
      y: 2.9,
      w: 7.65,
      h: 3.12,
      rectRadius: 0.14,
      fill: { color: C.surface },
      line: { color: C.amber, width: 1.5 },
    });
    s.addShape('rect', {
      x: 0.65,
      y: 2.9,
      w: 7.65,
      h: 0.055,
      fill: { color: C.amber },
      line: { width: 0 },
    });

    s.addText('JUDGE DEMO ACCOUNT', {
      x: 0.96,
      y: 3.16,
      w: 4.5,
      h: 0.26,
      fontFace: MONO,
      fontSize: 10,
      bold: true,
      color: C.amberLight,
      charSpacing: 1.4,
    });

    // Live URL box
    s.addShape('roundRect', {
      x: 0.96,
      y: 3.52,
      w: 7.03,
      h: 0.62,
      rectRadius: 0.08,
      fill: { color: C.bg },
      line: { color: C.border, width: 1 },
    });
    s.addText('LIVE URL', {
      x: 1.14,
      y: 3.58,
      w: 1.2,
      h: 0.2,
      fontFace: MONO,
      fontSize: 7.8,
      color: C.subtle,
    });
    s.addText(LIVE_URL, {
      x: 1.14,
      y: 3.77,
      w: 6.7,
      h: 0.3,
      fontFace: MONO,
      fontSize: 9.6,
      color: C.amberPale,
      hyperlink: { url: LIVE_URL },
    });

    // Email + Password side-by-side boxes
    const creds = [
      { label: 'LOGIN ID / EMAIL', value: DEMO_EMAIL, x: 0.96 },
      { label: 'PASSWORD', value: DEMO_PASS, x: 4.58 },
    ];
    creds.forEach((cr) => {
      s.addShape('roundRect', {
        x: cr.x,
        y: 4.3,
        w: 3.41,
        h: 0.86,
        rectRadius: 0.08,
        fill: { color: C.surfaceAmber },
        line: { color: C.borderAmber, width: 1.1 },
      });
      s.addText(cr.label, {
        x: cr.x + 0.2,
        y: 4.41,
        w: 3.0,
        h: 0.2,
        fontFace: MONO,
        fontSize: 8,
        color: C.amberLight,
      });
      s.addText(cr.value, {
        x: cr.x + 0.2,
        y: 4.64,
        w: 3.05,
        h: 0.4,
        fontFace: MONO,
        fontSize: 16,
        bold: true,
        color: C.white,
      });
    });

    // Quick judge walkthrough strip
    s.addText(
      'Recommended tour:   1. Open Live URL  →  2. Click Sign In  →  3. Switch Sites  →  4. Test Tasks, Materials, Workforce & Equipment',
      {
        x: 0.96,
        y: 5.38,
        w: 7.05,
        h: 0.42,
        fontFace: FONT,
        fontSize: 10.2,
        color: C.muted,
        valign: 'middle',
      }
    );

    // Right Card: Scannable QR Code
    s.addShape('roundRect', {
      x: 8.68,
      y: 1.62,
      w: 4.0,
      h: 4.4,
      rectRadius: 0.14,
      fill: { color: C.surface },
      line: { color: C.borderAmber, width: 1.3 },
    });
    s.addText('SCAN TO OPEN SITE', {
      x: 8.68,
      y: 1.88,
      w: 4.0,
      h: 0.28,
      fontFace: MONO,
      fontSize: 10,
      bold: true,
      color: C.amberLight,
      align: 'center',
      charSpacing: 1.4,
    });
    // White frame around QR for effortless phone scanning
    s.addShape('roundRect', {
      x: 9.28,
      y: 2.3,
      w: 2.8,
      h: 2.8,
      rectRadius: 0.12,
      fill: { color: C.white },
      line: { color: C.amber, width: 2 },
    });
    s.addImage({
      path: qrPath,
      x: 9.4,
      y: 2.42,
      w: 2.56,
      h: 2.56,
    });
    s.addText('Works on desktop & mobile', {
      x: 8.68,
      y: 5.26,
      w: 4.0,
      h: 0.28,
      fontFace: FONT,
      fontSize: 11,
      bold: true,
      color: C.white,
      align: 'center',
    });
    s.addText('Point camera to launch SITEPOINT live', {
      x: 8.68,
      y: 5.54,
      w: 4.0,
      h: 0.26,
      fontFace: FONT,
      fontSize: 9.2,
      color: C.muted,
      align: 'center',
    });

    // Contact / Thank You strip
    s.addShape('roundRect', {
      x: 0.65,
      y: 6.24,
      w: 12.033,
      h: 0.54,
      rectRadius: 0.08,
      fill: { color: C.surfaceAlt },
      line: { color: C.border, width: 0.9 },
    });
    s.addText('DIRECT CONTACT:    akshbhayani23@gmail.com    ·    +91 9428801035', {
      x: 0.95,
      y: 6.32,
      w: 8.5,
      h: 0.36,
      fontFace: MONO,
      fontSize: 10.2,
      color: C.text,
      valign: 'middle',
    });
    s.addText('THANK YOU  ·  QUESTIONS?', {
      x: 9.2,
      y: 6.32,
      w: 3.2,
      h: 0.36,
      fontFace: MONO,
      fontSize: 10.2,
      bold: true,
      color: C.amberLight,
      align: 'right',
      valign: 'middle',
    });

    addFooter(s, 'SITEPOINT — Live Demo Ready · Judge Credentials Included');
    s.addNotes(
      'CLOSING (20 sec): Leave this slide on screen during Q&A so judges can scan the QR code or log in immediately with test@sitepoint.com / test@1234. Invite them to switch sites, test task transitions, and check Materials/Equipment live!'
    );
  }

  await pptx.writeFile({ fileName: OUT_FILE });
  const stat = fs.statSync(OUT_FILE);
  console.log(`SUCCESS: Generated ${OUT_FILE} (${Math.round(stat.size / 1024)} KB)`);
}

generate().catch((err) => {
  console.error('PPTX generation failed:', err);
  process.exit(1);
});
