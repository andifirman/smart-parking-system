import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/auth-context";
import {
  ApiError,
  jsonRequest,
  request,
  type Membership,
  type MembershipLookup,
  type MembershipPaymentPage,
  type MembershipStatusChanges,
} from "@/lib/api";
import {
  formatDate,
  formatJakartaTime,
  formatMembershipBenefit,
  formatRupiah,
} from "@/lib/format";

export function MembershipBadge({ member }: { member: Membership }) {
  return (
    <Badge
      variant={
        member.status === "active"
          ? "accept"
          : member.status === "suspended"
            ? "review"
            : "outline"
      }
    >
      {member.status === "active"
        ? "Active"
        : member.status === "suspended"
          ? "Suspended"
          : "Expired"}
    </Badge>
  );
}

function PaymentHistory({ memberId }: { memberId: string }) {
  const [offset, setOffset] = useState(0);
  const [dates, setDates] = useState({ from: "", through: "" });
  const params = new URLSearchParams({ offset: String(offset), limit: "25" });
  if (dates.from) params.set("from_date", dates.from);
  if (dates.through) params.set("to_date", dates.through);
  const history = useQuery({
    queryKey: ["memberships", "payments", memberId, offset, dates],
    queryFn: ({ signal }) =>
      request<MembershipPaymentPage>(
        `/api/memberships/${memberId}/payments?${params}`,
        { signal },
      ),
    retry: false,
  });
  return (
    <>
      <form
        aria-label="Filter payment history"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          setDates({
            from: String(data.get("from") ?? ""),
            through: String(data.get("through") ?? ""),
          });
          setOffset(0);
        }}
      >
        <FieldGroup className="membership-history-filters">
          <Field>
            <FieldLabel htmlFor="payments-from">Payments from</FieldLabel>
            <Input id="payments-from" name="from" type="date" />
          </Field>
          <Field>
            <FieldLabel htmlFor="payments-through">Payments through</FieldLabel>
            <Input id="payments-through" name="through" type="date" />
          </Field>
          <Button type="submit" variant="outline">
            Filter payments
          </Button>
        </FieldGroup>
        <p className="membership-time-note">
          Inclusive payment dates in Jakarta.
        </p>
      </form>
      {history.isPending ? (
        <p role="status">Loading payment history…</p>
      ) : history.isError ? (
        <Alert variant="destructive">
          <AlertTitle>Payment history unavailable</AlertTitle>
          <AlertDescription>{history.error.message}</AlertDescription>
          <Button variant="outline" onClick={() => void history.refetch()}>
            Retry payment history
          </Button>
        </Alert>
      ) : (
        <>
          <ol className="pricing-history-list">
            {history.data.items.map((payment) => (
              <li key={payment.id}>
                <div>
                  <strong>
                    {payment.action === "enrollment" ? "Enrollment" : "Renewal"}{" "}
                    · {formatRupiah(payment.amount_rupiah)}
                  </strong>
                  <span>
                    {payment.method === "cash" ? "Cash" : "No payment required"}
                  </span>
                </div>
                <p>
                  {payment.plate} · {payment.customer_name}
                </p>
                <p>
                  <time dateTime={payment.period_start}>
                    {formatDate(payment.period_start)}
                  </time>{" "}
                  –{" "}
                  <time dateTime={payment.period_end}>
                    {formatDate(payment.period_end)}
                  </time>{" "}
                  · {payment.validity_days} days
                </p>
                <p>Benefit at payment: {formatMembershipBenefit(payment)}</p>
                <p>
                  By {payment.actor_name} · {formatJakartaTime(payment.paid_at)}{" "}
                  Jakarta
                </p>
                <details>
                  <summary>Receipt reference</summary>
                  <p className="membership-reference">{payment.id}</p>
                </details>
              </li>
            ))}
          </ol>
          {!history.data.total && <p>No payments found for these dates.</p>}
          {history.data.total > 25 && (
            <div className="vehicle-pagination">
              <Button
                variant="outline"
                size="sm"
                disabled={!offset}
                onClick={() => setOffset(Math.max(0, offset - 25))}
              >
                Newer payments
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={offset + 25 >= history.data.total}
                onClick={() => setOffset(offset + 25)}
              >
                Older payments
              </Button>
            </div>
          )}
        </>
      )}
    </>
  );
}

