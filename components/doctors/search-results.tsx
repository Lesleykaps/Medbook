"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { SlidersHorizontal, X, ChevronLeft, ChevronRight, SearchX } from "lucide-react";
import { doctors as ALL } from "@/lib/data";
import type { Doctor } from "@/lib/data";
import { StickySearch } from "./sticky-search";
import { FilterPanel, defaultFilters, type Filters } from "./filter-panel";
import { DoctorCard, DoctorCardSkeleton } from "./doctor-card";

type Sort = "relevance" | "rating" | "availability";

const PAGE_SIZE = 5;

const availabilityRank: Record<Doctor["available"], number> = {
  today: 0,
  tomorrow: 1,
  "this-week": 2,
};

function applyFilters(list: Doctor[], q: string, f: Filters): Doctor[] {
  const ql = q.trim().toLowerCase();
  return list.filter((d) => {
    if (
      ql &&
      !`${d.name} ${d.speciality} ${d.qualifications} ${d.bio} ${d.city} ${d.location}`
        .toLowerCase()
        .includes(ql)
    )
      return false;
    if (f.specialities.length && !f.specialities.includes(d.specialityId))
      return false;
    if (f.city !== "Anywhere" && d.city !== f.city) return false;
    if (f.availability === "today" && d.available !== "today") return false;
    if (
      (f.availability === "this-week" || f.availability === "next-7") &&
      d.available !== "today" &&
      d.available !== "tomorrow" &&
      d.available !== "this-week"
    )
      return false;
    if (f.minRating && d.rating < f.minRating) return false;
    if (f.gender !== "any" && d.gender !== f.gender) return false;
    if (f.types.length && !f.types.some((t) => d.types.includes(t))) return false;
    return true;
  });
}

function sortList(list: Doctor[], sort: Sort): Doctor[] {
  if (sort === "rating") return [...list].sort((a, b) => b.rating - a.rating);
  if (sort === "availability")
    return [...list].sort(
      (a, b) =>
        availabilityRank[a.available] - availabilityRank[b.available] ||
        b.rating - a.rating
    );
  return list;
}

