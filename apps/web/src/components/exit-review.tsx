import { useState } from "react";
import { EvidencePhoto } from "@/components/evidence-preview";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import type {
  CheckoutRequest,
  DepartureSimulation,
  ExitAction,
  ExitResult,
  PlateAttempt,
} from "@/lib/api";
import {
  formatJakartaTime,
  formatMembershipBenefit,
  rateLabel,
  formatRupiah,
} from "@/lib/format";

const steps = {
  checkout: [
    "Checkout review",
    "Compare the vehicle with the entry evidence before confirming checkout.",
  ],
  resume_checkout: [
    "Resume checkout",
    "The bill is frozen. Check the payment status before proceeding.",
  ],
  verify_settlement: [
    "Settlement recorded",
    "Do not charge again. Verify the settlement, vehicle and lane. If the vehicle returned to parking, hold departure for admin review.",
  ],
  completed: [
    "Visit completed",
    "Departure confirmed. The receipt and checkout total are unchanged.",
  ],
  recover_entry: [
    "Entry still pending",
    "Verify passage and recover the actual entry time and terms before checkout.",
  ],
  unmatched: [
    "No open visit",
    "Check for a repeated exit or a wrong plate. Verify entry evidence or ask an admin to recover the visit.",
  ],
  ambiguous: [
    "Conflicting identities",
    "Verify the vehicle against the original entry and registration. Ask an admin to resolve the conflict.",
  ],
  review_history: [
    "Incomplete visit history",
    "Ask an admin to reconcile the entry and payment history. Do not collect payment.",
  ],
} satisfies Record<ExitResult["action"], [string, string]>;

function formatDuration(microseconds: number) {
  const hours = Math.floor(microseconds / 3_600_000_000);
  const minutes = Math.floor(microseconds / 60_000_000) % 60;
  const seconds = (microseconds % 60_000_000) / 1_000_000;
  return `${hours}h ${minutes}m ${seconds}s`;
}

