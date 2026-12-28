import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, LoaderCircle, ScanLine } from "lucide-react";
import { OperatorQueue } from "@/components/visit-queue";
import { AppHeader } from "@/components/app-header";
import { CameraPanel, SensorStrip } from "@/components/camera-panel";
import { ExitActions, ExitReview } from "@/components/exit-review";
import { EntryPassage } from "@/components/entry-passage";
import { CapturePlateReview } from "@/components/capture-plate-review";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/auth-context";
import {
  clearCashReview,
  pendingCashReview,
  rememberCashReview,
} from "@/lib/cash-review";
import { useCamera } from "@/hooks/use-camera";
import {
  useSensorTrigger,
  type CaptureDirection,
} from "@/hooks/use-inspection";
import {
  ApiError,
  healthOptions,
  request,
  sensorOptions,
  type CaptureResult,
  type CashRequest,
  type CashReview,
  type CheckoutAction,
  type CheckoutResult,
  type EntryRequest,
  type EntryResult,
  type ExitAction,
  type ExitRequest,
  type ExitResult,
  type PlateAttempt,
  type PlateReview,
} from "@/lib/api";

function checkoutPath(action: CheckoutAction) {
  if ("cash_received" in action)
    return "reason" in action ? "/reconcile" : "/settle";
  if ("amount_rupiah" in action) return "/reserve";
  if ("unpaid_confirmed" in action) return "/cancel";
  return "";
}

