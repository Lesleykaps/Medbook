import Image from "next/image";
import {
  clinicDate,
  timeLabel,
  type DirectoryProfile,
} from "@/lib/booking/types";

export function Portrait({
  p,
  large = false,
  sizes,
}: {
  p: DirectoryProfile;
  large?: boolean;
  sizes?: string;
}) {
  return (
    <div className={"care-portrait" + (large ? " large" : "")}>
      {p.portrait ? (
        <Image
          src={p.portrait}
          alt=""
          width={large ? 640 : 240}
          height={large ? 480 : 240}
          sizes={sizes ?? (large ? "(max-width: 650px) 94vw, 400px" : "120px")}
        />
      ) : (
        <span aria-hidden="true">
          {p.doctor
            .replace(/^Dr\.?\s*/, "")
            .split(" ")
            .map((s) => s[0])
            .join("")}
        </span>
      )}
    </div>
  );
}

export function Availability({ p }: { p: DirectoryProfile }) {
  if (!p.next_open) return <>No available times</>;
  return (
    <time dateTime={p.next_open}>
      {clinicDate(p.next_open, {
        weekday: "short",
        day: "numeric",
        month: "short",
      })}{" "}
      · {timeLabel(p.next_open)}
    </time>
  );
}
