import Link from "next/link";

export function MedbookBrand({ href = "/" }: { href?: string }) {
  return (
    <Link className="care-brand" href={href} aria-label="MedBook home">
      <span className="care-brand-symbol" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </span>
      <span>MedBook</span>
    </Link>
  );
}
