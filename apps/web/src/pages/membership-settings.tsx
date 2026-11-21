import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ApiError,
  jsonRequest,
  request,
  type MembershipConfiguration,
  type MembershipConfigurationInput,
  type MembershipConfigurationChanges,
  type MembershipSettings,
} from "@/lib/api";
import { formatRupiah } from "@/lib/format";

function benefitLabel(terms: MembershipConfigurationInput) {
  return terms.benefit_type === "free"
    ? "Free parking"
    : `${terms.benefit_type === "fixed" ? formatRupiah(terms.benefit_value!) : `${terms.benefit_value}%`} off per visit`;
}

function MembershipForm({
  configuration,
  busy,
  save,
}: {
  configuration: MembershipConfiguration | null;
  busy: boolean;
  save: (body: MembershipConfigurationInput) => void;
}) {
  const [benefit, setBenefit] = useState(configuration?.benefit_type ?? "free");
  const [discount, setDiscount] = useState(
    String(configuration?.benefit_value ?? ""),
  );
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        save({
          fee_rupiah: Number(data.get("fee")),
          validity_days: Number(data.get("days")),
          benefit_type: benefit,
          benefit_value: benefit === "free" ? null : Number(discount),
        });
      }}
    >
      <FieldGroup className="pricing-fields">
        <Field>
          <FieldLabel htmlFor="membership-fee">Membership fee (Rp)</FieldLabel>
          <Input
            id="membership-fee"
            name="fee"
            type="number"
            min={0}
            max={2147483647}
            step={1}
            required
            defaultValue={configuration?.fee_rupiah ?? ""}
            disabled={busy}
          />
          <FieldDescription>
            Whole rupiah, paid for each enrollment or renewal.
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="membership-days">Validity (days)</FieldLabel>
          <Input
            id="membership-days"
            name="days"
            type="number"
            min={1}
            max={2147483647}
            step={1}
            required
            defaultValue={configuration?.validity_days ?? ""}
            disabled={busy}
          />
          <FieldDescription>
            A fixed number of days, such as 30 or 45.
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="membership-benefit">Parking benefit</FieldLabel>
          <Select
            value={benefit}
            disabled={busy}
            onValueChange={(value) => {
              setBenefit(value as MembershipConfigurationInput["benefit_type"]);
              setDiscount("");
            }}
          >
            <SelectTrigger id="membership-benefit">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="free">Free parking</SelectItem>
                <SelectItem value="fixed">Fixed amount discount</SelectItem>
                <SelectItem value="percentage">Percentage discount</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        {benefit !== "free" && (
          <Field>
            <FieldLabel htmlFor="membership-discount">
              {benefit === "fixed" ? "Discount amount (Rp)" : "Discount (%)"}
            </FieldLabel>
            <Input
              id="membership-discount"
              type="number"
              min={0}
              max={benefit === "percentage" ? 100 : 2147483647}
              step={1}
              required
              value={discount}
              onChange={(event) => setDiscount(event.target.value)}
              disabled={busy}
            />
            <FieldDescription>
              {benefit === "fixed"
                ? "Deducted once per visit. The payable amount cannot go below Rp0."
                : "A whole percentage from 0 to 100. The final payable amount is rounded up to whole rupiah."}
            </FieldDescription>
          </Field>
        )}
        <div className="pricing-form-actions">
          <p>
            One fee, period and benefit apply to every member. Changes are
            retained in history.
          </p>
          <Button disabled={busy}>
            {busy ? "Saving…" : "Save membership settings"}
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}

