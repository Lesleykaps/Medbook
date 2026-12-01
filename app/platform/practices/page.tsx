import { DirectoryRegister } from "@/components/platform/register";
export const metadata = { title: "Practices" };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string; q?: string }>;
}) {
  return <DirectoryRegister kind="practices" params={await searchParams} />;
}
