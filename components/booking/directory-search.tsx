"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, MapPin, Search } from "lucide-react";
import {
  Button,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
  Select,
  SelectValue,
} from "react-aria-components";
import type { searchFields } from "@/lib/booking/search";

type Option = { id: string; label: string };
type Fields = ReturnType<typeof searchFields>;

function Choice({
  name,
  label,
  value,
  options,
  location = false,
}: {
  name: string;
  label: string;
  value: string;
  options: Option[];
  location?: boolean;
}) {
  const [selected, setSelected] = useState(
    () =>
      options.find((option) => option.id.toLowerCase() === value.toLowerCase())
        ?.id ?? "__all",
  );
  return (
    <Select
      className="care-choice"
      selectedKey={selected}
      onSelectionChange={(key) => setSelected(String(key))}
    >
      <Label className="care-choice-label">{label}</Label>
      <input
        type="hidden"
        name={name}
        value={selected === "__all" ? "" : selected}
      />
      <Button className="care-choice-button">
        {location && <MapPin size={18} aria-hidden="true" />}
        <SelectValue />
        <ChevronDown size={16} aria-hidden="true" />
      </Button>
      <Popover className="care-options" offset={5} placement="bottom start">
        <ListBox items={options}>
          {(item) => (
            <ListBoxItem
              id={item.id}
              textValue={item.label}
              className="care-option"
            >
              {({ isSelected }) => (
                <>
                  {item.label}
                  {isSelected && <Check size={16} aria-hidden="true" />}
                </>
              )}
            </ListBoxItem>
          )}
        </ListBox>
      </Popover>
    </Select>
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
  const home = !fields;
  return (
    <form
      method="get"
      action="/doctors"
      className={home ? "care-search-home" : "care-search-filters"}
      role="search"
      aria-label="Doctor search"
    >
      <label className="care-query">
        <span>Doctor or speciality</span>
        <span className="care-query-input">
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
      {cities ? (
        <Choice
          name="city"
          label="City"
          value={fields?.city ?? ""}
          location
          options={[
            { id: "__all", label: "All locations" },
            ...cities.map((city) => ({ id: city, label: city })),
          ]}
        />
      ) : (
        <p className="care-search-hint">
          Sign in to see your clinic’s doctors and available times.
        </p>
      )}
      {fields && (
        <>
          <Choice
            name="speciality"
            label="Speciality"
            value={fields.speciality}
            options={[
              { id: "__all", label: "All specialities" },
              ...specialities,
            ]}
          />
          <Choice
            name="sort"
            label="Sort by"
            value={fields.sort}
            options={[
              { id: "__all", label: "Directory order" },
              { id: "soonest", label: "Earliest appointment" },
              { id: "fee", label: "Lowest fee" },
            ]}
          />
        </>
      )}
      <button className="care-submit" type="submit">
        <Search size={18} aria-hidden="true" />
        {home ? "Find a doctor" : "Update results"}
      </button>
      {!home && (
        <Link className="care-clear" href="/doctors">
          Clear filters
        </Link>
      )}
    </form>
  );
}
