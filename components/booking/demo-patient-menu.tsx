"use client";

import dynamic from "next/dynamic";

// Only the fictional workspace needs the role switcher and its menu library.
export const DemoPatientMenu = dynamic(() =>
  import("./patient-menu").then((module) => module.PatientMenu),
);