function MembershipHistory() {
  const [offset, setOffset] = useState(0);
  const history = useQuery({
    queryKey: ["membership-settings", "changes", offset],
    queryFn: ({ signal }) =>
      request<MembershipConfigurationChanges>(
        `/api/pricing/membership/changes?offset=${offset}&limit=25`,
        { signal },
      ),
    retry: false,
  });
  return (
    <section
      className="pricing-history"
      aria-labelledby="membership-history-title"
    >
      <div className="pricing-section-heading">
        <h2 id="membership-history-title">Membership settings history</h2>
      </div>
      {history.isPending ? (
        <p role="status">Loading membership history…</p>
      ) : history.isError ? (
        <Alert variant="destructive">
          <AlertTitle>History unavailable</AlertTitle>
          <AlertDescription>{history.error.message}</AlertDescription>
          <Button variant="outline" onClick={() => void history.refetch()}>
            Try again
          </Button>
        </Alert>
      ) : (
        <>
          {!history.data.items.length && (
            <p>No membership settings saved yet.</p>
          )}
          <ol className="pricing-history-list">
            {history.data.items.map((change) => (
              <li key={change.version}>
                <div>
                  <strong>Version {change.version}</strong>
                  <span>
                    {change.version === 1
                      ? "Settings created"
                      : "Settings updated"}
                  </span>
                </div>
                <p>
                  {formatRupiah(change.fee_rupiah)} · {change.validity_days}{" "}
                  days · {benefitLabel(change)}
                </p>
                <p>
                  By {change.actor_name} ·{" "}
                  <time dateTime={change.created_at}>
                    {new Date(change.created_at).toLocaleString()}
                  </time>
                </p>
              </li>
            ))}
          </ol>
          {history.data.total > 25 && (
            <div className="pricing-pagination">
              <Button
                variant="outline"
                size="sm"
                disabled={offset === 0}
                onClick={() => setOffset(Math.max(0, offset - 25))}
              >
                Newer settings
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={offset + 25 >= history.data.total}
                onClick={() => setOffset(offset + 25)}
              >
                Older settings
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

export function MembershipSettingsPanel() {
  const client = useQueryClient();
  const [message, setMessage] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const settings = useQuery({
    queryKey: ["membership-settings", "current"],
    queryFn: ({ signal }) =>
      request<MembershipSettings>("/api/pricing/membership", { signal }),
    retry: false,
  });
  const save = useMutation({
    mutationFn: (body: MembershipConfigurationInput) =>
      jsonRequest<MembershipConfiguration>(
        "/api/pricing/membership",
        {
          ...body,
          expected_version: settings.data?.configuration?.version ?? 0,
        },
        "PUT",
      ),
    onMutate: () => setMessage(""),
    onSuccess: (configuration) => {
      client.setQueryData<MembershipSettings>(
        ["membership-settings", "current"],
        { configuration },
      );
      void client.invalidateQueries({
        queryKey: ["membership-settings", "changes"],
      });
      setMessage("Membership settings saved.");
    },
    retry: false,
  });
  const configuration = settings.data?.configuration;
  return (
    <>
      <div className="page-heading">
        <h1>Membership pricing</h1>
        <p>One shared configuration for every member.</p>
      </div>
      {settings.isPending ? (
        <p role="status">Loading membership settings…</p>
      ) : settings.isError ? (
        <Alert variant="destructive">
          <AlertTitle>Membership settings unavailable</AlertTitle>
          <AlertDescription>{settings.error.message}</AlertDescription>
          <Button variant="outline" onClick={() => void settings.refetch()}>
            Try again
          </Button>
        </Alert>
      ) : (
        <>
          <section
            className="pricing-default"
            aria-labelledby="membership-current-title"
          >
            <h2 id="membership-current-title">Current membership settings</h2>
            {configuration ? (
              <dl className="membership-terms">
                <div>
                  <dt>Fee</dt>
                  <dd>{formatRupiah(configuration.fee_rupiah)}</dd>
                </div>
                <div>
                  <dt>Validity</dt>
                  <dd>{configuration.validity_days} days</dd>
                </div>
                <div>
                  <dt>Benefit</dt>
                  <dd>{benefitLabel(configuration)}</dd>
                </div>
              </dl>
            ) : (
              <Alert>
                <AlertTitle>Membership not configured</AlertTitle>
                <AlertDescription>
                  Set the shared fee, validity period and parking benefit before
                  membership enrollment becomes available.
                </AlertDescription>
              </Alert>
            )}
          </section>
          <section
            className="pricing-editor"
            aria-labelledby="membership-editor-title"
          >
            <div>
              <h2 id="membership-editor-title">Membership settings</h2>
              <p>
                Configure a fixed-day period and the benefit received on each
                parking visit.
              </p>
            </div>
            <MembershipForm
              key={configuration?.version ?? 0}
              configuration={configuration ?? null}
              busy={save.isPending || settings.isFetching}
              save={(body) => save.mutate(body)}
            />
          </section>
          <p role="status" className="pricing-save-status">
            {message}
          </p>
          {save.isError && (
            <Alert variant="destructive">
              <AlertTitle>Membership settings not saved</AlertTitle>
              <AlertDescription>{save.error.message}</AlertDescription>
              {save.error instanceof ApiError && save.error.status === 409 && (
                <Button
                  variant="outline"
                  onClick={() => {
                    save.reset();
                    void settings.refetch();
                  }}
                >
                  Reload settings
                </Button>
              )}
            </Alert>
          )}
          <Button
            variant="outline"
            aria-expanded={showHistory}
            onClick={() => setShowHistory((value) => !value)}
          >
            {showHistory
              ? "Hide membership history"
              : "View membership history"}
          </Button>
          {showHistory && <MembershipHistory />}
          <p className="pricing-footnote">
            Changes apply to future membership payments and new parking entries.
            Existing paid terms will be preserved. Enrollment, renewals and
            payment recording are added separately.
          </p>
        </>
      )}
    </>
  );
}
