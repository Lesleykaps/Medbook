import { ChevronDown, MapPin, Search } from "lucide-react";
import { type DirectoryScope } from "@/lib/booking/search";

export function DirectorySearch({
  cities,
  scope,
}: {
  cities: string[];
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
      {cities.length > 0 && (
        <label className="market-search-field">
          <span>Location</span>
          <span className="market-input market-select">
            <MapPin size={17} aria-hidden="true" />
            <select name="city" defaultValue="">
              <option value="">All cities</option>
              {cities.map((city) => (
                <option value={city} key={city}>
                  {city}
                </option>
              ))}
            </select>
            <ChevronDown size={15} aria-hidden="true" />
          </span>
        </label>
      )}
      <button type="submit" className="market-cta">
        Find a doctor
      </button>
    </form>
  );
}
