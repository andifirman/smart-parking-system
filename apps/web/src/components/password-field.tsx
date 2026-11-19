import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export function PasswordField({
  label = "Password",
  name = "password",
  current = false,
}: {
  label?: string;
  name?: string;
  current?: boolean;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="password-control">
        <Input
          id={id}
          name={name}
          type={visible ? "text" : "password"}
          required
          minLength={current ? 1 : 15}
          maxLength={128}
          autoComplete={current ? "current-password" : "new-password"}
          aria-describedby={!current ? `${id}-help` : undefined}
        />
        <Button
          type="button"
          variant="outline"
          onClick={() => setVisible(!visible)}
          aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
          aria-pressed={visible}
        >
          {visible ? "Hide" : "Show"}
        </Button>
      </div>
      {!current && (
        <FieldDescription id={`${id}-help`}>
          Use 15–128 characters. Spaces are welcome.
        </FieldDescription>
      )}
    </Field>
  );
}
