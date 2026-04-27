# MedBook Zimbabwe

Modern healthcare booking platform for Zimbabwe — patient site, doctor dashboard and admin panel.

**Stack:** Next.js 14 · TypeScript · Tailwind CSS · Framer Motion · shadcn/ui-style primitives · Zustand · Recharts · React Hook Form + Zod · date-fns · Lucide.

## Getting started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Design system

- **Background:** `#09090B`  · **Cards:** `#111113` · **Inputs:** `#1A1A1D`
- **Accent:** Teal `#2DD4BF` with subtle glow on primary CTAs
- **Headings:** Plus Jakarta Sans · **Body:** Inter
- Dark-mode SaaS aesthetic, inspired by Linear / Vercel.

## Project structure

```
app/                   App router pages
  page.tsx             Patient landing page
  layout.tsx           Root layout (fonts, theme)
  globals.css          Tailwind + design tokens
components/
  layout/              Navbar, Footer
  home/                Landing page sections
  ui/                  Button, Card, Badge, Input
lib/
  mock-data.ts         8 doctors · 8 specialities · 6 appointments
  types.ts             Shared types
  utils.ts             cn(), formatCurrency()
```

## Roadmap

- [x] Landing page (hero search, how-it-works, doctors carousel, specialities, testimonials, CTA)
- [ ] `/doctors` search results with filters
- [ ] `/doctors/[slug]` profile + booking drawer
- [ ] `/doctor` dashboard
- [ ] `/admin` panel

---

Website by [Kaps Media](https://kapsmedia.co.zw) · kapsmedia.co.zw
