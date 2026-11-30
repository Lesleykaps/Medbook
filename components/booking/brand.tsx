import Link from "next/link";

export function BrandName({
  product = "MedBook",
}: {
  product?: "MedBook" | "MedBook Pro" | "MedBook Admin";
}) {
  return (
    <span className="brand-lockup">
      {/* The approved vector has its own intrinsic size and does not need image optimization. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/mark.svg" width="35" height="34" alt="" />
      <span>
        MedBook
        {product !== "MedBook" && (
          <span className="brand-edition"> {product.slice(8)}</span>
        )}
      </span>
    </span>
  );
}
export function MedbookBrand({
  href = "/",
  product = "MedBook",
}: {
  href?: string;
  product?: "MedBook" | "MedBook Pro" | "MedBook Admin";
}) {
  return (
    <Link className="brand-home" href={href} aria-label={product + " home"}>
      <BrandName product={product} />
    </Link>
  );
}
