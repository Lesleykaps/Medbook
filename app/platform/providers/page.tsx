import { DirectoryRegister } from "@/components/platform/register";
export const metadata = { title: "Practitioners" };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string; q?: string }>;
}) {
  return <DirectoryRegister kind="providers" params={await searchParams} />;
}
