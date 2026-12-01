import { Suspense } from "react";
import { ChevronDown, MapPin, Search } from "lucide-react";
import { type DirectoryScope } from "@/lib/booking/search";

function LocationField({ cities }: { cities?: string[] }) {
  return (
    <label className="market-search-field">
      <span>Location</span>
      <span className="market-input market-select">
        <MapPin size={17} aria-hidden="true" />
        <select name="city" defaultValue="" disabled={!cities}>
          <option value="">{cities ? "All cities" : "Loading locations…"}</option>
          {cities?.map((city) => <option value={city} key={city}>{city}</option>)}
        </select>
        <ChevronDown size={15} aria-hidden="true" />
      </span>
    </label>
  );
}

async function AvailableLocations({ cities }: { cities: Promise<string[]> }) {
  const locations = await cities;
  return locations.length > 0 ? <LocationField cities={locations} /> : null;
}

export function DirectorySearch({
  cities,
  scope,
}: {
  cities: Promise<string[]>;
  scope: DirectoryScope;
}) {
  return (
    <form
      className="market-search"
      method="get"
      action={scope === "public" ? "/find-care" : "/doctors"}
      role="search"
      aria-label="Doctor search"
    >
      <label className="market-search-field">
        <span>Doctor or speciality</span>
        <span className="market-input">
          <Search size={18} aria-hidden="true" />
          <input
            name="q"
            type="search"
            placeholder="Name or clinic"
            maxLength={120}
          />
        </span>
      </label>
      <Suspense fallback={<LocationField />}>
        <AvailableLocations cities={cities} />
      </Suspense>
      <button type="submit" className="market-cta">
        Find a doctor
      </button>
    </form>
  );
}
