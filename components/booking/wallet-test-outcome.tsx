import { testScenarioLabels, type TestScenario } from "@/lib/booking/types";

const scenarios: TestScenario[] = [
  "success",
  "delayed",
  "cancelled",
  "insufficient",
];

export function TestOutcome({
  value,
  onChange,
  disabled,
}: {
  value: TestScenario;
  onChange: (scenario: TestScenario) => void;
  disabled?: boolean;
}) {
  return (
    <label className="pf-test-outcome">
      <span>Test outcome</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value as TestScenario)}
        disabled={disabled}
      >
        {scenarios.map((scenario) => (
          <option key={scenario} value={scenario}>
            {testScenarioLabels[scenario]}
          </option>
        ))}
      </select>
    </label>
  );
}
