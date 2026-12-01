"use client";

import { ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef } from "react";
import {
  resultsUrl,
  type DirectoryScope,
  type DirectoryFields,
} from "@/lib/booking/search";

type Option = { value: string; label: string };
type FilterProps = {
  fields: DirectoryFields;
  scope: DirectoryScope;
  cities: string[];
  languages: string[];
  aidPlans: string[];
  specialities: Option[];
};

function Field({
  name,
  label,
  value,
  options,
}: {
  name: string;
  label: string;
  value: string;
  options: Option[];
}) {
  const id = useId();
  return (
    <div className="dd-field">
      <label htmlFor={id}>{label}</label>
      <span className="dd-select">
        <select
          id={id}
          name={name}
          defaultValue={
            options.find((o) => o.value.toLowerCase() === value.toLowerCase())
              ?.value ?? value
          }
        >
          {value &&
            !options.some(
              (o) => o.value.toLowerCase() === value.toLowerCase(),
            ) && <option value={value}>{value}</option>}
          {options.map((o) => (
            <option value={o.value} key={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown size={16} aria-hidden="true" />
      </span>
    </div>
  );
}

function FilterForm({
  fields,
  scope,
  cities,
  specialities,
  languages,
  aidPlans,
  onClose,
}: FilterProps & { onClose?: () => void }) {
  const router = useRouter();
  const feeId = useId();
  return (
    <form
      action={scope === "public" ? "/find-care" : "/doctors"}
      method="get"
      className="dd-filter-form"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        onClose?.();
        router.push(
          resultsUrl(
            {
              ...fields,
              language: String(data.get("language") ?? ""),
              aid: String(data.get("aid") ?? ""),
              maxFee: String(data.get("maxFee") ?? ""),
              when: String(data.get("when") ?? ""),
              city: String(data.get("city") ?? ""),
              speciality: String(data.get("speciality") ?? ""),
            },
            1,
            scope,
          ),
        );
      }}
    >
      {fields.q && <input type="hidden" name="q" value={fields.q} />}
      {fields.sort && <input type="hidden" name="sort" value={fields.sort} />}
      <Field
        name="city"
        label="City"
        value={fields.city}
        options={[
          { value: "", label: "All cities" },
          ...cities.map((city) => ({ value: city, label: city })),
        ]}
      />
      <Field
        name="speciality"
        label="Speciality"
        value={fields.speciality}
        options={[{ value: "", label: "All specialities" }, ...specialities]}
      />
      <Field
        name="language"
        label="Language"
        value={fields.language ?? ""}
        options={[
          { value: "", label: "All languages" },
          ...languages.map((value) => ({ value, label: value })),
        ]}
      />
      {aidPlans.length > 0 || fields.aid ? (
        <Field
          name="aid"
          label="Medical aid"
          value={fields.aid ?? ""}
          options={[
            { value: "", label: "Any plan" },
            ...aidPlans.map((value) => ({ value, label: value })),
          ]}
        />
      ) : null}
      <div className="dd-field">
        <label htmlFor={feeId}>Maximum fee (USD)</label>
        <input
          id={feeId}
          type="number"
          min="0"
          max="99999"
          step="1"
          name="maxFee"
          defaultValue={fields.maxFee ?? ""}
        />
      </div>
      <Field
        name="when"
        label="Availability"
        value={fields.when ?? ""}
        options={[
          { value: "", label: "Any time" },
          { value: "week", label: "Within 7 days" },
        ]}
      />
      <div className="dd-filter-actions">
        <button type="submit" className="dd-button dd-secondary">
          Apply filters
        </button>
        <button
          type="button"
          className="dd-text"
          onClick={(event) => {
            const form = event.currentTarget.form!;
            for (const field of form.querySelectorAll<
              HTMLInputElement | HTMLSelectElement
            >("select,input[type=number]"))
              field.value = "";
            onClose?.();
            router.push(
              resultsUrl(
                {
                  ...fields,
                  city: "",
                  speciality: "",
                  language: "",
                  aid: "",
                  maxFee: "",
                  when: "",
                },
                1,
                scope,
              ),
            );
          }}
        >
          Reset filters
        </button>
      </div>
    </form>
  );
}

export function DoctorFilters(props: FilterProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 830px)");
    const closeOnDesktop = () => {
      if (desktop.matches) dialog.current?.close();
    };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);
  const count = [
    props.fields.city,
    props.fields.speciality,
    props.fields.language,
    props.fields.aid,
    props.fields.maxFee,
    props.fields.when,
  ].filter(Boolean).length;
  return (
    <>
      <aside className="dd-rail" aria-labelledby="dd-filters-title">
        <h2 id="dd-filters-title">
          <SlidersHorizontal size={19} aria-hidden="true" /> Filters
        </h2>
        <FilterForm {...props} />
      </aside>
      <div className="dd-mobile-filters">
        <button
          className="dd-button dd-secondary"
          type="button"
          aria-haspopup="dialog"
          onClick={() => {
            dialog.current?.querySelector("form")?.reset();
            dialog.current?.showModal();
          }}
        >
          <SlidersHorizontal size={17} aria-hidden="true" /> Filters
          {count ? " (" + count + ")" : ""}
        </button>
        <dialog
          ref={dialog}
          className="dd-sheet"
          aria-labelledby="dd-sheet-title"
        >
          <header>
            <h2 id="dd-sheet-title">Filter doctors</h2>
            <button
              type="button"
              className="dd-icon"
              aria-label="Close filters"
              onClick={() => dialog.current?.close()}
            >
              <X size={20} />
            </button>
          </header>
          <FilterForm {...props} onClose={() => dialog.current?.close()} />
        </dialog>
      </div>
    </>
  );
}

export function DoctorSort({
  fields,
  scope,
}: {
  fields: DirectoryFields;
  scope: DirectoryScope;
}) {
  const router = useRouter();
  return (
    <label className="dd-sort">
      <span>Sort by</span>
      <span className="dd-select">
        <select
          aria-label="Sort by"
          value={fields.sort === "fee" ? "fee" : "soonest"}
          onChange={(event) => {
            router.push(
              resultsUrl({ ...fields, sort: event.target.value }, 1, scope),
            );
          }}
        >
          <option value="soonest">Soonest available</option>
          <option value="fee">Lowest fee</option>
        </select>
        <ChevronDown size={15} aria-hidden="true" />
      </span>
    </label>
  );
}
