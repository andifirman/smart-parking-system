import { useState } from "react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { AppHeader } from "@/components/app-header";
import { MembershipSettingsPanel } from "@/pages/membership-settings";
import { formatRupiah } from "@/lib/format";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ApiError,
  jsonRequest,
  request,
  type ParkingRate,
  type ParkingRateInput,
  type ParkingRatePage,
  type ParkingRateChanges,
} from "@/lib/api";

function rateLabel(rate: ParkingRateInput) {
  return `${formatRupiah(rate.amount_rupiah)} ${rate.pricing_type === "flat" ? "per visit" : `per ${rate.duration_value} ${rate.duration_unit}`}`;
}

function RateForm({
  editing,
  saving,
  save,
  cancel,
}: {
  editing: ParkingRate | null;
  saving: boolean;
  save: (body: ParkingRateInput) => void;
  cancel: () => void;
}) {
  const [type, setType] = useState(editing?.pricing_type ?? "flat");
  const [unit, setUnit] = useState(editing?.duration_unit ?? "hours");
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        save({
          name: String(data.get("name")),
          pricing_type: type,
          amount_rupiah: Number(data.get("amount")),
          duration_value:
            type === "duration" ? Number(data.get("duration")) : null,
          duration_unit: type === "duration" ? unit : null,
        });
      }}
    >
      <FieldGroup className="pricing-fields">
        <Field>
          <FieldLabel htmlFor="rate-name">Rate name</FieldLabel>
          <Input
            id="rate-name"
            name="name"
            defaultValue={editing?.name ?? ""}
            required
            maxLength={100}
            autoComplete="off"
            autoFocus={Boolean(editing)}
            disabled={saving}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="rate-type">Pricing type</FieldLabel>
          <Select
            value={type}
            onValueChange={(value) =>
              setType(value as ParkingRate["pricing_type"])
            }
            disabled={saving}
          >
            <SelectTrigger id="rate-type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="flat">Flat rate</SelectItem>
                <SelectItem value="duration">Duration-based</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor="rate-amount">Price (Rp)</FieldLabel>
          <Input
            id="rate-amount"
            name="amount"
            type="number"
            min={0}
            max={2147483647}
            step={1}
            defaultValue={editing?.amount_rupiah ?? ""}
            required
            disabled={saving}
          />
          <FieldDescription>
            Whole rupiah. Enter 5000 for Rp5,000.
          </FieldDescription>
        </Field>
        {type === "duration" && (
          <FieldGroup className="pricing-duration">
            <Field>
              <FieldLabel htmlFor="rate-duration">Every</FieldLabel>
              <Input
                id="rate-duration"
                name="duration"
                type="number"
                min={1}
                max={2147483647}
                step={1}
                defaultValue={editing?.duration_value ?? ""}
                required
                disabled={saving}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="rate-unit">Duration unit</FieldLabel>
              <Select
                value={unit}
                onValueChange={(value) => setUnit(value as "minutes" | "hours")}
                disabled={saving}
              >
                <SelectTrigger id="rate-unit">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="minutes">Minutes</SelectItem>
                    <SelectItem value="hours">Hours</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          </FieldGroup>
        )}
        <div className="pricing-form-actions">
          <p>
            {type === "flat"
              ? "One charge per visit, regardless of duration."
              : "Every started block is charged in full, with a minimum of one block."}
          </p>
          <div className="inline-actions">
            <Button disabled={saving}>
              {saving ? "Saving…" : editing ? "Save changes" : "Create rate"}
            </Button>
            {editing && (
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={cancel}
              >
                Cancel edit
              </Button>
            )}
          </div>
        </div>
      </FieldGroup>
    </form>
  );
}