function StatusHistory({ memberId }: { memberId: string }) {
  const [offset, setOffset] = useState(0);
  const history = useQuery({
    queryKey: ["memberships", "status-history", memberId, offset],
    queryFn: ({ signal }) =>
      request<MembershipStatusChanges>(
        `/api/memberships/${memberId}/changes?offset=${offset}&limit=25`,
        { signal },
      ),
    retry: false,
  });
  return history.isPending ? (
    <p role="status">Loading status history…</p>
  ) : history.isError ? (
    <Alert variant="destructive">
      <AlertTitle>Status history unavailable</AlertTitle>
      <AlertDescription>{history.error.message}</AlertDescription>
      <Button variant="outline" onClick={() => void history.refetch()}>
        Retry status history
      </Button>
    </Alert>
  ) : (
    <>
      {!history.data.total && <p>No suspension or resume actions recorded.</p>}
      <ol className="pricing-history-list">
        {history.data.items.map((change) => (
          <li key={change.id}>
            <strong>
              {change.suspended ? "Membership suspended" : "Membership resumed"}
            </strong>
            {change.reason && <p>Reason: {change.reason}</p>}
            <p>
              By {change.actor_name} · {formatJakartaTime(change.created_at)}{" "}
              Jakarta
            </p>
          </li>
        ))}
      </ol>
      {history.data.total > 25 && (
        <div className="vehicle-pagination">
          <Button
            variant="outline"
            size="sm"
            disabled={!offset}
            onClick={() => setOffset(Math.max(0, offset - 25))}
          >
            Newer status changes
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={offset + 25 >= history.data.total}
            onClick={() => setOffset(offset + 25)}
          >
            Older status changes
          </Button>
        </div>
      )}
    </>
  );
}

