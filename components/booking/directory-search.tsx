import Link from "next/link";
import { ChevronDown, Search } from "lucide-react";
import { Button } from "@/components/ui/foundations";
import type { searchFields } from "@/lib/booking/search";

type Option = { id: string; label: string };
type Fields = ReturnType<typeof searchFields>;

function Choice({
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
  const selected =
    options.find((option) => option.id.toLowerCase() === value.toLowerCase())
      ?.id ?? "";
  return (
    <label className="ui-field">
      <span>{label}</span>
      <span className="native-select">
        <select name={name} defaultValue={selected}>
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown size={16} aria-hidden="true" />
      </span>
    </label>
  );
}

export function DirectorySearch({
  cities,
  specialities,
  fields,
}: {
  cities: string[] | null;
  specialities: Option[];
  fields?: Fields;
}) {
  return (
    <form
      method="get"
      action="/doctors"
      className={
        fields ? "directory-form filters-form" : "directory-form home-form"
      }
      role="search"
      aria-label="Doctor search"
    >
      <label className="ui-field">
        <span>Doctor or speciality</span>
        <span className="search-input">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            name="q"
            maxLength={120}
            defaultValue={fields?.q}
            placeholder="Name, speciality or clinic"
          />
        </span>
      </label>
      {cities && (
        <Choice
          name="city"
          label="City"
          value={fields?.city ?? ""}
          options={[
            { id: "", label: "All locations" },
            ...cities.map((city) => ({ id: city, label: city })),
          ]}
        />
      )}
      {fields && (
        <>
          <Choice
            name="speciality"
            label="Speciality"
            value={fields.speciality}
            options={[{ id: "", label: "All specialities" }, ...specialities]}
          />
          <Choice
            name="sort"
            label="Sort by"
            value={fields.sort}
            options={[
              { id: "", label: "Directory order" },
              { id: "soonest", label: "Earliest appointment" },
              { id: "fee", label: "Lowest fee" },
            ]}
          />
        </>
      )}
      <Button type="submit">
        {fields ? "Update results" : "Find a doctor"}
      </Button>
      {!cities && (
        <p className="search-hint">
          Sign in to see your clinic’s doctors and available times.
        </p>
      )}
      {fields && (
        <Link className="ui-link" href="/doctors">
          Clear filters
        </Link>
      )}
    </form>
  );
}
