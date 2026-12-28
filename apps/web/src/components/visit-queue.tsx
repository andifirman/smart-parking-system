import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ExceptionReview,
  type LaneReview,
} from "@/components/exception-review";
import { RetentionSettings } from "@/components/retention-settings";
import { useAuth } from "@/hooks/auth-context";
import { RefreshCw } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { request, type VisitQueue, type VisitSummary } from "@/lib/api";
import { formatJakartaTime, formatRupiah } from "@/lib/format";

const views = {
  open: "Open visits",
  pending: "Pending entry",
  inside: "Vehicles inside",
  checkout: "Pending checkout",
  departure: "Awaiting departure",
  exceptions: "Exceptions",
  reviewed: "Reviewed reads",
  history: "Parking history",
};

const states = {
  PENDING_ENTRY: "Pending entry",
  ACTIVE: "Active",
  CHECKOUT_PENDING: "Pending checkout",
  AWAITING_DEPARTURE: "Awaiting departure",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  HELD: "Exit held",
  READY: "Read on hold",
  REVIEWED: "Reviewed read",
  VERIFIED: "Read on hold",
  RETRY: "Read uncertain",
  REVIEW: "Plate review",
};

const issues = {
  duplicate_entry:
    "Duplicate entry. Check the open visit before admitting this vehicle.",
  unmatched_exit:
    "Unmatched exit. Verify the plate, check entry evidence or escalate.",
  escalated: "On hold for admin review.",
  identity: "Verify the physical plate and evidence. Hold if uncertain.",
  history: "Ask an admin to review the visit records before proceeding.",
  entry_timeout: "Entry timed out. Verify whether the vehicle crossed.",
  entry_observed:
    "Movement recorded. Review the saved outcome before continuing.",
  cash_reserved:
    "Cash reserved. Verify custody before continuing. Do not collect again.",
  cash_reported:
    "Cash reported. Reconcile the original payment. Do not collect again.",
  exit_fault:
    "Barrier fault. Verify the same vehicle and lane before retrying. Do not charge again.",
  exit_timeout:
    "Departure timed out. Verify the vehicle’s position. Do not charge again.",
};

function nextStep(row: VisitSummary) {
  if (row.issue) return issues[row.issue];
  switch (row.state) {
    case "PENDING_ENTRY":
      return "Verify passage or reversal before starting a visit.";
    case "ACTIVE":
      return "Verify the plate in Exit before checkout.";
    case "CHECKOUT_PENDING":
      return row.amount_rupiah === 0
        ? "Verify the plate in Exit and confirm the zero balance."
        : "Verify the plate and payment status in Exit before collecting or cancelling.";
    case "AWAITING_DEPARTURE":
      return row.barrier_opened
        ? "Barrier opened. Verify passage before confirming departure."
        : "Verify the receipt, vehicle and lane in Exit. Do not charge again.";
    case "CANCELLED":
      return "Entry cancelled. No parking charge.";
    case "REVIEWED":
      return "See review history for the recorded decision.";
    case "COMPLETED":
      return "Departure confirmed.";
  }
}

