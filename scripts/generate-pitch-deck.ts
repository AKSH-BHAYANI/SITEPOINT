/**
 * SITEPOINT — Official Hackathon Pitch Deck Generator (.pptx)
 * Generates a studio-grade, theme-synced 7-slide widescreen presentation at:
 *   public/downloads/SITEPOINT-Pitch-Deck.pptx
 *
 * Theme synced 1:1 with the SITEPOINT website:
 *   Background: #09090B (Matte Obsidian)
 *   Card Fill:  #111116 (Elevated Slate)
 *   Border:     #27272A (Hairline Zinc)
 *   Accent:     #F97316 (SITEPOINT Signature Orange)
 *   Highlight:  #FDBA74 (Warm Amber)
 *   Success:    #10B981 (Verified Emerald)
 *   Text:       #F4F4F5 / #A1A1AA / #71717A
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import PptxGenJS from 'pptxgenjs';
import QRCode from 'qrcode';

const ROOT = process.cwd();
const ASSETS_DIR = path.join(ROOT, 'scripts', 'pitch-assets');
const OUT_DIR = path.join(ROOT, 'public', 'downloads');
const OUT_PPTX = path.join(OUT_DIR, 'SITEPOINT-Pitch-Deck.pptx');

const LOGO_CIRCULAR = path.join(ROOT, 'public', 'assets', 'logos', 'sitepoint-circular.png');
const HERO_TOWER_SRC = path.join(ROOT, 'src', 'assets', 'images', 'sitepoint_hero_tower_1797768035616.jpg');
const BG_CONTENT_PATH = path.join(ASSETS_DIR, 'bg-obsidian.jpg');
const BG_COVER_PATH = path.join(ASSETS_DIR, 'bg-cover.jpg');
const QR_DEMO_PATH = path.join(ASSETS_DIR, 'demo-qr.png');

const DEMO_URL = 'https://sitepoint.pages.dev/demo';
const PREVIEW_DEMO_URL = 'https://ais-pre-ksj4kdkkzytoserdluqjn4-264842513555.asia-east1.run.app/demo';

// Brand Palette (no leading '#' for PptxGenJS)
const C = {
  bg: '09090B',
  surface: '111116',
  surfaceAlt: '16161D',
  surfaceWarm: '1A130F',
  border: '27272A',
  borderSoft: '1F1F26',
  borderOrange: '5C2E14',
  orange: 'F97316',
  orangeDark: 'EA580C',
  amber: 'FDBA74',
  emerald: '10B981',
  emeraldBg: '0D221B',
  emeraldBorder: '165A42',
  red: 'F87171',
  white: 'FAFAFA',
  text: 'F4F4F5',
  muted: 'A1A1AA',
  subtle: '71717A',
  black: '000000',
};

const FONT = 'Plus Jakarta Sans';
const FONT_FALLBACK = 'Calibri'; // Widely installed; PPTX viewers cleanly map sans-serif metrics
const FONT_BODY = FONT_FALLBACK;
const FONT_MONO = 'Consolas';

const SLIDE_W = 13.333;
const SLIDE_H = 7.5;
const MX = 0.62; // Left/Right outer margin
const CW = SLIDE_W - MX * 2; // 12.093"

async function prepareAssets() {
  fs.mkdirSync(ASSETS_DIR, { recursive: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // 1. Crisp QR Code pointing directly to https://sitepoint.pages.dev/demo
  await QRCode.toFile(QR_DEMO_PATH, DEMO_URL, {
    type: 'png',
    width: 720,
    margin: 2,
    errorCorrectionLevel: 'H',
    color: {
      dark: '#09090B',
      light: '#FFFFFF',
    },
  });

  // 2. Clean obsidian background with subtle warm top-right glow (compressed JPG ~55KB)
  execFileSync('convert', [
    '-size', '1920x1080',
    'xc:#09090B',
    '(',
      '-size', '1200x1200',
      'radial-gradient:rgba(249,115,22,0.13)-rgba(9,9,11,0)',
    ')',
    '-gravity', 'NorthEast',
    '-geometry', '+0-320',
    '-compose', 'Over',
    '-composite',
    '(',
      '-size', '1000x1000',
      'radial-gradient:rgba(249,115,22,0.07)-rgba(9,9,11,0)',
    ')',
    '-gravity', 'SouthWest',
    '-geometry', '-250+250',
    '-compose', 'Over',
    '-composite',
    '-quality', '88',
    '-sampling-factor', '4:2:0',
    BG_CONTENT_PATH,
  ]);

  // 3. Cover background with deeper obsidian contrast left -> subtle glow right (compressed JPG ~60KB)
  execFileSync('convert', [
    '-size', '1920x1080',
    'xc:#09090B',
    '(',
      '-size', '1400x1400',
      'radial-gradient:rgba(249,115,22,0.18)-rgba(9,9,11,0)',
    ')',
    '-gravity', 'East',
    '-geometry', '+80+0',
    '-compose', 'Over',
    '-composite',
    '-quality', '88',
    '-sampling-factor', '4:2:0',
    BG_COVER_PATH,
  ]);
}

function addTopChrome(
  slide: PptxGenJS.Slide,
  kicker: string,
  title: string,
  slideNum: number,
  totalSlides: number
) {
  // Kicker
  slide.addText(kicker.toUpperCase(), {
    x: MX,
    y: 0.32,
    w: 8.5,
    h: 0.24,
    fontFace: FONT_MONO,
    fontSize: 9.5,
    bold: true,
    color: C.orange,
    charSpacing: 1.6,
    margin: 0,
  });

  // Slide Title
  slide.addText(title, {
    x: MX,
    y: 0.56,
    w: 9.6,
    h: 0.56,
    fontFace: FONT_BODY,
    fontSize: 25,
    bold: true,
    color: C.white,
    valign: 'middle',
    margin: 0,
  });

  slide.addText(`SLIDE ${String(slideNum).padStart(2, '0')} / ${String(totalSlides).padStart(2, '0')}`, {
    x: SLIDE_W - MX - 1.5,
    y: 7.00,
    w: 1.5,
    h: 0.28,
    fontFace: FONT_MONO,
    fontSize: 8.5,
    bold: true,
    color: C.subtle,
    align: 'right',
    valign: 'middle',
    margin: 0,
  });
}

function addCard(
  slide: PptxGenJS.Slide,
  x: number,
  y: number,
  w: number,
  h: number,
  opts?: { fill?: string; border?: string; accentTop?: string; radius?: number }
) {
  slide.addShape('roundRect', {
    x,
    y,
    w,
    h,
    rectRadius: opts?.radius ?? 0.09,
    fill: { color: opts?.fill ?? C.surface },
    line: { color: opts?.border ?? C.border, width: 1 },
  });
  if (opts?.accentTop) {
    slide.addShape('rect', {
      x: x + 0.16,
      y: y,
      w: Math.min(1.1, w - 0.32),
      h: 0.04,
      fill: { color: opts.accentTop },
      line: { width: 0 },
    });
  }
}

async function buildDeck() {
  await prepareAssets();

  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'Aksh Bhayani — SITEPOINT';
  pptx.company = 'SITEPOINT';
  pptx.title = 'SITEPOINT — Construction Operations Platform Pitch Deck';
  pptx.subject = 'Hackathon Pitch Deck';
  pptx.theme = { headFontFace: FONT_BODY, bodyFontFace: FONT_BODY };

  // Define reusable master for content slides so shared background & logo embed ONCE
  pptx.defineSlideMaster({
    title: 'SITEPOINT_CONTENT',
    background: { path: BG_CONTENT_PATH },
    objects: [
      { rect: { x: 0, y: 0, w: SLIDE_W, h: 0.055, fill: { color: C.orange }, line: { width: 0 } } },
      { image: { path: LOGO_CIRCULAR, x: SLIDE_W - MX - 1.55, y: 0.36, w: 0.34, h: 0.34 } },
      {
        text: {
          text: 'SITEPOINT',
          options: {
            x: SLIDE_W - MX - 1.15,
            y: 0.38,
            w: 1.15,
            h: 0.30,
            fontFace: FONT_BODY,
            fontSize: 11,
            bold: true,
            color: C.text,
            valign: 'middle',
            charSpacing: 1.2,
          },
        },
      },
      { rect: { x: MX, y: 1.20, w: CW, h: 0.015, fill: { color: C.border }, line: { width: 0 } } },
      { rect: { x: MX, y: 1.20, w: 1.1, h: 0.025, fill: { color: C.orange }, line: { width: 0 } } },
      { rect: { x: MX, y: 6.92, w: CW, h: 0.012, fill: { color: C.borderSoft }, line: { width: 0 } } },
      {
        text: {
          text: 'SITEPOINT  ·  Multi-Tenant Construction Operations Platform',
          options: {
            x: MX,
            y: 7.00,
            w: 7.0,
            h: 0.28,
            fontFace: FONT_BODY,
            fontSize: 8.5,
            color: C.subtle,
            valign: 'middle',
            margin: 0,
          },
        },
      },
    ],
  });

  const TOTAL = 7;

  // =========================================================================
  // SLIDE 1 — COVER
  // =========================================================================
  {
    const s = pptx.addSlide();
    s.background = { path: BG_COVER_PATH };

    // Top orange accent edge
    s.addShape('rect', {
      x: 0,
      y: 0,
      w: SLIDE_W,
      h: 0.06,
      fill: { color: C.orange },
      line: { width: 0 },
    });

    // Right hero architectural tower visual
    if (fs.existsSync(HERO_TOWER_SRC)) {
      s.addShape('roundRect', {
        x: 8.15,
        y: 0.62,
        w: 4.55,
        h: 6.08,
        rectRadius: 0.14,
        fill: { color: C.black },
        line: { color: C.borderOrange, width: 1.5 },
      });
      s.addImage({
        path: HERO_TOWER_SRC,
        x: 8.21,
        y: 0.68,
        w: 4.43,
        h: 5.96,
        rounding: true,
      });
    }

    // Logo + Brand label
    s.addImage({
      path: LOGO_CIRCULAR,
      x: MX,
      y: 0.88,
      w: 0.72,
      h: 0.72,
    });
    s.addText('SITEPOINT', {
      x: MX + 0.90,
      y: 0.94,
      w: 4.2,
      h: 0.36,
      fontFace: FONT_BODY,
      fontSize: 18,
      bold: true,
      color: C.white,
      charSpacing: 2.2,
      margin: 0,
    });
    s.addText('CONSTRUCTION OPERATIONS PLATFORM', {
      x: MX + 0.90,
      y: 1.29,
      w: 5.0,
      h: 0.24,
      fontFace: FONT_MONO,
      fontSize: 8.5,
      color: C.amber,
      charSpacing: 1.4,
      margin: 0,
    });

    // Main Headline
    s.addText(
      [
        { text: 'Run Every Site.\n', options: { color: C.white } },
        { text: 'Zero Guesswork.', options: { color: C.orange } },
      ],
      {
        x: MX,
        y: 2.02,
        w: 7.2,
        h: 1.65,
        fontFace: FONT_BODY,
        fontSize: 48,
        bold: true,
        lineSpacingMultiple: 1.06,
        margin: 0,
      }
    );

    // Value prop lead
    s.addText(
      'One multi-tenant platform connecting Company Bosses, Project Managers, and Site Engineers — live progress, tasks with photo proof, materials, truck transfers, workforce attendance, and equipment fleet.',
      {
        x: MX,
        y: 3.88,
        w: 6.9,
        h: 1.02,
        fontFace: FONT_BODY,
        fontSize: 14,
        color: C.muted,
        lineSpacingMultiple: 1.35,
        margin: 0,
      }
    );

    // Key metrics pills row
    const pills = [
      { value: '3 ROLES', label: 'Boss · PM · SE' },
      { value: '8 MODULES', label: 'End-to-End Ops' },
      { value: '319 TESTS', label: 'All Passing' },
      { value: 'LIVE DEMO', label: '/demo · Zero Login' },
    ];
    pills.forEach((p, i) => {
      const pw = 1.68;
      const gap = 0.14;
      const px = MX + i * (pw + gap);
      addCard(s, px, 5.20, pw, 0.86, {
        fill: C.surface,
        border: i === 3 ? C.borderOrange : C.border,
        accentTop: i === 3 ? C.orange : undefined,
        radius: 0.08,
      });
      s.addText(p.value, {
        x: px + 0.14,
        y: 5.34,
        w: pw - 0.28,
        h: 0.28,
        fontFace: FONT_MONO,
        fontSize: 10.5,
        bold: true,
        color: i === 3 ? C.orange : C.white,
        margin: 0,
      });
      s.addText(p.label, {
        x: px + 0.14,
        y: 5.64,
        w: pw - 0.28,
        h: 0.24,
        fontFace: FONT_BODY,
        fontSize: 9.5,
        color: C.muted,
        margin: 0,
      });
    });

    // Bottom contact strip
    s.addShape('rect', {
      x: MX,
      y: 6.46,
      w: 7.12,
      h: 0.012,
      fill: { color: C.border },
      line: { width: 0 },
    });
    s.addText('Aksh Bhayani   ·   akshbhayani23@gmail.com   ·   +91 94288 01035   ·   sitepoint.pages.dev', {
      x: MX,
      y: 6.58,
      w: 7.3,
      h: 0.30,
      fontFace: FONT_MONO,
      fontSize: 8.8,
      color: C.subtle,
      valign: 'middle',
      margin: 0,
    });
  }

  // =========================================================================
  // SLIDE 2 — THE PROBLEM
  // =========================================================================
  {
    const s = pptx.addSlide({ masterName: 'SITEPOINT_CONTENT' });
    addTopChrome(s, '01 / The Problem', 'Construction Still Runs on WhatsApp & Guesswork', 2, TOTAL);

    s.addText(
      'Mid-size construction firms manage crores across multiple active sites using disconnected chats, paper slips, and spreadsheets — creating blind spots that cost real money every week.',
      {
        x: MX,
        y: 1.44,
        w: CW,
        h: 0.56,
        fontFace: FONT_BODY,
        fontSize: 13.5,
        color: C.muted,
        lineSpacingMultiple: 1.3,
        margin: 0,
      }
    );

    const problems = [
      {
        num: '01',
        title: 'Scattered Field Updates',
        detail:
          'Progress photos, blockers, and site approvals vanish inside WhatsApp groups with no timestamped audit trail or accountability when rework disputes arise.',
        impact: 'Unverified completion claims',
      },
      {
        num: '02',
        title: 'Zero Material Accountability',
        detail:
          'Cement, TMT steel, and inter-site truck transfers are tracked on paper challans. Over-ordering, transit variance, and stockouts are discovered days too late.',
        impact: 'Material shrinkage & urgent delays',
      },
      {
        num: '03',
        title: 'Unreliable Workforce & Fleet Logs',
        detail:
          'Daily skilled-labour attendance across trades and heavy machinery breakdowns sit in local registers — causing billing mismatches and costly idle downtime.',
        impact: 'Payroll leakage & machine downtime',
      },
      {
        num: '04',
        title: 'Delayed Executive Visibility',
        detail:
          'Company owners wait days for engineers to compile spreadsheets before knowing which site is behind schedule, blocked, or running critically low on stock.',
        impact: 'Reactive instead of live decisions',
      },
    ];

    const colW = (CW - 0.34) / 2;
    const rowH = 1.78;
    problems.forEach((p, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = MX + col * (colW + 0.34);
      const y = 2.16 + row * (rowH + 0.24);
      addCard(s, x, y, colW, rowH, { accentTop: C.orange });

      s.addText(p.num, {
        x: x + 0.28,
        y: y + 0.20,
        w: 0.7,
        h: 0.28,
        fontFace: FONT_MONO,
        fontSize: 12,
        bold: true,
        color: C.orange,
        margin: 0,
      });

      s.addText(p.title, {
        x: x + 0.28,
        y: y + 0.46,
        w: colW - 0.56,
        h: 0.32,
        fontFace: FONT_BODY,
        fontSize: 15.5,
        bold: true,
        color: C.white,
        margin: 0,
      });

      s.addText(p.detail, {
        x: x + 0.28,
        y: y + 0.80,
        w: colW - 0.56,
        h: 0.56,
        fontFace: FONT_BODY,
        fontSize: 10.6,
        color: C.muted,
        lineSpacingMultiple: 1.24,
        margin: 0,
      });

      s.addShape('roundRect', {
        x: x + 0.28,
        y: y + 1.40,
        w: 3.10,
        h: 0.24,
        rectRadius: 0.05,
        fill: { color: C.surfaceWarm },
        line: { color: C.borderOrange, width: 0.75 },
      });
      s.addText(`RISK: ${p.impact}`, {
        x: x + 0.36,
        y: y + 1.40,
        w: 2.94,
        h: 0.24,
        fontFace: FONT_MONO,
        fontSize: 7.4,
        bold: true,
        color: C.amber,
        valign: 'middle',
        margin: 0,
      });
    });

    // Bottom takeaway strip
    addCard(s, MX, 6.24, CW, 0.48, { fill: C.surfaceWarm, border: C.borderOrange, radius: 0.07 });
    s.addText('REAL COST:   Costly rework   ·   Unplanned equipment downtime   ·   Unaccounted material loss   ·   Zero cross-site control', {
      x: MX + 0.24,
      y: 6.24,
      w: CW - 0.48,
      h: 0.48,
      fontFace: FONT_MONO,
      fontSize: 9.8,
      bold: true,
      color: C.amber,
      align: 'center',
      valign: 'middle',
      margin: 0,
    });
  }

  // =========================================================================
  // SLIDE 3 — THE SOLUTION & ROLE MODEL
  // =========================================================================
  {
    const s = pptx.addSlide({ masterName: 'SITEPOINT_CONTENT' });
    addTopChrome(s, '02 / The Solution', 'One Platform. Every Role, Site & Truck Connected.', 3, TOTAL);

    s.addText(
      'SITEPOINT replaces fragmented apps with a single role-based command workspace tailored to how construction companies actually operate — with strict tenant isolation per company.',
      {
        x: MX,
        y: 1.44,
        w: CW,
        h: 0.50,
        fontFace: FONT_BODY,
        fontSize: 13,
        color: C.muted,
        margin: 0,
      }
    );

    const roles = [
      {
        tier: 'ROLE 01',
        title: 'Company Boss',
        tag: 'Executive Oversight',
        color: C.orange,
        bullets: [
          'Portfolio-wide Overview & BI across all active sites',
          'Create, edit & archive construction jobsites',
          'Approve onboarding & issue invite-only staff links',
          'Full visibility into evidence storage & audit trails',
          'Override & monitor critical alerts in real time',
        ],
      },
      {
        tier: 'ROLE 02',
        title: 'Project Manager',
        tag: 'Multi-Site Coordination',
        color: C.amber,
        bullets: [
          'Manage assigned sites, crew rosters & schedules',
          'Create tasks, assign engineers & verify photo proof',
          'Approve or reject material requests with notes',
          'Coordinate inter-site truck dispatches & receipts',
          'Track worker transfers & fleet maintenance plans',
        ],
      },
      {
        tier: 'ROLE 03',
        title: 'Site Engineer',
        tag: 'Field Execution',
        color: C.emerald,
        bullets: [
          'Update task statuses with mandatory photo evidence',
          'Log daily skilled-worker attendance in bulk',
          'Record stock receipts, consumption & adjustments',
          'Receive dispatched trucks & report variance issues',
          'Flag equipment breakdowns instantly from site',
        ],
      },
    ];

    const rw = (CW - 0.52) / 3;
    const ry = 2.08;
    const rh = 3.22;
    roles.forEach((r, i) => {
      const rx = MX + i * (rw + 0.26);
      addCard(s, rx, ry, rw, rh, { accentTop: r.color });

      s.addText(r.tier, {
        x: rx + 0.26,
        y: ry + 0.22,
        w: 1.5,
        h: 0.22,
        fontFace: FONT_MONO,
        fontSize: 8.5,
        bold: true,
        color: r.color,
        margin: 0,
      });

      s.addText(r.title, {
        x: rx + 0.26,
        y: ry + 0.44,
        w: rw - 0.52,
        h: 0.36,
        fontFace: FONT_BODY,
        fontSize: 17,
        bold: true,
        color: C.white,
        margin: 0,
      });

      s.addText(r.tag, {
        x: rx + 0.26,
        y: ry + 0.78,
        w: rw - 0.52,
        h: 0.24,
        fontFace: FONT_BODY,
        fontSize: 10.5,
        color: C.muted,
        margin: 0,
      });

      s.addShape('rect', {
        x: rx + 0.26,
        y: ry + 1.12,
        w: rw - 0.52,
        h: 0.012,
        fill: { color: C.border },
        line: { width: 0 },
      });

      const bulletText = r.bullets.map((b) => ({
        text: b,
        options: {
          bullet: { code: '25B8', color: r.color },
          fontSize: 10.3,
          color: C.text,
          breakLine: true,
          paraSpaceAfter: 9,
        },
      }));

      s.addText(bulletText as any, {
        x: rx + 0.24,
        y: ry + 1.28,
        w: rw - 0.48,
        h: 1.80,
        fontFace: FONT_BODY,
        valign: 'top',
        margin: 0,
      });
    });

    // Universal Lifecycle Strip
    addCard(s, MX, 5.56, CW, 1.14, { fill: C.surfaceAlt, border: C.border, radius: 0.09 });
    s.addText('UNIVERSAL DELIVERY LIFECYCLE  ·  HIGH-RISE · ROADS & BRIDGES · INDUSTRIAL · INFRASTRUCTURE', {
      x: MX + 0.28,
      y: 5.70,
      w: CW - 0.56,
      h: 0.24,
      fontFace: FONT_MONO,
      fontSize: 8.5,
      bold: true,
      color: C.amber,
      charSpacing: 1.0,
      margin: 0,
    });

    const stages = ['01 Mobilization', '02 Site Prep', '03 Execution', '04 Testing & QA', '05 Handover'];
    const sw = (CW - 0.56 - 0.64) / 5;
    stages.forEach((st, i) => {
      const sx = MX + 0.28 + i * (sw + 0.16);
      s.addShape('roundRect', {
        x: sx,
        y: 6.06,
        w: sw,
        h: 0.46,
        rectRadius: 0.07,
        fill: { color: i === 2 ? C.orange : C.surface },
        line: { color: i === 2 ? C.orange : C.border, width: 1 },
      });
      s.addText(st, {
        x: sx,
        y: 6.06,
        w: sw,
        h: 0.46,
        fontFace: FONT_BODY,
        fontSize: 10.5,
        bold: true,
        color: i === 2 ? C.white : C.text,
        align: 'center',
        valign: 'middle',
        margin: 0,
      });
    });
  }

  // =========================================================================
  // SLIDE 4 — 8 CORE MODULES
  // =========================================================================
  {
    const s = pptx.addSlide({ masterName: 'SITEPOINT_CONTENT' });
    addTopChrome(s, '03 / Core Capabilities', 'Eight Integrated Operational Modules — Live Today', 4, TOTAL);

    const modules = [
      {
        code: '01',
        title: 'Executive Overview',
        desc: 'Orbital progress gauge, 3D site comparison bars, completion velocity curve, health meters & filterable live tasks.',
      },
      {
        code: '02',
        title: 'Multi-Site Management',
        desc: 'Create, update & archive jobsites with site-level crew assignments and strict per-company tenant isolation.',
      },
      {
        code: '03',
        title: 'Tasks & Photo Proof',
        desc: 'Workflow from TODO → IN_PROGRESS → BLOCKED → DONE with optimistic locking & verified image evidence.',
      },
      {
        code: '04',
        title: 'Materials & Stock Ledger',
        desc: 'Shared company catalog, site stock balances (Receipt / Consumption / Adjustment) & low-stock alerts.',
      },
      {
        code: '05',
        title: 'Inter-Site Logistics',
        desc: 'Material request approvals, truck dispatch/receipt flows, waybill staging & variance reconciliation.',
      },
      {
        code: '06',
        title: 'Workforce & Attendance',
        desc: 'Skilled trade roster, bulk daily roll call, inter-site worker transfers & audit-logged attendance edits.',
      },
      {
        code: '07',
        title: 'Equipment & Fleet',
        desc: 'Asset register (owned/rented/leased), movement history, preventive service & breakdown repair logs.',
      },
      {
        code: '08',
        title: 'BI Analytics & Reports',
        desc: 'Portfolio & per-site analytics, daily reports with photo uploads, persistent notifications & storage tracking.',
      },
    ];

    const gw = (CW - 0.66) / 4;
    const gh = 2.18;
    modules.forEach((m, idx) => {
      const col = idx % 4;
      const row = Math.floor(idx / 4);
      const x = MX + col * (gw + 0.22);
      const y = 1.54 + row * (gh + 0.24);

      addCard(s, x, y, gw, gh, {
        fill: C.surface,
        border: C.border,
        accentTop: idx % 2 === 0 ? C.orange : C.amber,
      });

      s.addShape('roundRect', {
        x: x + 0.22,
        y: y + 0.22,
        w: 0.48,
        h: 0.32,
        rectRadius: 0.06,
        fill: { color: C.surfaceWarm },
        line: { color: C.borderOrange, width: 1 },
      });
      s.addText(m.code, {
        x: x + 0.22,
        y: y + 0.22,
        w: 0.48,
        h: 0.32,
        fontFace: FONT_MONO,
        fontSize: 10,
        bold: true,
        color: C.orange,
        align: 'center',
        valign: 'middle',
        margin: 0,
      });

      s.addText(m.title, {
        x: x + 0.22,
        y: y + 0.66,
        w: gw - 0.44,
        h: 0.46,
        fontFace: FONT_BODY,
        fontSize: 13.5,
        bold: true,
        color: C.white,
        valign: 'top',
        margin: 0,
      });

      s.addText(m.desc, {
        x: x + 0.22,
        y: y + 1.16,
        w: gw - 0.44,
        h: 0.88,
        fontFace: FONT_BODY,
        fontSize: 9.7,
        color: C.muted,
        lineSpacingMultiple: 1.28,
        valign: 'top',
        margin: 0,
      });
    });

    // Bottom highlight strip
    s.addText('ALSO INCLUDED:  Isolated Super Admin Console   ·   Request-Approved Company Onboarding   ·   Invite-Only Team Links   ·   Dark / Light Mode', {
      x: MX,
      y: 6.42,
      w: CW,
      h: 0.28,
      fontFace: FONT_MONO,
      fontSize: 8.6,
      color: C.subtle,
      align: 'center',
      valign: 'middle',
      margin: 0,
    });
  }

  // =========================================================================
  // SLIDE 5 — ARCHITECTURE, TECH STACK & SECURITY
  // =========================================================================
  {
    const s = pptx.addSlide({ masterName: 'SITEPOINT_CONTENT' });
    addTopChrome(s, '04 / Architecture & Security', 'Built for Real Multi-Tenant Production Reliability', 5, TOTAL);

    // Left column: 4-Layer Architecture Stack
    const leftW = 6.25;
    s.addText('SYSTEM STACK', {
      x: MX,
      y: 1.48,
      w: leftW,
      h: 0.24,
      fontFace: FONT_MONO,
      fontSize: 9,
      bold: true,
      color: C.orange,
      charSpacing: 1.4,
      margin: 0,
    });

    const layers = [
      {
        label: 'FRONTEND',
        tech: 'React 19 · TypeScript · Tailwind CSS · Motion · Three.js 3D Field',
        sub: 'Multi-page Vite build with dedicated / and /demo entry points',
        accent: C.orange,
      },
      {
        label: 'API & EDGE',
        tech: 'Hono · Cloudflare Pages Functions · Express Dev Server',
        sub: 'Rate-limited REST APIs, honeypot protection & strict input checks',
        accent: C.amber,
      },
      {
        label: 'AUTH & DATA',
        tech: 'Supabase Auth (JWT) · PostgreSQL · Atomic RPCs',
        sub: 'Row-level tenant isolation, idempotency keys & audit tables',
        accent: C.emerald,
      },
      {
        label: 'STORAGE & MAIL',
        tech: 'Cloudflare R2 Object Storage · Resend / Nodemailer SMTP',
        sub: 'Magic-byte photo checks (10 MB cap) & private streamed evidence',
        accent: C.orange,
      },
    ];

    layers.forEach((l, i) => {
      const ly = 1.82 + i * 1.16;
      addCard(s, MX, ly, leftW, 0.98, { fill: C.surface, border: C.border });
      s.addShape('rect', {
        x: MX,
        y: ly + 0.14,
        w: 0.055,
        h: 0.70,
        fill: { color: l.accent },
        line: { width: 0 },
      });
      s.addText(l.label, {
        x: MX + 0.22,
        y: ly + 0.16,
        w: 1.4,
        h: 0.22,
        fontFace: FONT_MONO,
        fontSize: 8.5,
        bold: true,
        color: l.accent,
        margin: 0,
      });
      s.addText(l.tech, {
        x: MX + 0.22,
        y: ly + 0.37,
        w: leftW - 0.42,
        h: 0.28,
        fontFace: FONT_BODY,
        fontSize: 11.4,
        bold: true,
        color: C.white,
        margin: 0,
      });
      s.addText(l.sub, {
        x: MX + 0.22,
        y: ly + 0.65,
        w: leftW - 0.42,
        h: 0.22,
        fontFace: FONT_BODY,
        fontSize: 9.4,
        color: C.muted,
        margin: 0,
      });

      if (i < layers.length - 1) {
        s.addText('↓', {
          x: MX + leftW / 2 - 0.15,
          y: ly + 0.96,
          w: 0.3,
          h: 0.20,
          fontFace: FONT_BODY,
          fontSize: 12,
          bold: true,
          color: C.subtle,
          align: 'center',
          valign: 'middle',
          margin: 0,
        });
      }
    });

    // Right column: Security Guarantees + Test Badge
    const rightX = MX + leftW + 0.44;
    const rightW = CW - leftW - 0.44;

    s.addText('SECURITY & VERIFICATION', {
      x: rightX,
      y: 1.48,
      w: rightW,
      h: 0.24,
      fontFace: FONT_MONO,
      fontSize: 9,
      bold: true,
      color: C.emerald,
      charSpacing: 1.4,
      margin: 0,
    });

    addCard(s, rightX, 1.82, rightW, 3.30, { fill: C.surface, border: C.border, accentTop: C.emerald });

    const checks = [
      'Fail-closed RBAC across Boss, PM, SE & Super Admin',
      'Cross-company & IDOR access blocked at server layer',
      'Append-only task history, attendance & stock ledgers',
      'Optimistic concurrency (409 Conflict) stops stale edits',
      'Idempotency keys prevent duplicate stock postings',
      'MIME magic-byte inspection on all uploaded evidence',
    ];
    const checkItems = checks.map((c) => ({
      text: c,
      options: {
        bullet: { code: '2713', color: C.emerald },
        fontSize: 10.6,
        color: C.text,
        breakLine: true,
        paraSpaceAfter: 13,
      },
    }));
    s.addText(checkItems as any, {
      x: rightX + 0.26,
      y: 2.08,
      w: rightW - 0.50,
      h: 2.86,
      fontFace: FONT_BODY,
      valign: 'top',
      margin: 0,
    });

    // Automated tests KPI callout card
    addCard(s, rightX, 5.30, rightW, 1.00, { fill: C.emeraldBg, border: C.emeraldBorder, radius: 0.09 });
    s.addText('319 / 319', {
      x: rightX + 0.26,
      y: 5.44,
      w: 2.0,
      h: 0.44,
      fontFace: FONT_MONO,
      fontSize: 24,
      bold: true,
      color: C.emerald,
      valign: 'middle',
      margin: 0,
    });
    s.addText('AUTOMATED TESTS PASSING\n25 Suites  ·  0 Failures  ·  TypeScript Clean', {
      x: rightX + 2.24,
      y: 5.46,
      w: rightW - 2.46,
      h: 0.62,
      fontFace: FONT_BODY,
      fontSize: 9.8,
      bold: true,
      color: C.text,
      valign: 'middle',
      lineSpacingMultiple: 1.3,
      margin: 0,
    });
  }

  // =========================================================================
  // SLIDE 6 — COMPETITIVE ADVANTAGE & ROLLOUT
  // =========================================================================
  {
    const s = pptx.addSlide({ masterName: 'SITEPOINT_CONTENT' });
    addTopChrome(s, '05 / Why SITEPOINT Wins', 'Purpose-Built for Jobsites — Not Generic Task Boards', 6, TOTAL);

    // Comparison matrix table
    const tableRows: PptxGenJS.TableRow[] = [
      [
        { text: 'CAPABILITY', options: { bold: true, color: C.white, fill: { color: C.surfaceAlt }, fontSize: 9.5 } },
        { text: 'WHATSAPP / SHEETS', options: { bold: true, color: C.muted, fill: { color: C.surfaceAlt }, align: 'center', fontSize: 9 } },
        { text: 'GENERIC PM TOOLS', options: { bold: true, color: C.muted, fill: { color: C.surfaceAlt }, align: 'center', fontSize: 9 } },
        { text: 'SITEPOINT', options: { bold: true, color: C.orange, fill: { color: C.surfaceWarm }, align: 'center', fontSize: 9.5 } },
      ],
      ['Multi-site Boss / PM / SE RBAC', '✗  None', 'Partial', '✓  Native'],
      ['Material Requests & Truck Transfers', '✗  Paper slips', '✗  Not built-in', '✓  End-to-End'],
      ['Daily Worker Attendance & Trades', '✗  Manual', '✗  Not built-in', '✓  Bulk Roll Call'],
      ['Equipment Breakdown & Fleet Logs', '✗  Unlogged', '✗  Not built-in', '✓  Tracked Live'],
      ['Photo Proof & Atomic Task History', '✗  Lost in chat', 'Basic attach', '✓  Verified Trail'],
      ['Zero-Install Edge Speed (Cloudflare)', '✓  Mobile app', '✓  Web app', '✓  Sub-second'],
    ].map((row, rIdx) => {
      if (rIdx === 0) return row as PptxGenJS.TableCell[];
      const [cap, wa, pm, sp] = row as string[];
      const fill = rIdx % 2 === 0 ? C.surface : '0E0E13';
      return [
        { text: cap, options: { color: C.text, fill: { color: fill }, fontSize: 10.4, bold: true } },
        { text: wa, options: { color: wa.startsWith('✓') ? C.emerald : C.red, fill: { color: fill }, align: 'center', fontSize: 9.8 } },
        { text: pm, options: { color: pm.startsWith('✓') ? C.emerald : C.muted, fill: { color: fill }, align: 'center', fontSize: 9.8 } },
        { text: sp, options: { color: C.emerald, fill: { color: C.surfaceWarm }, align: 'center', fontSize: 10, bold: true } },
      ];
    });

    s.addTable(tableRows, {
      x: MX,
      y: 1.54,
      w: CW,
      rowH: [0.46, 0.44, 0.44, 0.44, 0.44, 0.44, 0.44],
      colW: [4.59, 2.35, 2.35, 2.80],
      border: { type: 'solid', color: C.border, pt: 0.75 },
      valign: 'middle',
      margin: [0.06, 0.14, 0.06, 0.14],
    });

    // Rollout & Monetization 3-column strip
    s.addText('BUSINESS MODEL & ROLLOUT ROADMAP', {
      x: MX,
      y: 4.92,
      w: CW,
      h: 0.24,
      fontFace: FONT_MONO,
      fontSize: 9,
      bold: true,
      color: C.orange,
      charSpacing: 1.4,
      margin: 0,
    });

    const phases = [
      {
        step: 'PHASE 01  ·  ONBOARD',
        title: 'Controlled B2B Launch',
        desc: 'Request-approved company onboarding with invite-only PM & Site Engineer links and zero cross-tenant leakage.',
      },
      {
        step: 'PHASE 02  ·  MONETIZE',
        title: 'Per-Active-Site SaaS',
        desc: 'Simple subscription pricing per active construction site — unlimited archived history and shared material catalogs.',
      },
      {
        step: 'PHASE 03  ·  SCALE',
        title: 'Field & ERP Expansion',
        desc: 'Offline-first mobile PWA, supplier PO integrations, automated payroll export & WhatsApp alert digests.',
      },
    ];
    const pw = (CW - 0.52) / 3;
    phases.forEach((ph, i) => {
      const px = MX + i * (pw + 0.26);
      addCard(s, px, 5.26, pw, 1.38, {
        fill: C.surface,
        border: i === 1 ? C.borderOrange : C.border,
        accentTop: i === 1 ? C.orange : C.amber,
      });
      s.addText(ph.step, {
        x: px + 0.22,
        y: 5.44,
        w: pw - 0.44,
        h: 0.20,
        fontFace: FONT_MONO,
        fontSize: 8.2,
        bold: true,
        color: C.orange,
        margin: 0,
      });
      s.addText(ph.title, {
        x: px + 0.22,
        y: 5.66,
        w: pw - 0.44,
        h: 0.28,
        fontFace: FONT_BODY,
        fontSize: 13.5,
        bold: true,
        color: C.white,
        margin: 0,
      });
      s.addText(ph.desc, {
        x: px + 0.22,
        y: 5.98,
        w: pw - 0.44,
        h: 0.56,
        fontFace: FONT_BODY,
        fontSize: 9.6,
        color: C.muted,
        lineSpacingMultiple: 1.26,
        margin: 0,
      });
    });
  }

  // =========================================================================
  // SLIDE 7 — LIVE INTERACTIVE DEMO & CONTACT
  // =========================================================================
  {
    const s = pptx.addSlide({ masterName: 'SITEPOINT_CONTENT' });
    addTopChrome(s, '06 / Live Demo & Contact', 'Explore the Full SITEPOINT Workspace — Zero Login', 7, TOTAL);

    const leftW = 7.65;

    // Main Demo URL Card
    addCard(s, MX, 1.62, leftW, 1.68, { fill: C.surfaceWarm, border: C.borderOrange, accentTop: C.orange, radius: 0.10 });
    s.addText('DEDICATED LIVE DEMO WEBPAGE', {
      x: MX + 0.30,
      y: 1.84,
      w: leftW - 0.60,
      h: 0.22,
      fontFace: FONT_MONO,
      fontSize: 8.8,
      bold: true,
      color: C.amber,
      charSpacing: 1.4,
      margin: 0,
    });
    s.addText(DEMO_URL, {
      x: MX + 0.30,
      y: 2.12,
      w: leftW - 0.60,
      h: 0.44,
      fontFace: FONT_MONO,
      fontSize: 19,
      bold: true,
      color: C.white,
      hyperlink: { url: DEMO_URL, tooltip: 'Open SITEPOINT Live Demo' },
      margin: 0,
    });
    s.addText('Loads the exact real post-login workspace over interactive sample data (3 projects: high-rise, viaduct & industrial park). Nothing is hardcoded and no real database is touched.', {
      x: MX + 0.30,
      y: 2.62,
      w: leftW - 0.60,
      h: 0.50,
      fontFace: FONT_BODY,
      fontSize: 10.2,
      color: C.muted,
      lineSpacingMultiple: 1.28,
      margin: 0,
    });

    // Role-specific direct links
    s.addText('SWITCH ROLES LIVE — OR OPEN DIRECTLY', {
      x: MX,
      y: 3.58,
      w: leftW,
      h: 0.22,
      fontFace: FONT_MONO,
      fontSize: 8.8,
      bold: true,
      color: C.orange,
      charSpacing: 1.4,
      margin: 0,
    });

    const roleLinks = [
      { role: 'Company Boss', path: '/demo', desc: 'Full portfolio & all 10 tabs' },
      { role: 'Project Manager', path: '/demo?role=pm', desc: 'Tasks, approvals & logistics' },
      { role: 'Site Engineer', path: '/demo?role=se', desc: 'Field execution & roll call' },
    ];
    const rlw = (leftW - 0.36) / 3;
    roleLinks.forEach((rl, i) => {
      const rx = MX + i * (rlw + 0.18);
      addCard(s, rx, 3.88, rlw, 1.08, { fill: C.surface, border: C.border });
      s.addText(rl.role, {
        x: rx + 0.18,
        y: 4.02,
        w: rlw - 0.36,
        h: 0.26,
        fontFace: FONT_BODY,
        fontSize: 11.5,
        bold: true,
        color: C.white,
        margin: 0,
      });
      s.addText(rl.path, {
        x: rx + 0.18,
        y: 4.30,
        w: rlw - 0.36,
        h: 0.24,
        fontFace: FONT_MONO,
        fontSize: 9.2,
        bold: true,
        color: C.orange,
        margin: 0,
      });
      s.addText(rl.desc, {
        x: rx + 0.18,
        y: 4.58,
        w: rlw - 0.36,
        h: 0.24,
        fontFace: FONT_BODY,
        fontSize: 8.8,
        color: C.muted,
        margin: 0,
      });
    });

    // Contact card
    addCard(s, MX, 5.26, leftW, 1.24, { fill: C.surface, border: C.border });
    s.addText('CONTACT & TEAM', {
      x: MX + 0.28,
      y: 5.42,
      w: 3.0,
      h: 0.22,
      fontFace: FONT_MONO,
      fontSize: 8.5,
      bold: true,
      color: C.orange,
      charSpacing: 1.4,
      margin: 0,
    });
    s.addText('Aksh Bhayani   ·   Founder & Developer, SITEPOINT', {
      x: MX + 0.28,
      y: 5.66,
      w: leftW - 0.56,
      h: 0.28,
      fontFace: FONT_BODY,
      fontSize: 13.5,
      bold: true,
      color: C.white,
      margin: 0,
    });
    s.addText('Email: akshbhayani23@gmail.com    ·    Phone: +91 94288 01035    ·    Main Site: sitepoint.pages.dev', {
      x: MX + 0.28,
      y: 5.98,
      w: leftW - 0.56,
      h: 0.24,
      fontFace: FONT_MONO,
      fontSize: 9.0,
      color: C.muted,
      margin: 0,
    });
    s.addText(`Preview: ${PREVIEW_DEMO_URL}`, {
      x: MX + 0.28,
      y: 6.22,
      w: leftW - 0.56,
      h: 0.18,
      fontFace: FONT_MONO,
      fontSize: 7.4,
      color: C.subtle,
      margin: 0,
    });

    // Right QR Card
    const qx = MX + leftW + 0.44;
    const qw = CW - leftW - 0.44;
    addCard(s, qx, 1.62, qw, 4.88, { fill: C.surface, border: C.borderOrange, accentTop: C.orange, radius: 0.12 });

    s.addText('SCAN WITH PHONE', {
      x: qx + 0.24,
      y: 1.92,
      w: qw - 0.48,
      h: 0.24,
      fontFace: FONT_MONO,
      fontSize: 9,
      bold: true,
      color: C.orange,
      align: 'center',
      charSpacing: 1.4,
      margin: 0,
    });

    const qrBoxSize = 2.95;
    const qrBoxX = qx + (qw - qrBoxSize) / 2;
    s.addShape('roundRect', {
      x: qrBoxX,
      y: 2.34,
      w: qrBoxSize,
      h: qrBoxSize,
      rectRadius: 0.12,
      fill: { color: 'FFFFFF' },
      line: { color: C.orange, width: 2 },
    });
    s.addImage({
      path: QR_DEMO_PATH,
      x: qrBoxX + 0.14,
      y: 2.48,
      w: qrBoxSize - 0.28,
      h: qrBoxSize - 0.28,
    });

    s.addText('Instant Live Demo', {
      x: qx + 0.24,
      y: 5.52,
      w: qw - 0.48,
      h: 0.30,
      fontFace: FONT_BODY,
      fontSize: 15,
      bold: true,
      color: C.white,
      align: 'center',
      margin: 0,
    });
    s.addText('No sign-up  ·  No password  ·  Full UI\nReset sample data anytime', {
      x: qx + 0.24,
      y: 5.84,
      w: qw - 0.48,
      h: 0.46,
      fontFace: FONT_BODY,
      fontSize: 9.8,
      color: C.muted,
      align: 'center',
      lineSpacingMultiple: 1.32,
      margin: 0,
    });
  }

  await pptx.writeFile({ fileName: OUT_PPTX });
  const stat = fs.statSync(OUT_PPTX);
  console.log(`Generated ${OUT_PPTX} (${(stat.size / 1024).toFixed(1)} KB)`);
}

buildDeck().catch((err) => {
  console.error('Failed to build pitch deck:', err);
  process.exit(1);
});