export function OperationsPage() {
  const { session } = useAuth();
  const client = useQueryClient();
  const [unconfirmed, setUnconfirmed] = useState(() =>
    pendingCashReview(session!),
  );
  const camera = useCamera();
  const sensor = useQuery(sensorOptions);
  const health = useQuery(healthOptions);
  const [direction, setDirection] = useState<CaptureDirection>("entry");
  const [id, setId] = useState<string>(() => crypto.randomUUID());
  const [attempt, setAttempt] = useState<PlateAttempt>();
  const [exit, setExit] = useState<ExitResult & { authorized?: boolean }>();
  const [exitRetry, setExitRetry] = useState<ExitAction>();
  const [entry, setEntry] = useState<EntryResult>();
  const [entryRequestId, setEntryRequestId] = useState(() =>
    crypto.randomUUID(),
  );
  const [capture, setCapture] = useState<CaptureResult>();
  const result = capture?.result;
  const [editing, setEditing] = useState(false);
  const [arrival, setArrival] = useState(false);
  const [pending, setPending] = useState<
    "capture" | "review" | "checkout" | "departure" | CaptureDirection | null
  >(null);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  const unavailable = health.isError || health.data?.models_loaded === false;
  const locked = !!(pending || editing || attempt || error);
  const bill = exit?.action === "resume_checkout" ? exit.checkout : null;
  const reviewId = bill?.id ?? unconfirmed;
  const review = useQuery({
    queryKey: ["cash-review", reviewId],
    queryFn: ({ signal }) =>
      request<CashReview>(
        "/api/operations/cash-review" +
          (reviewId ? "?checkout_id=" + encodeURIComponent(reviewId) : ""),
        { signal },
      ),
    enabled: !locked || !!bill,
    refetchInterval: 5000,
    gcTime: 0,
    retry: false,
  });
  const changed =
    bill &&
    (review.isError ||
      (review.data && review.data.status !== (exit?.cash_status ?? "clear")));
  const resolved =
    attempt && ["VERIFIED", "DENIED", "HELD"].includes(attempt.status);
  const ready = attempt?.status === "READY" && !editing;
  const canCheck =
    !entry &&
    exit?.action !== "completed" &&
    (ready || attempt?.status === "VERIFIED");
  const retry = attempt?.status === "RETRY" && !editing && !arrival && !error;
  const reads = attempt?.reads ?? [];
  const choices = [
    ...new Set(
      reads
        .flat()
        .map((item) => item.plate_text)
        .filter(Boolean),
    ),
  ];
  const trigger = useSensorTrigger(sensor.data, () => {
    if (locked || active.current) setArrival(true);
    else if (camera.phase === "ready" && !unavailable) void submit();
  });

  function reset() {
    trigger.disarm();
    active.current?.abort();
    active.current = null;
    setPending(null);
    setId(crypto.randomUUID());
    setAttempt(undefined);
    setEntry(undefined);
    setExit(undefined);
    setExitRetry(undefined);
    setEntryRequestId(crypto.randomUUID());
    setCapture(undefined);
    setError("");
    setArrival(false);
    setEditing(false);
  }

  async function submit(action?: PlateReview | CaptureDirection | ExitAction) {
    if (active.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    const exitAction =
      typeof action === "object" && "visit_id" in action ? action : undefined;
    setPending(
      exitAction
        ? "outcome" in exitAction
          ? "departure"
          : "checkout"
        : typeof action === "string"
          ? action
          : action
            ? "review"
            : "capture",
    );
    setExitRetry(undefined);
    setExit(undefined);
    setError("");
    const url = `/api/operations/${id}`;
    const json = (body: unknown) => ({
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    try {
      if (exitAction && "outcome" in exitAction) {
        const saved = await request<ExitResult>(
          `${url}/simulate-departure`,
          json(exitAction),
        );
        if (!signal.aborted) setExit(saved);
        return;
      }
      const checkout = exitAction;
      let authorizedReceipt: string | undefined;
      if (checkout) {
        if ("cash_received" in checkout) {
          rememberCashReview(session!, checkout.checkout_id);
          setUnconfirmed(checkout.checkout_id);
        }
        const saved = await request<CheckoutResult | CashRequest>(
          `${url}/checkout${checkoutPath(checkout)}`,
          json(checkout),
        );
        if ("opening_authorized" in saved && saved.opening_authorized)
          authorizedReceipt = saved.receipt?.request_id;
        // A replay can return an earlier event. Only show the current visit.
        action = "exit";
      }
      if (typeof action === "string") {
        if (
          !canCheck ||
          !attempt?.plate ||
          attempt.direction !== action ||
          direction !== action ||
          attempt.lane !== `${action}-1`
        ) {
          throw new Error(
            "Review the current plate and lane before continuing.",
          );
        }
        const body: EntryRequest | ExitRequest =
          action === "entry"
            ? {
                request_id: entryRequestId,
                direction: action,
                lane: "entry-1",
                plate: attempt.plate,
              }
            : { direction: action, lane: "exit-1", plate: attempt.plate };
        const options = json(body);
        if (action === "entry") {
          const saved = await request<EntryResult>(`${url}/entry`, options);
          if (!signal.aborted) setEntry(saved);
        } else {
          const matched = await request<ExitResult>(`${url}/exit`, options);
          if (signal.aborted) return;
          if (
            matched.receipt &&
            matched.receipt.checkout_id ===
              (checkout && "cash_received" in checkout
                ? checkout.checkout_id
                : unconfirmed)
          ) {
            clearCashReview();
            setUnconfirmed(undefined);
          }
          setExit({
            ...matched,
            authorized:
              !!authorizedReceipt &&
              matched.action === "verify_settlement" &&
              (!matched.event || matched.event.command === "settle_checkout") &&
              matched.receipt?.request_id === authorizedReceipt,
          });
        }
      } else if (action) {
        const saved = await request<PlateAttempt>(
          `${url}/review`,
          json(action),
        );
        if (!signal.aborted) {
          setAttempt(saved);
          // The verified plate may select an earlier frame instead of this retry.
          if (saved.reads.length > 1) setCapture(undefined);
        }
      } else {
        const image = await camera.capture();
        if (signal.aborted) return;
        const form = new FormData();
        form.append("image", image);
        const params = new URLSearchParams({
          direction,
          expected_reads: String(reads.length),
          same_vehicle: String(retry),
        });
        const data = await request<CaptureResult>(`${url}/capture?${params}`, {
          method: "POST",
          body: form,
          signal,
        });
        if (!signal.aborted) {
          setAttempt(data.attempt);
          setCapture(data);
        }
      }
    } catch (cause) {
      if (
        !signal.aborted &&
        exitAction &&
        (!(cause instanceof ApiError) || cause.status >= 500)
      )
        setExitRetry(exitAction);
      if (!signal.aborted)
        setError(
          cause instanceof Error
            ? cause.message
            : "Could not save the attempt.",
        );
    } finally {
      if (active.current === controller) {
        void client.invalidateQueries({ queryKey: ["visit-queue"] });
        active.current = null;
        setPending(null);
      }
    }
  }

  function verify(plate?: string) {
    void submit({
      direction,
      expected_reads: reads.length,
      decision: plate ? "verified" : "unverifiable",
      plate,
    });
  }

  const label = direction === "entry" ? "Entry" : "Exit";
  const problem =
    camera.error || trigger.error || trigger.simulation.error?.message;
  return (
    <div className="inspection-app">
      <AppHeader title="Parking operations">
        <span className="model-status">
          {unavailable
            ? "Recognition unavailable"
            : health.isPending
              ? "Connecting…"
              : "Models ready"}
        </span>
      </AppHeader>
      <main id="main-content" tabIndex={-1} className="inspection-main">
        <div className="console-layout operations">
          <section className="capture-workspace" aria-labelledby="lane-title">
            <div className="source-toolbar">
              <h1 id="lane-title">{label} lane 1</h1>
              <a className="text-sm font-medium underline" href="#visit-queue">
                Visit queue
              </a>
              <span className="text-xs text-muted-foreground">
                {locked
                  ? "Finish this vehicle to switch modes"
                  : "Ready for a vehicle"}
              </span>
            </div>
            <CameraPanel
              camera={camera}
              direction={direction}
              locked={locked}
              trigger={trigger}
              changeDirection={(value) => {
                if (
                  locked ||
                  (value !== "entry" && value !== "exit") ||
                  value === direction
                )
                  return;
                reset();
                setDirection(value);
              }}
              closeCamera={() => {
                if (pending === "capture") reset();
                trigger.disarm();
                camera.stop();
              }}
            >
              {pending === "capture" ? (
                <Button variant="outline" onClick={reset}>
                  Cancel capture
                </Button>
              ) : !locked || retry ? (
                <Button
                  onClick={() => void submit()}
                  disabled={camera.phase !== "ready" || unavailable}
                >
                  <ScanLine data-icon="inline-start" />
                  {retry ? "Retry same vehicle" : "Capture plate"}
                </Button>
              ) : null}
            </CameraPanel>
            <SensorStrip
              sensor={sensor}
              trigger={trigger}
              pending={!!pending}
            />
            {problem && (
              <Alert variant="destructive" className="action-alert">
                <AlertDescription>{problem}</AlertDescription>
              </Alert>
            )}
            {arrival && (
              <Alert className="action-alert">
                <AlertTitle>Another vehicle detected</AlertTitle>
                <AlertDescription>
                  Finish the current review. Capture the next vehicle
                  separately.
                </AlertDescription>
              </Alert>
            )}
            {reads.length > 0 && (
              <div className="read-history">
                <h2>Camera reads</h2>
                {reads.map((frame, index) => (
                  <div key={index}>
                    <span>Frame {index + 1}</span>
                    {frame.length
                      ? frame.map((item, i) => (
                          <span key={i}>
                            <strong>{item.plate_text || "Unreadable"}</strong>{" "}
                            {item.status} ·{" "}
                            {(item.ocr_confidence * 100).toFixed(1)}%
                          </span>
                        ))
                      : "No plate detected"}
                  </div>
                ))}
              </div>
            )}
          </section>
          <aside
            className="recognition-panel"
            aria-labelledby="review-title"
            aria-busy={!!pending}
          >
            <div className="recognition-heading">
              <h2 id="review-title">{label} review</h2>
              {locked && <span>#{id.slice(0, 8)}</span>}
            </div>
            {(!locked || (error && unconfirmed && !exitRetry)) &&
              (unconfirmed ||
                review.isError ||
                review.data?.status === "reserved") && (
                <Alert className="action-alert">
                  <AlertTitle>
                    {review.data?.status === "settled"
                      ? "Cash receipt recorded"
                      : review.isError
                        ? "Cash status unavailable"
                        : "Cash review required"}
                  </AlertTitle>
                  <AlertDescription>
                    Verify the vehicle in Exit and check the current receipt and
                    cash custody. Do not collect again.
                  </AlertDescription>
                </Alert>
              )}
            <div className="operation-status" role="status">
              {pending ? (
                <span className="flex items-center gap-2">
                  <LoaderCircle
                    className="size-4 animate-spin"
                    aria-hidden="true"
                  />
                  {pending === "capture"
                    ? "Reading plate…"
                    : pending === "entry"
                      ? "Checking entry…"
                      : pending === "exit"
                        ? "Finding open visit…"
                        : pending === "departure"
                          ? "Recording departure event…"
                          : pending === "checkout"
                            ? "Checking checkout…"
                            : "Saving review…"}
                </span>
              ) : entry ? (
                <EntryPassage entry={entry} onNext={reset} />
              ) : exit && attempt ? (
                <ExitReview match={exit} attempt={attempt} />
              ) : attempt?.status === "DENIED" ? (
                <>
                  <Badge variant="reject">Entry denied</Badge>Plate could not be
                  verified.
                </>
              ) : attempt?.status === "HELD" ? (
                <>
                  <Badge variant="review">Exit on hold</Badge>Investigate this
                  vehicle before departure.
                </>
              ) : ready || attempt?.status === "VERIFIED" ? (
                <>
                  {error ? (
                    <Badge variant="review">Review required</Badge>
                  ) : (
                    <Badge variant="accept">Ready for validation</Badge>
                  )}
                  <strong className="plate-number">{attempt?.plate}</strong>
                  <span>
                    {attempt?.source} ·{" "}
                    {ready ? "Automatic read" : "Operator verified"}
                  </span>
                </>
              ) : retry ? (
                <>
                  <Badge variant="review">Uncertain read</Badge>Retry only if
                  the same vehicle is still in view, or verify its plate below.
                </>
              ) : locked ? (
                <>
                  <Badge variant="review">Verification required</Badge>
                  {choices.length > 1
                    ? "Check the vehicle against the camera reads."
                    : "Confirm the plate directly on the vehicle."}
                </>
              ) : unavailable || camera.error ? (
                "Recognition unavailable. Verify the plate manually."
              ) : (
                "Capture a plate with the camera or verify it manually."
              )}
            </div>
            {error && (
              <Alert variant="destructive" className="action-alert">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            {exitRetry && "cash_received" in exitRetry && (
              <Alert className="action-alert">
                <AlertDescription>
                  Payment status unknown. Cash was reported as received. Do not
                  collect again. Retry the original confirmation or recheck the
                  visit.
                </AlertDescription>
              </Alert>
            )}
            {capture?.storage_warning && (
              <Alert variant="destructive" className="action-alert">
                <AlertTitle>Photo not saved</AlertTitle>
                <AlertDescription>
                  {capture.storage_warning} Verify the vehicle directly and
                  notify an admin.
                </AlertDescription>
              </Alert>
            )}
            {result && (
              <figure className="capture-evidence">
                <img
                  src={`data:image/jpeg;base64,${result.annotated_image_base64}`}
                  alt="Captured vehicle with detected plates"
                />
                <figcaption>
                  Frame {reads.length} · {result.processing_ms.toFixed(1)} ms
                </figcaption>
              </figure>
            )}
            {!resolved && !ready && (
              <CapturePlateReview
                key={`${id}:${reads.length}`}
                direction={direction}
                result={result}
                verification={{
                  onEdit: () => setEditing(true),
                  onVerify: verify,
                  disabled: !!pending,
                  choices,
                  multiple: reads.some((frame) => frame.length > 1),
                }}
              />
            )}
            <div className="operation-actions">
              {changed ? (
                <Alert>
                  <AlertTitle>Recheck payment status</AlertTitle>
                  <AlertDescription>
                    {review.data?.status === "reserved"
                      ? "Cash collection is reserved."
                      : "The bill needs a fresh check."}{" "}
                    Do not collect or cancel.
                  </AlertDescription>
                </Alert>
              ) : (
                exit &&
                attempt?.plate && (
                  <ExitActions
                    match={exit}
                    plate={attempt.plate}
                    submit={(body) => void submit(body)}
                  />
                )
              )}
              {exitRetry && (
                <Button onClick={() => void submit(exitRetry)}>
                  {"outcome" in exitRetry
                    ? "Retry departure event"
                    : "cash_received" in exitRetry
                      ? "Retry cash confirmation"
                      : "Retry checkout request"}
                </Button>
              )}
              {canCheck && (
                <Button
                  disabled={!!pending}
                  variant={exit ? "outline" : "default"}
                  onClick={() => void submit(direction)}
                >
                  {direction === "exit"
                    ? exit || error
                      ? "Recheck visit"
                      : "Find open visit"
                    : error
                      ? "Retry entry check"
                      : "Authorize entry"}
                </Button>
              )}
              {ready &&
                !entry &&
                !pending &&
                !exitRetry &&
                !exit?.checkout &&
                !exit?.receipt && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setExit(undefined);
                      setError("");
                      setEditing(true);
                    }}
                  >
                    Correct plate
                  </Button>
                )}
              {!resolved && !ready && (
                <Button
                  variant="ghost"
                  disabled={!!pending}
                  onClick={() => verify()}
                >
                  {direction === "entry"
                    ? "Cannot verify · Deny entry"
                    : "Cannot verify · Hold exit"}
                </Button>
              )}
              {locked &&
                !pending &&
                !entry &&
                !exit?.cash_reference &&
                !exitRetry && (
                  <Button
                    variant={
                      !canCheck && (resolved || ready) ? "default" : "outline"
                    }
                    onClick={reset}
                  >
                    Next vehicle <ArrowRight data-icon="inline-end" />
                  </Button>
                )}
            </div>
            <p className="recognition-note">
              {entry?.simulation_enabled || exit?.simulation_enabled
                ? "Simulation only. No physical barrier will move."
                : direction === "exit"
                  ? "A visit match does not authorize exit or collect payment."
                  : "Entry authorization does not open a physical barrier or start billing."}
            </p>
          </aside>
        </div>
        <OperatorQueue
          lane={{
            canResume: (row) =>
              !pending &&
              !arrival &&
              !exitRetry &&
              !trigger.armed &&
              !trigger.arming &&
              (!locked ||
                (row.scope === "attempt" &&
                  row.id === id &&
                  (!editing || !!resolved) &&
                  !entry &&
                  !exit?.checkout)),
            resume: (corrected) => {
              if (active.current) return;
              reset();
              setDirection(corrected?.direction ?? "exit");
              if (corrected) {
                setId(corrected.id);
                setAttempt(corrected);
              }
              document.getElementById("main-content")?.focus();
            },
            onDecision: (row, result) => {
              if (
                (row.scope === "visit" && row.id === entry?.visit_id) ||
                (result.record.outcome === "escalated" &&
                  (row.scope === "attempt"
                    ? row.id === id
                    : row.id === exit?.visit?.id))
              )
                reset();
            },
          }}
        />
      </main>
    </div>
  );
}
