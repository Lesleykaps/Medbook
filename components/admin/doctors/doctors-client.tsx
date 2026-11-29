"use client";

import { useState } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Dialog, Modal, ModalOverlay } from "react-aria-components";
import { MoreHorizontal, Plus, RotateCcw, Search, X } from "lucide-react";
import { useToast } from "@/components/doctor/toast";
import { specialities } from "@/lib/data";
import { buildAdminDoctors, type AdminDoctor, type AdminStatus } from "./mock";

type DirectoryDialog =
  | { mode: "add" }
  | { mode: "edit" | "view" | "remove"; doctor: AdminDoctor };

const statusNames: Record<AdminStatus, string> = {
  active: "Active",
  pending: "Pending",
  suspended: "Suspended",
};
const cities = ["Harare", "Bulawayo", "Mutare", "Gweru", "Masvingo"];

function DoctorForm({
  doctor,
  onSave,
  onClose,
}: {
  doctor?: AdminDoctor;
  onSave: (doctor: AdminDoctor) => void;
  onClose: () => void;
}) {
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get("name")).trim();
    const speciality = specialities.find(
      (item) => item.id === fields.get("speciality"),
    );
    if (!speciality || !name) return;
    const id = doctor?.id ?? crypto.randomUUID();
    const base = doctor ?? {
      id,
      slug: id,
      status: "pending",
      qualifications: "",
      rating: 0,
      reviews: 0,
      fee: { min: 30, max: 50, currency: "USD" },
      available: "this-week",
      gender: "female",
      languages: ["English"],
      types: ["In-person"],
      bio: "",
      patients: 0,
      joinedAt: new Date().toISOString().slice(0, 10),
    };
    onSave({
      ...base,
      name,
      email: String(fields.get("email")).trim(),
      phone: String(fields.get("phone")).trim(),
      speciality: speciality.name,
      specialityId: speciality.id,
      city: String(fields.get("city")),
      location: String(fields.get("clinic")).trim(),
      avatar: name
        .replace(/^Dr\.?\s+/i, "")
        .split(/\s+/)
        .map((part) => part[0])
        .slice(0, 2)
        .join("")
        .toUpperCase(),
    });
  }
  const cityOptions =
    doctor && !cities.includes(doctor.city) ? [...cities, doctor.city] : cities;
  return (
    <form onSubmit={submit}>
      <div className="staff-directory-form">
        <label>
          Full name
          <input required name="name" defaultValue={doctor?.name} />
        </label>
        <div>
          <label>
            Email
            <input
              type="email"
              required
              name="email"
              defaultValue={doctor?.email}
            />
          </label>
          <label>
            Phone
            <input
              type="tel"
              required
              name="phone"
              defaultValue={doctor?.phone}
            />
          </label>
        </div>
        <div>
          <label>
            Speciality
            <select name="speciality" defaultValue={doctor?.specialityId}>
              {specialities.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            City
            <select name="city" defaultValue={doctor?.city}>
              {cityOptions.map((city) => (
                <option key={city}>{city}</option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Clinic
          <input name="clinic" required defaultValue={doctor?.location} />
        </label>
      </div>
      <footer>
        <button type="button" className="staff-secondary" onClick={onClose}>
          Cancel
        </button>
        <button className="staff-primary">
          {doctor ? "Save changes" : "Add doctor"}
        </button>
      </footer>
    </form>
  );
}

export function DoctorsClient() {
  const [doctors, setDoctors] = useState(buildAdminDoctors);
  const [query, setQuery] = useState("");
  const [speciality, setSpeciality] = useState("all");
  const [status, setStatus] = useState("all");
  const [dialog, setDialog] = useState<DirectoryDialog | null>(null);
  const { show } = useToast();
  const filtered = doctors.filter(
    (doctor) =>
      doctor.name.toLowerCase().includes(query.trim().toLowerCase()) &&
      (speciality === "all" || doctor.specialityId === speciality) &&
      (status === "all" || doctor.status === status),
  );
  function setDoctorStatus(doctor: AdminDoctor, value: AdminStatus) {
    setDoctors((previous) =>
      previous.map((entry) =>
        entry.id === doctor.id ? { ...entry, status: value } : entry,
      ),
    );
    show(doctor.name + " is now " + value + ".");
  }
  function save(doctor: AdminDoctor) {
    setDoctors((previous) =>
      dialog?.mode === "edit"
        ? previous.map((entry) => (entry.id === doctor.id ? doctor : entry))
        : [doctor, ...previous],
    );
    show(
      dialog?.mode === "edit"
        ? "Sample doctor updated."
        : "Sample doctor added for verification.",
    );
    setDialog(null);
  }
  const current = dialog && "doctor" in dialog ? dialog.doctor : undefined;
  const title =
    dialog?.mode === "view"
      ? current?.name
      : dialog?.mode === "remove"
        ? "Remove doctor?"
        : dialog?.mode === "edit"
          ? "Edit doctor"
          : "Add doctor";

  return (
    <>
      <header className="staff-pagehead">
        <div>
          <h1>Doctors</h1>
          <p>
            {doctors.length} doctors ·{" "}
            {doctors.filter((doctor) => doctor.status === "active").length}{" "}
            active ·{" "}
            {doctors.filter((doctor) => doctor.status === "pending").length}{" "}
            pending ·{" "}
            {doctors.filter((doctor) => doctor.status === "suspended").length}{" "}
            suspended
          </p>
        </div>
        <button
          className="staff-primary"
          onClick={() => setDialog({ mode: "add" })}
        >
          <Plus size={16} />
          Add doctor
        </button>
      </header>
      <section
        className="staff-panel staff-directory"
        aria-label="Doctor directory"
      >
        <div className="staff-panel-head">
          <h2>Doctor directory</h2>
          <span className="staff-count" aria-live="polite">
            {filtered.length} {filtered.length === 1 ? "doctor" : "doctors"}
          </span>
        </div>
        <div className="staff-filters">
          <label className="staff-filter-search">
            <Search size={17} />
            <input
              type="search"
              placeholder="Search by name"
              aria-label="Search doctors"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <label className="staff-filter-status">
            <select
              aria-label="Filter by speciality"
              value={speciality}
              onChange={(e) => setSpeciality(e.target.value)}
            >
              <option value="all">All specialities</option>
              {specialities.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="staff-filter-status">
            <select
              aria-label="Filter by status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="all">All statuses</option>
              {Object.entries(statusNames).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {(query || speciality !== "all" || status !== "all") && (
            <button
              className="staff-secondary"
              onClick={() => {
                setQuery("");
                setSpeciality("all");
                setStatus("all");
              }}
            >
              <RotateCcw size={14} />
              Reset
            </button>
          )}
        </div>
        {filtered.length ? (
          <div className="staff-table-wrap">
            <table className="staff-register" aria-label="Doctors">
              <thead>
                <tr>
                  <th scope="col">Doctor</th>
                  <th scope="col" className="staff-secondary-col">
                    Clinic
                  </th>
                  <th scope="col" className="staff-secondary-col">
                    Patients
                  </th>
                  <th scope="col">Status</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((doctor) => (
                  <tr key={doctor.id}>
                    <th scope="row">
                      <button
                        className="staff-patient-link"
                        onClick={() => setDialog({ mode: "view", doctor })}
                      >
                        <strong>{doctor.name}</strong>
                        <small>{doctor.speciality}</small>
                      </button>
                    </th>
                    <td className="staff-secondary-col">
                      {doctor.location}
                      <small>{doctor.city}</small>
                    </td>
                    <td className="staff-secondary-col">{doctor.patients}</td>
                    <td>
                      <span
                        className={
                          "staff-status staff-directory-" + doctor.status
                        }
                      >
                        {statusNames[doctor.status]}
                      </span>
                    </td>
                    <td>
                      <DropdownMenu.Root>
                        <DropdownMenu.Trigger
                          className="staff-actions-trigger"
                          aria-label={"Actions for " + doctor.name}
                        >
                          <MoreHorizontal size={18} />
                        </DropdownMenu.Trigger>
                        <DropdownMenu.Portal>
                          <DropdownMenu.Content
                            className="staff-workspace-menu staff-actions-menu"
                            align="end"
                            sideOffset={4}
                          >
                            <DropdownMenu.Item
                              onSelect={() =>
                                setDialog({ mode: "view", doctor })
                              }
                            >
                              View details
                            </DropdownMenu.Item>
                            <DropdownMenu.Item
                              onSelect={() =>
                                setDialog({ mode: "edit", doctor })
                              }
                            >
                              Edit doctor
                            </DropdownMenu.Item>
                            {doctor.status !== "active" && (
                              <DropdownMenu.Item
                                onSelect={() =>
                                  setDoctorStatus(doctor, "active")
                                }
                              >
                                Approve
                              </DropdownMenu.Item>
                            )}
                            {doctor.status !== "suspended" && (
                              <DropdownMenu.Item
                                onSelect={() =>
                                  setDoctorStatus(doctor, "suspended")
                                }
                              >
                                Suspend
                              </DropdownMenu.Item>
                            )}
                            <DropdownMenu.Item
                              onSelect={() =>
                                setDialog({ mode: "remove", doctor })
                              }
                            >
                              Remove
                            </DropdownMenu.Item>
                          </DropdownMenu.Content>
                        </DropdownMenu.Portal>
                      </DropdownMenu.Root>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="staff-empty">No doctors match your filters.</p>
        )}
      </section>
      {dialog && (
        <ModalOverlay
          isOpen
          onOpenChange={(open) => {
            if (!open) setDialog(null);
          }}
          isDismissable
          className="staff-dialog-overlay"
        >
          <Modal className="staff-dialog-modal">
            <Dialog aria-label={title} className="staff-dialog">
              <header>
                <h2>{title}</h2>
                <button
                  aria-label="Close dialog"
                  onClick={() => setDialog(null)}
                >
                  <X size={18} />
                </button>
              </header>
              {dialog.mode === "add" || dialog.mode === "edit" ? (
                <DoctorForm
                  doctor={current}
                  onSave={save}
                  onClose={() => setDialog(null)}
                />
              ) : dialog.mode === "view" && current ? (
                <dl className="staff-detail-fields">
                  <div>
                    <dt>Status</dt>
                    <dd>{statusNames[current.status]}</dd>
                  </div>
                  <div>
                    <dt>Speciality</dt>
                    <dd>{current.speciality}</dd>
                  </div>
                  <div>
                    <dt>Clinic</dt>
                    <dd>
                      {current.location}, {current.city}
                    </dd>
                  </div>
                  <div>
                    <dt>Email</dt>
                    <dd>{current.email}</dd>
                  </div>
                  <div>
                    <dt>Phone</dt>
                    <dd>{current.phone}</dd>
                  </div>
                  <div>
                    <dt>Rating</dt>
                    <dd>
                      {current.reviews
                        ? current.rating.toFixed(1) +
                          " (" +
                          current.reviews +
                          " reviews)"
                        : "No reviews"}
                    </dd>
                  </div>
                  <div>
                    <dt>Patients</dt>
                    <dd>{current.patients}</dd>
                  </div>
                </dl>
              ) : (
                current && (
                  <>
                    <p>Remove {current.name} from this sample directory?</p>
                    <footer>
                      <button
                        className="staff-secondary"
                        onClick={() => setDialog(null)}
                      >
                        Keep doctor
                      </button>
                      <button
                        className="staff-primary"
                        onClick={() => {
                          setDoctors((previous) =>
                            previous.filter((entry) => entry.id !== current.id),
                          );
                          setDialog(null);
                          show("Sample doctor removed.");
                        }}
                      >
                        Remove doctor
                      </button>
                    </footer>
                  </>
                )
              )}
            </Dialog>
          </Modal>
        </ModalOverlay>
      )}
    </>
  );
}