export function ExitReview({
  match,
  attempt,
}: {
  match: ExitResult & { authorized?: boolean };
  attempt: PlateAttempt;
}) {
  const {
    action,
    visit,
    entry_attempt: entry,
    event,
    receipt,
    authorized,
  } = match;
  const opened = event?.command === "exit_opened";
  const review =
    event?.command === "exit_fault" || event?.command === "exit_timeout";
  const checkout = action === "checkout" || action === "resume_checkout";
  let [title, instruction] = steps[action];
  let badge = "Exit on hold";
  if (review) {
    badge = "Review required";
    title =
      event.command === "exit_fault" ? "Barrier fault" : "Departure timed out";
    instruction =
      "Check the vehicle’s position in the lane. The visit remains open. Do not collect again.";
  } else if (opened) {
    badge = "Awaiting passage";
    title = "Simulated barrier open";
    instruction = "Wait for verified passage. The visit remains open.";
  } else if (action === "completed") {
    badge = "Departed";
  } else if (authorized) {
    badge = "Exit authorized";
  } else if (checkout) {
    badge = "Visit matched";
  }
  const terms = visit?.entry_snapshot;
  const bill = match.checkout;
  const reads = entry?.reads.flat() ?? [];
  return (
    <>
      <Badge
        variant={
          checkout || authorized || opened || action === "completed"
            ? "accept"
            : "review"
        }
      >
        {badge}
      </Badge>
      <strong className="plate-number">{attempt.plate}</strong>
      <span>
        {attempt.source} ·{" "}
        {attempt.status === "READY" ? "Automatic read" : "Operator verified"}
      </span>
      <div className="w-full border-y py-3">
        <h3 className="font-semibold">{title}</h3>
        <p className="mt-1">{instruction}</p>
        {visit?.departed_at && (
          <p>{formatJakartaTime(visit.departed_at)} WIB</p>
        )}
      </div>
      {visit && (
        <>
          <span>
            Visit #{visit.id.slice(0, 8)} · {visit.state.replaceAll("_", " ")}
          </span>
          {match.registered_plate && (
            <span>
              Registered {match.registered_plate}
              {match.customer_name && ` · ${match.customer_name}`}
            </span>
          )}
          <div>
            <h3 className="font-semibold">Entry evidence</h3>
            <p>
              {visit.plate} · {visit.lane} ·{" "}
              {entry?.source ?? "Source unavailable"}
            </p>
            {visit.entered_at && (
              <p>{formatJakartaTime(visit.entered_at)} WIB</p>
            )}
            {visit.entry_review && (
              <p>Recorded outcome · {visit.entry_review.outcome}</p>
            )}
            {reads.map((item, index) => (
              <p key={index}>
                Read {item.plate_text || "unavailable"} · {item.status} ·{" "}
                {(item.ocr_confidence * 100).toFixed(1)}%
              </p>
            ))}
            {entry?.id && (
              <EvidencePhoto
                path={`/api/reviews/visit/${visit.id}`}
                attempt={entry.id}
              />
            )}
          </div>
          {receipt && (
            <section aria-label="Parking receipt" className="w-full">
              <h3 className="font-semibold">
                Parking receipt #{receipt.request_id.slice(0, 8)}
              </h3>
              <p>
                {receipt.method === "CASH"
                  ? "Cash received"
                  : "No payment required"}{" "}
                · {formatRupiah(receipt.amount_rupiah)}
              </p>
              <p>
                {receipt.actor_name} · {formatJakartaTime(receipt.settled_at)}{" "}
                WIB
              </p>
              {action === "verify_settlement" && !opened && !review && (
                <p>
                  {authorized
                    ? "Awaiting departure. No physical barrier will move."
                    : "No new opening authorized."}
                </p>
              )}
            </section>
          )}
          {event && !bill && !receipt && (
            <div>
              <h3 className="font-semibold">
                {event.command === "settle_checkout"
                  ? "Settlement"
                  : "Checkout"}{" "}
                event #{event.request_id.slice(0, 8)}
              </h3>
              <p>{formatJakartaTime(event.occurred_at)} WIB</p>
            </div>
          )}
          {checkout && terms && (
            <div>
              <h3 className="font-semibold">Terms at entry</h3>
              <p>
                {terms.rate.name} · {rateLabel(terms.rate)}
              </p>
              {terms.benefit && <p>{formatMembershipBenefit(terms.benefit)}</p>}
            </div>
          )}
          {bill && (
            <section aria-label="Frozen bill" className="w-full border-t pt-3">
              <h3 className="font-semibold">Checkout #{bill.id.slice(0, 8)}</h3>
              <p>{formatJakartaTime(bill.confirmed_at)} WIB</p>
              <dl className="mt-2 grid grid-cols-[1fr_auto] gap-1 tabular-nums [&_dd]:text-right">
                <dt>Billable time</dt>
                <dd>{formatDuration(bill.billable_microseconds)}</dd>
                {visit.actual_microseconds != null && (
                  <>
                    <dt>Actual time</dt>
                    <dd>{formatDuration(visit.actual_microseconds)}</dd>
                  </>
                )}
                <dt>Regular charge</dt>
                <dd>{formatRupiah(bill.regular_rupiah)}</dd>
                <dt>Discount</dt>
                <dd>{formatRupiah(bill.discount_rupiah)}</dd>
                <dt className="font-semibold">
                  {receipt ? "Settled amount" : "Amount due"}
                </dt>
                <dd className="font-semibold">
                  {formatRupiah(bill.payable_rupiah)}
                </dd>
              </dl>
              {!receipt &&
                !match.cash_reference &&
                !match.cash_status &&
                (bill.payable_rupiah === 0 ? (
                  <p className="mt-2">
                    No payment required. Await settlement before departure.
                  </p>
                ) : (
                  !match.can_cancel && (
                    <p className="mt-2">
                      Payment unresolved. Do not collect again or cancel.
                    </p>
                  )
                ))}
            </section>
          )}
        </>
      )}
    </>
  );
}

function DepartureActions({
  target,
  command,
  submit,
}: {
  target: Omit<
    DepartureSimulation,
    "outcome" | "verified_position" | "request_id"
  >;
  command: NonNullable<ExitResult["event"]>["command"];
  submit: (body: DepartureSimulation) => void;
}) {
  const [position, setPosition] =
    useState<DepartureSimulation["verified_position"]>();
  const opened = command === "exit_opened";
  const review = command === "exit_fault" || command === "exit_timeout";

  function simulate(outcome: DepartureSimulation["outcome"]) {
    submit({
      ...target,
      request_id: crypto.randomUUID(),
      outcome,
      verified_position:
        outcome === "passed" || outcome === "opened" ? position : undefined,
    });
  }

  return (
    <fieldset className="grid w-full gap-3">
      <legend className="mb-2 font-semibold">Simulate departure</legend>
      {!opened && (
        <Label className="items-start leading-snug">
          <input
            type="radio"
            name="position"
            checked={position === "same_vehicle_waiting"}
            onChange={() => setPosition("same_vehicle_waiting")}
          />
          I verified the same vehicle is waiting and the lane is safe.
        </Label>
      )}
      {(opened || review) && (
        <Label className="items-start leading-snug">
          <input
            type="radio"
            name="position"
            checked={position === "departed"}
            onChange={() => setPosition("departed")}
          />
          I verified this vehicle crossed the exit.
        </Label>
      )}
      {!opened && (
        <Button
          disabled={position !== "same_vehicle_waiting"}
          onClick={() => simulate("opened")}
        >
          {review ? "Retry opening" : "Simulate opening"}
        </Button>
      )}
      {(opened || review) && (
        <Button
          disabled={position !== "departed"}
          onClick={() => simulate("passed")}
        >
          Confirm departure
        </Button>
      )}
      {!review && (
        <>
          <Button variant="outline" onClick={() => simulate("fault")}>
            Simulate barrier fault
          </Button>
          <Button variant="outline" onClick={() => simulate("timeout")}>
            Simulate timeout
          </Button>
        </>
      )}
    </fieldset>
  );
}