export function MembershipDetail({
  details,
  locked,
  pay,
  refresh,
}: {
  details: MembershipLookup;
  locked: boolean;
  pay: (name: string) => void;
  refresh: () => void;
}) {
  const { session } = useAuth();
  const client = useQueryClient();
  const [confirmed, setConfirmed] = useState(false);
  const [reason, setReason] = useState("");
  const [confirmStatus, setConfirmStatus] = useState(false);
  const member = details.membership;
  const configuration = details.configuration;
  const quote = details.quote;
  const status = useMutation({
    mutationFn: () =>
      jsonRequest<Membership>(
        `/api/memberships/${member!.id}/status`,
        {
          suspended: !member!.suspended,
          expected_version: member!.version,
          reason: reason.trim() || null,
        },
        "PATCH",
      ),
    onSuccess: () => {
      setReason("");
      void client.invalidateQueries({ queryKey: ["memberships"] });
    },
    retry: false,
  });
  const disabled = locked || status.isPending;
  return (
    <>
      <div className="membership-detail-heading">
        <div>
          <h2>{details.plate}</h2>
          <p>
            {member
              ? details.vehicle?.customer_name
              : details.vehicle
                ? "Registered vehicle · no membership"
                : "New vehicle"}
          </p>
        </div>
        {member && <MembershipBadge member={member} />}
        <Button
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={refresh}
        >
          Refresh details
        </Button>
      </div>
      {member && (
        <dl className="membership-summary">
          <div>
            <dt>Current validity</dt>
            <dd>
              {formatDate(member.start_date)} – {formatDate(member.expires_on)}{" "}
              <span>(through end of day, Jakarta)</span>
            </dd>
          </div>
          <div>
            <dt>Parking benefit now</dt>
            <dd>
              {details.benefit
                ? formatMembershipBenefit(details.benefit)
                : "Regular parking price applies"}
            </dd>
          </div>
        </dl>
      )}
      {member?.suspended && (
        <Alert>
          <AlertTitle>Membership suspended</AlertTitle>
          <AlertDescription>
            Renewal extends validity but keeps this membership suspended. Its
            expiry continues while suspended.
          </AlertDescription>
        </Alert>
      )}
      <section
        className="membership-payment-form"
        aria-labelledby="membership-payment-title"
      >
        <h3 id="membership-payment-title">
          {member ? "Renew membership" : "Enroll membership"}
        </h3>
        {details.unavailable_reason && (
          <Alert>
            <AlertTitle>Payment unavailable</AlertTitle>
            <AlertDescription>{details.unavailable_reason}</AlertDescription>
          </Alert>
        )}
        {configuration && quote && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (confirmed && !disabled)
                pay(
                  String(
                    new FormData(event.currentTarget).get("customer_name") ??
                      details.vehicle?.customer_name ??
                      "",
                  ),
                );
            }}
          >
            <FieldGroup>
              {!member && (
                <Field>
                  <FieldLabel htmlFor="member-customer">
                    Customer name
                  </FieldLabel>
                  <Input
                    id="member-customer"
                    name="customer_name"
                    required
                    maxLength={100}
                    defaultValue={details.vehicle?.customer_name ?? ""}
                    disabled={disabled}
                    autoComplete="off"
                  />
                  <FieldDescription>
                    The plate and customer will be saved with enrollment.
                  </FieldDescription>
                </Field>
              )}
              <dl className="membership-summary">
                <div>
                  <dt>
                    {configuration.fee_rupiah
                      ? "Full cash payment"
                      : "Membership fee"}
                  </dt>
                  <dd>
                    <strong>{formatRupiah(configuration.fee_rupiah)}</strong>
                  </dd>
                </div>
                <div>
                  <dt>Purchased period</dt>
                  <dd>
                    {formatDate(quote.period_start)} –{" "}
                    {formatDate(quote.period_end)} ·{" "}
                    {configuration.validity_days} days
                  </dd>
                </div>
                <div>
                  <dt>Shared parking benefit</dt>
                  <dd>{formatMembershipBenefit(configuration)}</dd>
                </div>
              </dl>
              <Field orientation="horizontal">
                <Checkbox
                  id="membership-payment-confirm"
                  checked={confirmed}
                  onCheckedChange={(value) => setConfirmed(value === true)}
                  disabled={disabled}
                />
                <FieldLabel htmlFor="membership-payment-confirm">
                  {configuration.fee_rupiah
                    ? `I received the full ${formatRupiah(configuration.fee_rupiah)} in cash.`
                    : "No payment is required; confirm this membership period."}
                </FieldLabel>
              </Field>
              <div className="inline-actions">
                <Button disabled={!confirmed || disabled}>
                  {member ? "Record renewal" : "Record enrollment"}
                </Button>
                <span className="membership-time-note">
                  Payment date: {formatDate(details.server_date)} · Jakarta
                </span>
              </div>
            </FieldGroup>
          </form>
        )}
      </section>
      {member && session?.user.role === "admin" && (
        <section
          className="membership-status-controls"
          aria-labelledby="member-status-title"
        >
          <h3 id="member-status-title">Membership status</h3>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="member-status-reason">
                Reason (optional)
              </FieldLabel>
              <Input
                id="member-status-reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={500}
                disabled={disabled}
              />
            </Field>
            <div className="inline-actions">
              <Button
                type="button"
                variant="outline"
                disabled={disabled}
                onClick={() => setConfirmStatus(true)}
              >
                {member.suspended ? "Resume membership" : "Suspend membership"}
              </Button>
            </div>
          </FieldGroup>
          {status.isError && (
            <Alert variant="destructive">
              <AlertTitle>Status not changed</AlertTitle>
              <AlertDescription>{status.error.message}</AlertDescription>
              {status.error instanceof ApiError &&
                status.error.status === 409 && (
                  <Button variant="outline" onClick={refresh}>
                    Reload membership
                  </Button>
                )}
            </Alert>
          )}
          <AlertDialog open={confirmStatus} onOpenChange={setConfirmStatus}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {member.suspended
                    ? "Resume this membership?"
                    : "Suspend this membership?"}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {member.suspended
                    ? "Parking benefits resume only while the paid period is valid. This does not extend expiry."
                    : "Parking benefits stop immediately. The paid validity period continues to expire."}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => {
                    status.mutate();
                    setConfirmStatus(false);
                  }}
                >
                  Confirm {member.suspended ? "resume" : "suspension"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </section>
      )}
      {member && (
        <section className="membership-history" aria-label="Membership history">
          <Tabs defaultValue="payments">
            <TabsList variant="line" aria-label="Membership history">
              <TabsTrigger value="payments">Payments</TabsTrigger>
              <TabsTrigger value="status">Status history</TabsTrigger>
            </TabsList>
            <TabsContent value="payments">
              <PaymentHistory memberId={member.id} />
            </TabsContent>
            <TabsContent value="status">
              <StatusHistory memberId={member.id} />
            </TabsContent>
          </Tabs>
        </section>
      )}
    </>
  );
}
