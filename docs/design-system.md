# SITEPOINT — UI/UX Design System Specification

## Mandatory UI/UX Design Rules

All developers and contributors must strictly adhere to these rules across every phase and view (Boss, Project Manager, Site Engineer):

### 1. Minimalist Aesthetic & Layouts
- **Clean Layouts:** Prefer airy, uncluttered structures with generous whitespace and consistent spacing (4px, 8px, 12px, 16px, 20px, 24px).
- **Subtle Borders:** Standardize on 1px subtle borders (`border-slate-200`, `border-slate-300`).
- **Corner Radii:** Compact, consistent rounded corners (`rounded`, `rounded-md`, or `rounded-lg`). Avoid extreme pill shapes or exaggerated border radiuses.

### 2. Neutral Palette & Restrained Navy/Charcoal Accents
- **Backgrounds:** Clean neutral canvas (`bg-slate-50`, `bg-white`).
- **Text:** High contrast, legible typography (`text-slate-900` for titles/headers, `text-slate-700` for body, `text-slate-500` for metadata/labels).
- **Accents:** Restrained navy/charcoal for primary buttons, active tabs, and brand cues (`bg-slate-900`, `hover:bg-slate-800`, `text-slate-900`).
- **Status Colors:** Accessible, muted status indicators:
  - Success / Active: `text-emerald-700`, `bg-emerald-600` dot, `border-emerald-200`
  - Warning: `text-amber-700`, `bg-amber-600` dot, `border-amber-200`
  - Error: `text-red-700`, `bg-red-600` dot, `border-red-200`
  - Neutral / Inactive: `text-slate-600`, `bg-slate-400` dot, `border-slate-200`

### 3. Usability Over Decoration (Strict Prohibitions)
- **NO flashy gradients:** Avoid multicolored linear/radial background gradients.
- **NO neon colors or glow effects:** Avoid glowing shadows, blurred backdrop circles, or harsh saturated hues.
- **NO oversized headings:** Keep headings compact and proportional (H1: 20–24px, H2: 16–18px, H3: 14–16px, Body: 12–14px).
- **NO excessive cards or decorative badges:** Group related information into cohesive panels or readable tables instead of wrapping every metric in its own card.
- **NO heavy animations or pinging dots:** Restrict animation to subtle loading indicators during network requests.
- **NO premature widgets:** Do not add charts, graphs, menus, or decorative icons unless there is an explicit user need for that specific screen.

### 4. Component Standards
- **Navigation:** Compact, low-profile header (height 48–56px) with clean typography.
- **Tables:** Clear, legible data grids with subtle row borders and light header fills (`bg-slate-50`).
- **Forms:** Straightforward inputs with crisp focus rings (`focus:ring-1 focus:ring-slate-900 focus:border-slate-900`), explicit labels, and clear error text.
- **Buttons:**
  - Primary: `bg-slate-900 text-white hover:bg-slate-800 text-xs font-medium px-3 py-1.5 rounded`
  - Secondary: `bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-medium px-3 py-1.5 rounded`
  - Destructive: `bg-red-700 text-white hover:bg-red-800 text-xs font-medium px-3 py-1.5 rounded`

### 5. Multi-Role Consistency
The Boss, Project Manager, and Site Engineer views must share the same typography scale, spacing grid, table format, and neutral color system to ensure seamless role transitions on field tablets and desktop workstations.
