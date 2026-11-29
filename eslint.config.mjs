import { defineConfig, globalIgnores } from "eslint/config";
import next from "eslint-config-next/core-web-vitals";
export default defineConfig([
  ...next,
  globalIgnores([".next/**", ".medbook/**", "next-env.d.ts"]),
  // Existing prototype screens predate the React compiler checks.
  {
    files: [
      "components/admin/**/*.tsx",
      "components/doctor/**/*.tsx",
      "components/doctors/**/*.tsx",
      "components/home/**/*.tsx",
      "components/layout/**/*.tsx",
    ],
    rules: {
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/purity": "off",
      "react-hooks/refs": "off",
      "react-hooks/static-components": "off",
    },
  },
]);