export function ExitActions({
  match,
  plate,
  submit,
}: {
  match: ExitResult;
  plate: string;
  submit: (body: ExitAction) => void;
}) {
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [received, setReceived] = useState(false);
  const [unpaid, setUnpaid] = useState(false);
  const { visit, checkout, cash_reference: reference } = match;
  if (!visit) return null;

  const target = {
    direction: "exit",
    lane: "exit-1",
    plate,
    visit_id: visit.id,
    expected_version: visit.version,
  } as const;
  const requestBody = (): CheckoutRequest => ({
    ...target,
    request_id: crypto.randomUUID(),
  });

  if (
    match.action === "verify_settlement" &&
    match.simulation_enabled &&
    match.receipt &&
    match.event
  ) {
    return (
      <DepartureActions
        key={match.event.request_id}
        target={{ ...target, settlement_id: match.receipt.request_id }}
        command={match.event.command}
        submit={submit}
      />
    );
  }
  if (match.action === "checkout") {
    return (
      <Button onClick={() => submit(requestBody())}>Confirm checkout</Button>
    );
  }
  if (match.action !== "resume_checkout" || !checkout) return null;
  if (checkout.payable_rupiah === 0) {
    return (
      <Button
        onClick={() => submit({ ...requestBody(), checkout_id: checkout.id })}
      >
        Confirm zero balance
      </Button>
    );
  }
  const cash = {
    ...target,
    checkout_id: checkout.id,
    amount_rupiah: checkout.payable_rupiah,
  };
  if (reference || match.cash_status) {
    const reported = match.cash_status === "reported";
    return (
      <form
        className="grid w-full gap-3"
        aria-label="Verify cash custody"
        onSubmit={(event) => {
          event.preventDefault();
          if (!received || (!reference && !reason.trim())) return;
          const payment = { ...cash, cash_received: true };
          submit(
            reference
              ? { ...payment, request_id: reference }
              : { ...payment, reason: reason.trim() },
          );
        }}
      >
        <p className="font-semibold">
          {reported
            ? "Cash reported received. Receipt not saved."
            : reference
              ? "Cash collection in progress."
              : "Cash reserved. Receipt not confirmed."}
        </p>
        <p>
          {reference && !reported
            ? "Check the cash already received before continuing. Never collect twice."
            : "Do not collect again. Verify the original collection with staff and check the cash drawer. If uncertain, hold exit for review."}
        </p>
        {!reference && (
          <>
            <Label htmlFor="cash-evidence">How did you verify the cash?</Label>
            <Input
              id="cash-evidence"
              required
              maxLength={500}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </>
        )}
        <div className="flex items-start gap-2">
          <Checkbox
            id="cash-received"
            checked={received}
            onCheckedChange={(value) => setReceived(value === true)}
          />
          <Label htmlFor="cash-received" className="leading-snug">
            {reference
              ? "I received the full"
              : "I verified staff already received the full"}{" "}
            {formatRupiah(checkout.payable_rupiah)} in cash.
          </Label>
        </div>
        <Button
          type="submit"
          disabled={!received || (!reference && !reason.trim())}
        >
          {!reference
            ? "Reconcile cash received"
            : reported
              ? "Retry cash confirmation"
              : "Confirm cash received"}
        </Button>
      </form>
    );
  }
  if (!match.can_cancel) return null;
  if (!cancelling) {
    return (
      <>
        <Button
          onClick={() => submit({ ...cash, request_id: crypto.randomUUID() })}
        >
          Start cash collection
        </Button>
        <Button variant="outline" onClick={() => setCancelling(true)}>
          Cancel checkout
        </Button>
      </>
    );
  }
  return (
    <form
      aria-label="Cancel unpaid checkout"
      className="grid w-full gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (unpaid && reason.trim())
          submit({
            ...requestBody(),
            checkout_id: checkout.id,
            unpaid_confirmed: unpaid,
            reason: reason.trim(),
          });
      }}
    >
      <p>Billing will resume from the original entry time.</p>
      <Label htmlFor="cancel-reason">Cancellation reason</Label>
      <Input
        id="cancel-reason"
        required
        maxLength={500}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
      <div className="flex items-start gap-2">
        <Checkbox
          id="confirm-unpaid"
          checked={unpaid}
          onCheckedChange={(value) => setUnpaid(value === true)}
        />
        <Label htmlFor="confirm-unpaid" className="leading-snug">
          I verified no payment was received or is pending.
        </Label>
      </div>
      <Button type="submit" disabled={!unpaid || !reason.trim()}>
        Confirm cancellation
      </Button>
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          setCancelling(false);
          setReason("");
          setUnpaid(false);
        }}
      >
        Keep checkout
      </Button>
    </form>
  );
}