function QueueRow({ row, review }: { row: VisitSummary; review: () => void }) {
  return (
    <li className="grid gap-2 px-4 py-4 text-sm sm:grid-cols-2 xl:grid-cols-[1fr_1.3fr_1.1fr_1.5fr] xl:gap-5">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <strong className="font-mono text-base">
            {row.plate ?? "Unidentified"}
          </strong>
          <Badge variant={row.issue ? "review" : "secondary"}>
            {states[row.state]}
          </Badge>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {row.lane} · #{row.id.slice(0, 8)}
        </p>
        <Button
          variant="link"
          size="sm"
          className="px-0"
          aria-label={`Review ${row.plate ?? "unidentified vehicle"} ${row.id.slice(0, 8)}`}
          onClick={review}
        >
          Review evidence
        </Button>
      </div>
      <div className="text-xs leading-5 text-muted-foreground">
        {row.entered_at && <p>In · {formatJakartaTime(row.entered_at)}</p>}
        {row.departed_at && <p>Out · {formatJakartaTime(row.departed_at)}</p>}
        {row.updated_at &&
          !row.departed_at &&
          row.updated_at !== row.entered_at && (
            <p>Updated · {formatJakartaTime(row.updated_at)}</p>
          )}
        {row.plate && (
          <p>
            {row.scope === "attempt" && row.exit_source ? (
              "Exit · " + row.exit_source
            ) : (
              <>
                Entry · {row.entry_source ?? "Source unavailable"}
                {row.exit_source && " / Exit · " + row.exit_source}
              </>
            )}
          </p>
        )}
      </div>
      <div>
        {row.amount_rupiah != null && (
          <>
            <p className="font-medium tabular-nums">
              {formatRupiah(row.amount_rupiah)}
            </p>
            <p className="text-xs text-muted-foreground">
              {row.settlement === "CASH"
                ? "Cash received"
                : row.settlement === "NO_PAYMENT_REQUIRED"
                  ? "No payment required"
                  : "Not settled"}
              {row.settled_at && " · " + formatJakartaTime(row.settled_at)}
            </p>
          </>
        )}
      </div>
      <p className={row.issue ? "font-medium text-warning" : undefined}>
        {nextStep(row)}
      </p>
    </li>
  );
}

const limit = 20;

export function OperatorQueue({ lane }: { lane: LaneReview }) {
  const { session } = useAuth();
  const [selected, setSelected] = useState<VisitSummary>();
  const [view, setView] = useState("open");
  const [offset, setOffset] = useState(0);
  const queue = useQuery({
    queryKey: ["visit-queue", view, offset],
    queryFn: ({ signal }) =>
      request<VisitQueue>(
        `/api/visits?view=${view}&offset=${offset}&limit=${limit}`,
        { signal },
      ),
    gcTime: 0,
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  const data = queue.isError ? undefined : queue.data;
  return (
    <section
      id="visit-queue"
      tabIndex={-1}
      aria-labelledby="queue-title"
      className="mt-5 border bg-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <div>
          <h2 id="queue-title" className="text-lg font-semibold tracking-tight">
            Visit queue
          </h2>
          <p className="text-sm text-muted-foreground" role="status">
            {data && (
              <>
                <strong className="text-foreground">{data.inside}</strong>{" "}
                inside ·{" "}
                <strong className="text-foreground">
                  {data.pending_entry}
                </strong>{" "}
                pending entry ·{" "}
              </>
            )}
            All times WIB
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={view}
            onValueChange={(value) => {
              setOffset(0);
              setView(value);
            }}
          >
            <SelectTrigger aria-label="Visit view">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(views).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            onClick={() => void queue.refetch()}
            aria-label="Refresh queue"
          >
            <RefreshCw
              className={queue.isFetching ? "animate-spin" : undefined}
            />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
          {session?.user.role === "admin" && <RetentionSettings />}
        </div>
      </div>
      {queue.isPending && (
        <p role="status" className="p-4">
          Loading visits…
        </p>
      )}
      {queue.isError && (
        <Alert variant="destructive">
          <AlertDescription>
            Queue unavailable. Refresh before acting on a visit.{" "}
            {queue.error.message}
          </AlertDescription>
        </Alert>
      )}
      {data &&
        (data.items.length ? (
          <ul className="divide-y">
            {data.items.map((row) => (
              <QueueRow
                row={row}
                key={row.scope + row.id}
                review={() => setSelected(row)}
              />
            ))}
          </ul>
        ) : (
          <p className="p-4 text-sm text-muted-foreground">
            No records in this view.
          </p>
        ))}
      {(offset > 0 || data?.has_more) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t p-3">
          <Button
            variant="outline"
            disabled={!offset}
            onClick={() => setOffset(offset - limit)}
          >
            Previous
          </Button>
          <span className="text-sm">Page {offset / limit + 1}</span>
          <Button
            variant="outline"
            disabled={!data?.has_more}
            onClick={() => setOffset(offset + limit)}
          >
            Next
          </Button>
        </div>
      )}
      {selected && (
        <ExceptionReview
          row={selected}
          lane={lane}
          close={() => setSelected(undefined)}
        />
      )}
    </section>
  );
}
