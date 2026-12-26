import { AuthCard } from "@/components/v2/auth-card";
import { AdminNav } from "@/components/v2/admin-nav";
import { adminPage } from "@/lib/v2/admin-page";
import { marketplaceConfiguration } from "@/lib/v2/platform-admin";

export const dynamic = "force-dynamic";
export default async function AdminMarketplace({searchParams}:{searchParams:Promise<{saved?:string;error?:string}>}) {
  const query = await searchParams;
  const {categories,specialties} = await adminPage("operations",marketplaceConfiguration);
  return <AuthCard wide eyebrow="MedBook administration" title="Marketplace configuration" description="Manage care categories, specialties and the minimum number of clean credentials required before verification. These controls cannot bypass human review."
    notice={query.saved ? "Marketplace change recorded." : undefined} error={query.error}>
    <AdminNav /><h2>Categories</h2>
    {categories.map(item=><article className="v2-review" key={item.id}><h3>{item.name}</h3><p>{item.slug} · {item.active ? "active" : "hidden"} · {item.required_clean_credentials} clean credential(s) required</p>
      <div className="v2-action-row"><form className="v2-form" action="/api/v2/platform/catalog" method="post">
        <input type="hidden" name="catalogAction" value="category-status" /><input type="hidden" name="id" value={item.id} /><input type="hidden" name="active" value={item.active ? "false" : "true"} />
        <label>Change reason<input name="note" minLength={10} maxLength={1000} required /></label><button type="submit">{item.active ? "Hide category" : "Restore category"}</button></form>
        <form className="v2-form" action="/api/v2/platform/catalog" method="post"><input type="hidden" name="catalogAction" value="requirement" /><input type="hidden" name="id" value={item.id} />
          <label>Clean credentials required<select name="count" defaultValue={item.required_clean_credentials}><option value="1">1</option><option value="2">2</option><option value="3">3</option></select></label>
          <label>Change reason<input name="note" minLength={10} maxLength={1000} required /></label><button type="submit">Save requirement</button></form></div>
    </article>)}
    <details><summary>Add a category</summary><form className="v2-form" action="/api/v2/platform/catalog" method="post"><input type="hidden" name="catalogAction" value="category-create" />
      <label>Name<input name="name" minLength={2} maxLength={120} required /></label><label>URL slug<input name="slug" pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={80} required /></label>
      <label>Reason<input name="note" minLength={10} maxLength={1000} required /></label><button type="submit">Add category</button></form></details>
    <h2>Specialties</h2>{specialties.map(item=><article className="v2-review" key={item.id}><h3>{item.name}</h3><p>{categories.find(c=>c.id===item.profession_id)?.name} · {item.active ? "active" : "hidden"}</p>
      <form className="v2-form" action="/api/v2/platform/catalog" method="post"><input type="hidden" name="catalogAction" value="specialty-status" /><input type="hidden" name="id" value={item.id} />
        <input type="hidden" name="active" value={item.active ? "false" : "true"} /><label>Change reason<input name="note" minLength={10} maxLength={1000} required /></label>
        <button type="submit">{item.active ? "Hide specialty" : "Restore specialty"}</button></form></article>)}
    <details><summary>Add a specialty</summary><form className="v2-form" action="/api/v2/platform/catalog" method="post"><input type="hidden" name="catalogAction" value="specialty-create" />
      <label>Category<select name="professionId">{categories.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>Name<input name="name" minLength={2} maxLength={120} required /></label><label>URL slug<input name="slug" pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={80} required /></label>
      <label>Reason<input name="note" minLength={10} maxLength={1000} required /></label><button type="submit">Add specialty</button></form></details>
  </AuthCard>;
}