export function SearchResults() {
  const router = useRouter();
  const params = useSearchParams();

  const [q, setQ] = useState(params.get("q") ?? "");
  const [city, setCity] = useState(params.get("city") ?? "Anywhere");
  const [filters, setFilters] = useState<Filters>(() => {
    const sp = params.get("speciality");
    return {
      ...defaultFilters,
      specialities: sp ? [sp] : [],
      city: params.get("city") ?? "Anywhere",
    };
  });
  const [sort, setSort] = useState<Sort>("relevance");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  // Sync city between sticky search and sidebar
  useEffect(() => {
    setFilters((f) => (f.city === city ? f : { ...f, city }));
  }, [city]);
  useEffect(() => {
    if (filters.city !== city) setCity(filters.city);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.city]);

  // Skeleton shimmer on filter changes
  useEffect(() => {
    setLoading(true);
    setPage(1);
    const t = setTimeout(() => setLoading(false), 380);
    return () => clearTimeout(t);
  }, [q, filters, sort]);

  const filtered = useMemo(() => sortList(applyFilters(ALL, q, filters), sort), [q, filters, sort]);
  const total = filtered.length;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const submitSearch = () => {
    const sp = new URLSearchParams();
    if (q) sp.set("q", q);
    if (city && city !== "Anywhere") sp.set("city", city);
    router.replace(`/doctors${sp.toString() ? `?${sp}` : ""}`, { scroll: false });
  };

  const clearAll = () => {
    setFilters(defaultFilters);
    setQ("");
    setCity("Anywhere");
  };

  return (
    <>
      <StickySearch
        q={q}
        city={city}
        onQ={setQ}
        onCity={setCity}
        onSubmit={submitSearch}
      />

      <div className="max-w-7xl mx-auto px-6 pt-8 pb-20">
        <div className="flex items-end justify-between flex-wrap gap-4 mb-6">
          <div>
            <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight">
              {q ? <>Results for &ldquo;{q}&rdquo;</> : "All doctors"}
            </h1>
            <p className="mt-1 text-sm text-white/60">
              Showing <span className="text-white font-semibold">{total}</span>{" "}
              {total === 1 ? "doctor" : "doctors"}
              {city !== "Anywhere" && <> in {city}</>}
            </p>
          </div>

          {/* Mobile filter trigger */}
          <button
            onClick={() => setSheetOpen(true)}
            className="md:hidden inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-card border border-white/[0.06] text-sm hover:border-accent/40"
          >
            <SlidersHorizontal className="w-4 h-4" />
            Filters
          </button>
        </div>

        <div className="grid md:grid-cols-[260px_1fr] gap-6">
          {/* Desktop sidebar */}
          <aside className="hidden md:block">
            <div className="sticky top-[140px] bg-card border border-white/[0.06] rounded-[12px] p-5 max-h-[calc(100vh-160px)] overflow-y-auto">
              <FilterPanel
                filters={filters}
                onChange={setFilters}
                onClear={clearAll}
              />
            </div>
          </aside>

          {/* Results */}
          <section>
            {/* Sort bar */}
            <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-card border border-white/[0.06]">
                {(
                  [
                    { v: "relevance", l: "Relevance" },
                    { v: "rating", l: "Rating" },
                    { v: "availability", l: "Availability" },
                  ] as { v: Sort; l: string }[]
                ).map((opt) => (
                  <button
                    key={opt.v}
                    onClick={() => setSort(opt.v)}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition ${
                      sort === opt.v
                        ? "bg-accent text-black"
                        : "text-white/70 hover:text-white"
                    }`}
                  >
                    {opt.l}
                  </button>
                ))}
              </div>
              <p className="text-xs text-white/50">
                Page {safePage} of {pageCount}
              </p>
            </div>

            {/* List */}
            <div className="space-y-4">
              {loading
                ? Array.from({ length: 4 }).map((_, i) => (
                    <DoctorCardSkeleton key={i} />
                  ))
                : pageItems.length === 0
                ? <EmptyState onClear={clearAll} />
                : pageItems.map((d) => <DoctorCard key={d.id} doctor={d} />)}
            </div>

            {/* Pagination */}
            {!loading && pageCount > 1 && (
              <Pagination
                page={safePage}
                pageCount={pageCount}
                onPage={setPage}
              />
            )}
          </section>
        </div>
      </div>

      {/* Mobile sheet */}
      {sheetOpen && (
        <MobileSheet
          filters={filters}
          onChange={setFilters}
          onClear={clearAll}
          onClose={() => setSheetOpen(false)}
          total={total}
        />
      )}
    </>
  );
}

function EmptyState({ onClear }: { onClear: () => void }) {
  return (
    <div className="bg-card border border-white/[0.06] rounded-[12px] p-12 text-center">
      <div className="mx-auto grid place-items-center w-12 h-12 rounded-xl bg-input border border-white/[0.06] text-white/60 mb-4">
        <SearchX className="w-5 h-5" />
      </div>
      <h3 className="font-display font-semibold text-lg">No doctors found</h3>
      <p className="mt-1 text-sm text-white/60 max-w-sm mx-auto">
        Try adjusting your filters or removing some criteria to see more
        results.
      </p>
      <button
        onClick={onClear}
        className="mt-5 h-10 px-5 rounded-lg bg-accent text-black text-sm font-semibold hover:bg-accent-hover transition"
      >
        Clear all filters
      </button>
    </div>
  );
}

function Pagination({
  page,
  pageCount,
  onPage,
}: {
  page: number;
  pageCount: number;
  onPage: (n: number) => void;
}) {
  const pages = Array.from({ length: pageCount }, (_, i) => i + 1);
  return (
    <nav className="mt-8 flex items-center justify-center gap-1.5">
      <button
        onClick={() => onPage(Math.max(1, page - 1))}
        disabled={page === 1}
        className="grid place-items-center w-9 h-9 rounded-lg bg-card border border-white/[0.06] hover:border-accent/40 disabled:opacity-40 disabled:cursor-not-allowed"
        aria-label="Previous page"
      >
        <ChevronLeft className="w-4 h-4" />
      </button>
      {pages.map((p) => (
        <button
          key={p}
          onClick={() => onPage(p)}
          className={`min-w-9 h-9 px-3 rounded-lg text-sm font-medium transition ${
            p === page
              ? "bg-accent text-black"
              : "bg-card border border-white/[0.06] text-white/70 hover:border-accent/40"
          }`}
        >
          {p}
        </button>
      ))}
      <button
        onClick={() => onPage(Math.min(pageCount, page + 1))}
        disabled={page === pageCount}
        className="grid place-items-center w-9 h-9 rounded-lg bg-card border border-white/[0.06] hover:border-accent/40 disabled:opacity-40 disabled:cursor-not-allowed"
        aria-label="Next page"
      >
        <ChevronRight className="w-4 h-4" />
      </button>
    </nav>
  );
}

function MobileSheet({
  filters,
  onChange,
  onClear,
  onClose,
  total,
}: {
  filters: Filters;
  onChange: (f: Filters) => void;
  onClear: () => void;
  onClose: () => void;
  total: number;
}) {
  return (
    <div className="md:hidden fixed inset-0 z-50">
      <button
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-black/70 backdrop-blur-sm animate-in fade-in"
      />
      <div className="absolute inset-x-0 bottom-0 bg-card border-t border-white/[0.06] rounded-t-2xl max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.06]">
          <h3 className="font-display font-semibold">Filters</h3>
          <button
            onClick={onClose}
            aria-label="Close"
            className="grid place-items-center w-9 h-9 rounded-lg hover:bg-input"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-5">
          <FilterPanel filters={filters} onChange={onChange} onClear={onClear} />
        </div>
        <div className="p-4 border-t border-white/[0.06]">
          <button
            onClick={onClose}
            className="w-full h-12 rounded-xl bg-accent text-black font-semibold text-sm hover:bg-accent-hover transition shadow-[0_0_0_1px_rgba(45,212,191,0.4),0_8px_24px_-8px_rgba(45,212,191,0.6)]"
          >
            Show {total} doctors
          </button>
        </div>
      </div>
    </div>
  );
}
