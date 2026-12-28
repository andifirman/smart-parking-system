import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { EvidencePhoto } from "@/components/evidence-preview";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  jsonRequest,
  request,
  type PlateAttempt,
  type ReviewDecision,
  type ReviewDetail,
  type ReviewResult,
  type VisitSummary,
} from "@/lib/api";
import {
  formatJakartaTime,
  formatMembershipBenefit,
  rateLabel,
} from "@/lib/format";

const labels = {
  correct: "Verify a corrected plate",
  no_entry: "Confirm vehicle did not enter",
  recover: "Apply saved movement",
  escalate: "Escalate to admin",
  release: "Complete admin review",
};

export type LaneReview = {
  canResume: (row: VisitSummary) => boolean;
  resume: (attempt?: PlateAttempt) => void;
  onDecision: (row: VisitSummary, result: ReviewResult) => void;
};

export function ExceptionReview({
  row,
  lane,
  close,
}: {
  row: VisitSummary;
  lane: LaneReview;
  close: () => void;
}) {
  const client = useQueryClient();
  const path = `/api/reviews/${row.scope}/${row.id}`;
  const [action, setAction] = useState<ReviewDecision["action"]>();
  const [selectedPhoto, setSelectedPhoto] = useState<string>();
  const [verified, setVerified] = useState(false);
  const [plate, setPlate] = useState("");
  const [reason, setReason] = useState("");
  const query = useQuery({
    queryKey: ["review", row.scope, row.id],
    queryFn: ({ signal }) => request<ReviewDetail>(path, { signal }),
    gcTime: 0,
    retry: false,
  });
  const decision = useMutation({
    mutationFn: (body: ReviewDecision) => jsonRequest<ReviewResult>(path, body),
    onSuccess: (result) => {
      void client.invalidateQueries({ queryKey: ["visit-queue"] });
      lane.onDecision(row, result);
    },
    retry: false,
  });
  const detail = query.isError ? undefined : query.data;
  const saved = decision.data;
  const photos = detail?.photo_attempts ?? [];
  const photo =
    selectedPhoto && photos.includes(selectedPhoto) ? selectedPhoto : photos[0];
  const canResume = lane.canResume(row);
  const terminal = detail && ["CANCELLED", "COMPLETED"].includes(detail.state);
  const canExit =
    detail &&
    ["CHECKOUT_PENDING", "AWAITING_DEPARTURE"].includes(detail.state) &&
    detail.actions.includes("escalate");
  const error = query.error ?? decision.error;
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open && !decision.isPending) close();
      }}
    >
      <SheetContent
        className="vehicle-drawer"
        showCloseButton={!decision.isPending}
      >
        <SheetHeader>
          <SheetTitle>Review {row.plate ?? "unidentified vehicle"}</SheetTitle>
          <SheetDescription>
            {row.lane} · #{row.id.slice(0, 8)} · No barrier command is sent.
          </SheetDescription>
        </SheetHeader>
        <div className="vehicle-drawer-body grid gap-4">
          {query.isPending && <p role="status">Loading evidence…</p>}
          {detail && (
            <>
              <div className="grid gap-1 border-b pb-3">
                <strong>Recorded evidence</strong>
                <p>
                  {detail.evidence.replaceAll("_", " ")} · #
                  {detail.evidence_id.slice(0, 8)}
                </p>
                {detail.evidence_time && (
                  <p>{formatJakartaTime(detail.evidence_time)} WIB</p>
                )}
                {detail.saved_terms && (
                  <p>
                    Original terms · {detail.saved_terms.rate.name} ·{" "}
                    {rateLabel(detail.saved_terms.rate)}
                    {detail.saved_terms.benefit &&
                      " · " +
                        formatMembershipBenefit(detail.saved_terms.benefit)}
                  </p>
                )}
                {detail.attempt && (
                  <p>
                    {detail.attempt.lane} ·{" "}
                    {detail.attempt.source ?? "Unverified"} ·{" "}
                    {detail.attempt.plate ?? "No verified plate"}
                  </p>
                )}
                {detail.attempt?.reads.flat().map((read, i) => (
                  <p key={i}>
                    OCR {read.plate_text || "unreadable"} · {read.status} ·{" "}
                    {(read.ocr_confidence * 100).toFixed(1)}%
                  </p>
                ))}
              </div>
              {!saved && photo && (
                <div className="min-w-0">
                  {photos.length > 1 && (
                    <div className="flex flex-wrap gap-2">
                      {photos.map((id, i) => (
                        <Button
                          key={id}
                          variant={id === photo ? "default" : "outline"}
                          size="sm"
                          aria-pressed={id === photo}
                          onClick={() => setSelectedPhoto(id)}
                        >
                          {i === 0
                            ? "Entry photo"
                            : "Exit photo" + (photos.length > 2 ? " " + i : "")}
                        </Button>
                      ))}
                    </div>
                  )}
                  <EvidencePhoto path={path} attempt={photo} />
                </div>
              )}
              {saved ? (
                <div className="grid gap-3" role="status">
                  <strong>Review saved</strong>
                  <p>
                    {saved.record.outcome.replaceAll("_", " ")} ·{" "}
                    {saved.record.before} → {saved.record.after}
                  </p>
                  {saved.corrected && (
                    <>
                      <p>
                        Recheck the corrected plate in the lane before
                        proceeding.
                      </p>
                      <Button
                        disabled={!canResume}
                        onClick={() => {
                          close();
                          lane.resume(saved.corrected!);
                        }}
                      >
                        Continue with {saved.corrected.plate}
                      </Button>
                    </>
                  )}
                  <Button variant="outline" onClick={close}>
                    Back to queue
                  </Button>
                </div>
              ) : (
                <>
                  {canExit && (
                    <div className="grid gap-2">
                      <p>
                        Verify the physical plate in Exit to check the receipt,
                        reconcile cash or confirm passage.
                      </p>
                      <Button
                        disabled={!canResume}
                        onClick={() => {
                          close();
                          lane.resume();
                        }}
                      >
                        Verify in Exit
                      </Button>
                    </div>
                  )}
                  {!canResume &&
                    (canExit || detail.actions.includes("correct")) && (
                      <p>
                        Finish the current lane review before switching
                        vehicles.
                      </p>
                    )}
                  {!detail.actions.length &&
                    detail.history[0]?.outcome === "escalated" && (
                      <p>On hold for admin review.</p>
                    )}
                  {!!detail.actions.length && (
                    <form
                      className="grid gap-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (action && !decision.isPending)
                          decision.mutate({
                            action,
                            revision: detail.revision,
                            verified,
                            reason,
                            ...(action === "correct" ? { plate } : {}),
                          });
                      }}
                    >
                      <fieldset
                        className="grid gap-3"
                        disabled={decision.isPending}
                      >
                        <legend className="mb-2 font-semibold">
                          Review decision
                        </legend>
                        {detail.actions.map((value) => (
                          <Label key={value}>
                            <input
                              type="radio"
                              name="decision"
                              value={value}
                              checked={action === value}
                              disabled={value === "correct" && !canResume}
                              onChange={() => {
                                setAction(value);
                                setVerified(false);
                              }}
                            />
                            {labels[value]}
                          </Label>
                        ))}
                      </fieldset>
                      {action && (
                        <>
                          {terminal && action === "escalate" && (
                            <p>
                              Protect retained photos from cleanup until an
                              admin releases the hold.
                            </p>
                          )}
                          {action === "release" && (
                            <p>
                              {row.scope === "attempt"
                                ? "Close only this read. The existing visit stays unchanged."
                                : terminal
                                  ? "Resume photo cleanup. Overdue photos may expire on the next run."
                                  : "Remove the hold and repeat normal checks. The visit stays open."}
                            </p>
                          )}
                          {action === "recover" && (
                            <p>
                              Use the original recorded time and terms. Escalate
                              if the evidence is uncertain.
                            </p>
                          )}
                          {action === "correct" && (
                            <Label>
                              Physical plate
                              <Input
                                value={plate}
                                maxLength={32}
                                required
                                autoComplete="off"
                                onChange={(e) => setPlate(e.target.value)}
                              />
                            </Label>
                          )}
                          <Label className="grid">
                            Reason and evidence
                            <Input
                              required
                              autoComplete="off"
                              maxLength={500}
                              value={reason}
                              onChange={(e) => setReason(e.target.value)}
                            />
                          </Label>
                          {action !== "escalate" && (
                            <Label className="items-start leading-snug">
                              <Checkbox
                                checked={verified}
                                onCheckedChange={(v) => setVerified(v === true)}
                              />
                              {action === "no_entry"
                                ? "I verified this vehicle did not cross the entrance."
                                : "I physically verified the vehicle and checked the evidence."}
                            </Label>
                          )}
                          <Button
                            type="submit"
                            disabled={
                              decision.isPending ||
                              !reason.trim() ||
                              (action !== "escalate" && !verified) ||
                              (action === "correct" &&
                                (!canResume || !plate.trim()))
                            }
                          >
                            Save review
                          </Button>
                        </>
                      )}
                    </form>
                  )}
                </>
              )}
              {detail.history.length > 0 && (
                <section className="grid gap-2 border-t pt-3">
                  <strong>Review history</strong>
                  {detail.history.map((item, i) => (
                    <div key={i} className="break-words text-sm">
                      <p>
                        {item.actor_name} ·{" "}
                        {formatJakartaTime(item.recorded_at)} WIB
                      </p>
                      <p>
                        {item.outcome.replaceAll("_", " ")} · {item.before} →{" "}
                        {item.after}
                      </p>
                      <p>
                        {item.reason} · #{item.evidence_id.slice(0, 8)}
                      </p>
                    </div>
                  ))}
                </section>
              )}
            </>
          )}
          {error && (
            <Alert variant="destructive">
              <AlertDescription>
                {error.message} Close and reopen the review to check the current
                record.
              </AlertDescription>
            </Alert>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
