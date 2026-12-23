import { Badge } from "@/components/ui/badge";
import type { ExitResult, PlateAttempt } from "@/lib/api";
import {
  formatJakartaTime,
  formatMembershipBenefit,
  rateLabel,
} from "@/lib/format";

const steps = {
  checkout: [
    "Checkout review",
    "Compare the vehicle with the entry evidence before confirming checkout.",
  ],
  resume_checkout: [
    "Resume checkout",
    "Check payment status for the existing checkout before accepting cash.",
  ],
  verify_settlement: [
    "Settlement recorded",
    "Do not charge again. Verify the settlement, vehicle and lane. If the vehicle returned to parking, hold departure for admin review.",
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

export function ExitReview({
  match,
  attempt,
}: {
  match: ExitResult;
  attempt: PlateAttempt;
}) {
  const { action, visit, entry_attempt: entry, event } = match;
  const [title, instruction] = steps[action];
  const checkout = action === "checkout" || action === "resume_checkout";
  const terms = visit?.entry_snapshot;
  const reads = entry?.reads.flat() ?? [];
  return (
    <>
      <Badge variant={checkout ? "accept" : "review"}>
        {checkout ? "Visit matched" : "Exit on hold"}
      </Badge>
      <strong className="plate-number">{attempt.plate}</strong>
      <span>
        {attempt.source} ·{" "}
        {attempt.status === "READY" ? "Automatic read" : "Operator verified"}
      </span>
      <div className="w-full border-y py-3">
        <h3 className="font-semibold">{title}</h3>
        <p className="mt-1">{instruction}</p>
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
          </div>
          {event && (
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
        </>
      )}
    </>
  );
}
