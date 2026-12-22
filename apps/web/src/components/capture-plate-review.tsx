import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { CaptureDirection } from "@/hooks/use-inspection";
import type { AnprResult } from "@/lib/api";

export function CapturePlateReview({
  direction,
  result,
  verification,
}: {
  direction: CaptureDirection;
  result: AnprResult | undefined;
  verification?: {
    onEdit: () => void;
    onVerify: (plate: string) => void;
    disabled: boolean;
    choices: string[];
    multiple: boolean;
  };
}) {
  const label = direction === "entry" ? "Entry" : "Exit";
  const choices =
    verification?.choices ??
    result?.detections.map((item) => item.plate_text) ??
    [];
  const multiple = verification?.multiple || choices.length > 1;
  const [plate, setPlate] = useState(
    !multiple && choices.length ? choices[0] : "",
  );
  const [prepared, setPrepared] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  return (
    <form
      className="capture-plate-review"
      aria-label={`${label} plate review`}
      onSubmit={(event) => {
        event.preventDefault();
        const normalized = plate.toUpperCase().replace(/[\s-]/g, "");
        if (
          !/^[A-Za-z0-9\s-]+$/.test(plate) ||
          !/^[A-Z]{1,3}[0-9]{1,4}[A-Z]{0,3}$/.test(normalized)
        ) {
          setError("Enter 1–3 letters, 1–4 digits and up to 3 ending letters.");
          setPrepared(null);
          return;
        }
        setError(null);
        setPlate(normalized);
        if (verification) verification.onVerify(normalized);
        else setPrepared(normalized);
      }}
    >
      {multiple && (
        <div className="capture-plate-choices">
          <p>
            Multiple plates detected. Choose one or enter the correct plate.
          </p>
          {choices.filter(Boolean).map((text, index) => (
            <Button
              key={index}
              type="button"
              variant="outline"
              size="sm"
              disabled={verification?.disabled}
              onClick={() => {
                verification?.onEdit();
                setPlate(text);
                setPrepared(null);
                setError(null);
                input.current?.focus();
              }}
            >
              Select {text}
            </Button>
          ))}
        </div>
      )}
      <FieldGroup>
        <Field data-invalid={Boolean(error)}>
          <FieldLabel htmlFor="capture-plate">{label} plate</FieldLabel>
          <Input
            ref={input}
            id="capture-plate"
            value={plate}
            disabled={verification?.disabled}
            maxLength={32}
            required
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-invalid={Boolean(error)}
            aria-describedby="capture-plate-help capture-plate-error"
            onChange={(event) => {
              verification?.onEdit();
              setPlate(event.target.value);
              setPrepared(null);
              setError(null);
            }}
          />
          <FieldDescription id="capture-plate-help">
            {verification
              ? "Check the plate on the vehicle before verifying."
              : "Correct the recognized plate or type it manually."}
          </FieldDescription>
          <p id="capture-plate-error" role={error ? "alert" : undefined}>
            {error}
          </p>
        </Field>
      </FieldGroup>
      <Button
        type="submit"
        variant={verification ? "default" : "outline"}
        disabled={verification?.disabled}
      >
        {verification ? "Verify plate" : `Use ${direction} plate`}
      </Button>
      {prepared && (
        <p role="status">
          {label} plate ready: <strong>{prepared}</strong>
        </p>
      )}
      {!verification && (
        <p className="capture-preparation-note">
          Plate review only. No parking visit is recorded.
        </p>
      )}
    </form>
  );
}