function RateHistory({
  rate,
  close,
}: {
  rate: ParkingRate;
  close: () => void;
}) {
  const [offset, setOffset] = useState(0);
  const changes = useQuery({
    queryKey: ["pricing", rate.id, "changes", offset],
    queryFn: ({ signal }) =>
      request<ParkingRateChanges>(
        `/api/pricing/${rate.id}/changes?offset=${offset}&limit=25`,
        { signal },
      ),
    retry: false,
  });
  return (
    <section className="pricing-history" aria-labelledby="rate-history-title">
      <div className="pricing-section-heading">
        <h2 id="rate-history-title">History: {rate.name}</h2>
        <Button variant="ghost" onClick={close}>
          Close history
        </Button>
      </div>
      {changes.isPending ? (
        <p role="status">Loading rate history…</p>
      ) : changes.isError ? (
        <Alert variant="destructive">
          <AlertTitle>History unavailable</AlertTitle>
          <AlertDescription>{changes.error.message}</AlertDescription>
          <Button variant="outline" onClick={() => void changes.refetch()}>
            Try again
          </Button>
        </Alert>
      ) : (
        <>
          <ol className="pricing-history-list">
            {changes.data.items.map((change) => (
              <li key={change.id}>
                <div>
                  <strong>
                    {change.action === "created"
                      ? "Rate created"
                      : change.action === "updated"
                        ? "Rate updated"
                        : "Selected as default"}
                  </strong>
                  <span>Version {change.version}</span>
                </div>
                <p>
                  {change.name} · {rateLabel(change)}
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
          {changes.data.total > 25 && (
            <div className="pricing-pagination">
              <Button
                size="sm"
                variant="outline"
                disabled={offset === 0}
                onClick={() => setOffset(Math.max(0, offset - 25))}
              >
                Newer changes
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={offset + 25 >= changes.data.total}
                onClick={() => setOffset(offset + 25)}
              >
                Older changes
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function ParkingPricingPanel() {
  const client = useQueryClient();
  const [offset, setOffset] = useState(0);
  const [editing, setEditing] = useState<ParkingRate | null>(null);
  const [history, setHistory] = useState<ParkingRate | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [message, setMessage] = useState("");
  const rates = useQuery({
    queryKey: ["pricing", "list", offset],
    queryFn: ({ signal }) =>
      request<ParkingRatePage>(`/api/pricing?offset=${offset}&limit=25`, {
        signal,
      }),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const refresh = () =>
    void client.invalidateQueries({ queryKey: ["pricing"] });
  const save = useMutation({
    mutationFn: (body: ParkingRateInput) =>
      editing
        ? jsonRequest<ParkingRate>(
            `/api/pricing/${editing.id}`,
            { ...body, expected_version: editing.version },
            "PUT",
          )
        : jsonRequest<ParkingRate>("/api/pricing", body),
    onMutate: () => setMessage(""),
    onSuccess: (rate) => {
      setMessage(`${rate.name} saved.`);
      setEditing(null);
      setFormKey((key) => key + 1);
      setOffset(0);
      refresh();
    },
    retry: false,
  });
  const choose = useMutation({
    mutationFn: (rate: ParkingRate) =>
      jsonRequest<ParkingRate>(
        "/api/pricing/default",
        {
          rate_id: rate.id,
          expected_version: rate.version,
          expected_default_id: rates.data?.default_rate?.id ?? null,
        },
        "PUT",
      ),
    onMutate: () => setMessage(""),
    onSuccess: (rate) => {
      setMessage(`${rate.name} is now the default rate.`);
      refresh();
    },
    retry: false,
  });
  const busy = save.isPending || choose.isPending;
  const error = save.error || choose.error;
  const resetEditor = () => {
    setEditing(null);
    save.reset();
    choose.reset();
    setFormKey((key) => key + 1);
  };
  return (
    <>
      <div className="page-heading">
        <h1>Parking pricing</h1>
        <p>One default rate for all vehicles.</p>
      </div>
      {rates.data && !rates.isError && (
        <section
          className="pricing-default"
          aria-labelledby="default-rate-title"
        >
          <h2 id="default-rate-title">Current default</h2>
          {rates.data.default_rate ? (
            <div>
              <strong>{rateLabel(rates.data.default_rate)}</strong>
              <span>{rates.data.default_rate.name}</span>
            </div>
          ) : (
            <Alert>
              <AlertTitle>No default rate selected</AlertTitle>
              <AlertDescription>
                Create a rate, then choose Make default. A default rate is
                required before parking entry can be enabled.
              </AlertDescription>
            </Alert>
          )}
        </section>
      )}
      <section className="pricing-editor" aria-labelledby="rate-editor-title">
        <div>
          <h2 id="rate-editor-title">
            {editing ? `Edit ${editing.name}` : "Create a rate"}
          </h2>
          <p>
            Save flat or duration-based rules. Choose which rule applies to
            future entries.
          </p>
        </div>
        <RateForm
          key={editing ? `${editing.id}:${editing.version}` : formKey}
          editing={editing}
          saving={busy}
          save={(body) => save.mutate(body)}
          cancel={resetEditor}
        />
      </section>
      <p role="status" className="pricing-save-status">
        {message}
      </p>
      {error && (
        <Alert variant="destructive">
          <AlertTitle>Pricing not saved</AlertTitle>
          <AlertDescription>{error.message}</AlertDescription>
          {error instanceof ApiError && error.status === 409 && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                resetEditor();
                refresh();
              }}
            >
              Reload rates
            </Button>
          )}
        </Alert>
      )}
      <section className="pricing-rules" aria-labelledby="rate-list-title">
        <h2 id="rate-list-title">Saved rates</h2>
        {rates.isPending ? (
          <p role="status">Loading parking rates…</p>
        ) : rates.isError ? (
          <Alert variant="destructive">
            <AlertTitle>Pricing unavailable</AlertTitle>
            <AlertDescription>{rates.error.message}</AlertDescription>
            <Button variant="outline" onClick={() => void rates.refetch()}>
              Try again
            </Button>
          </Alert>
        ) : !rates.data.items.length ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>No rates configured</EmptyTitle>
              <EmptyDescription>
                Create the first parking rate using the form above.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <Table aria-label="Parking rates" aria-busy={rates.isFetching}>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Rate</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rates.data.items.map((rate) => (
                <TableRow key={rate.id}>
                  <TableCell>
                    <strong>{rate.name}</strong>
                    <span className="table-secondary">
                      Version {rate.version}
                    </span>
                  </TableCell>
                  <TableCell>{rateLabel(rate)}</TableCell>
                  <TableCell>
                    {rate.is_default ? (
                      <Badge variant="secondary">Default</Badge>
                    ) : (
                      <span className="text-muted-foreground">Available</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="inline-actions">
                      {!rate.is_default && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy || rates.isFetching}
                          onClick={() => {
                            save.reset();
                            choose.mutate(rate);
                          }}
                        >
                          Make default
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy || rates.isFetching}
                        onClick={() => {
                          save.reset();
                          choose.reset();
                          setMessage("");
                          setEditing(rate);
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setHistory(rate)}
                      >
                        History
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {rates.data && !rates.isError && rates.data.total > 0 && (
          <div className="pricing-pagination">
            <span role="status">
              {offset + 1}–{Math.min(offset + 25, rates.data.total)} of{" "}
              {rates.data.total} rates
            </span>
            <div className="inline-actions">
              <Button
                size="sm"
                variant="outline"
                disabled={!offset || rates.isFetching}
                onClick={() => setOffset(Math.max(0, offset - 25))}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={offset + 25 >= rates.data.total || rates.isFetching}
                onClick={() => setOffset(offset + 25)}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </section>
      {history && (
        <RateHistory
          key={history.id}
          rate={history}
          close={() => setHistory(null)}
        />
      )}
      <p className="pricing-footnote">
        Rate changes are retained in history. Parking visits and payments will
        be added separately.
      </p>
    </>
  );
}

export function PricingPage() {
  return (
    <>
      <AppHeader title="Pricing" />
      <main id="main-content" tabIndex={-1} className="pricing-page">
        <Tabs defaultValue="parking">
          <TabsList
            variant="line"
            aria-label="Pricing settings"
            className="pricing-tabs"
          >
            <TabsTrigger value="parking">Parking</TabsTrigger>
            <TabsTrigger value="membership">Membership</TabsTrigger>
          </TabsList>
          <TabsContent value="parking">
            <ParkingPricingPanel />
          </TabsContent>
          <TabsContent value="membership">
            <MembershipSettingsPanel />
          </TabsContent>
        </Tabs>
      </main>
    </>
  );
}
