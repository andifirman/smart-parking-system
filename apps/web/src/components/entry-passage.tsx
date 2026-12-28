import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  jsonRequest,
  request,
  type EntryResult,
  type EntrySimulation,
  type Visit,
} from "@/lib/api";
import {
  formatJakartaTime,
  formatMembershipBenefit,
  rateLabel,
} from "@/lib/format";

export function EntryPassage({
  entry,
  onNext,
}: {
  entry: EntryResult;
  onNext: () => void;
}) {
  const client = useQueryClient();
  const url = `/api/visits/${entry.visit_id}`;
  const queryKey = ["visit", entry.visit_id];
  const current = useQuery({
    queryKey,
    queryFn: ({ signal }) => request<Visit>(url, { signal }),
    enabled: entry.simulation_enabled && !entry.opening_authorized,
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
  });
  const simulation = useMutation({
    mutationFn: (body: EntrySimulation) =>
      jsonRequest<Visit>(`${url}/simulate-entry`, body),
    onSuccess: (visit) => client.setQueryData(queryKey, visit),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ["visit-queue"] });
    },
  });

  const visit = current.data;
  const review = visit?.entry_review;
  const terms = visit?.entry_snapshot;
  const finished = visit && visit.state !== "PENDING_ENTRY";
  const busy = current.isFetching || simulation.isPending;
  const error = current.error ?? simulation.error;
  const retry = simulation.isError
    ? simulation.variables
    : review?.outcome !== "timeout" && review;

  function simulate(outcome: EntrySimulation["outcome"]) {
    simulation.mutate({
      request_id: crypto.randomUUID(),
      expected_version: entry.version,
      outcome,
    });
  }

  return (
    <>
      {finished ? (
        <Badge variant={visit.state === "CANCELLED" ? "secondary" : "accept"}>
          {visit.state === "ACTIVE"
            ? "Visit active"
            : visit.state === "CANCELLED"
              ? "Entry cancelled"
              : visit.state}
        </Badge>
      ) : review || error ? (
        <Badge variant="review">Review required</Badge>
      ) : (
        <Badge variant={entry.opening_authorized ? "accept" : "review"}>
          {entry.opening_authorized
            ? "Entry authorized"
            : "Entry already recorded"}
        </Badge>
      )}
      <strong className="plate-number">{entry.plate}</strong>
      <span>Visit #{entry.visit_id.slice(0, 8)}</span>
      {visit?.state === "CANCELLED" ? (
        "Vehicle reversed before crossing. No parking charge."
      ) : visit?.entered_at && terms ? (
        <>
          <span>Entered {formatJakartaTime(visit.entered_at)} WIB</span>
          <span>
            {terms.rate.name} · {rateLabel(terms.rate)}
          </span>
          {terms.benefit && (
            <span>{formatMembershipBenefit(terms.benefit)}</span>
          )}
        </>
      ) : (
        !finished && (
          <>
            {!entry.opening_authorized &&
              "No new opening authorized. Check the existing visit before proceeding."}
            {review?.outcome === "timeout"
              ? "Passage timed out. Entry remains pending. Verify the vehicle’s movement before continuing."
              : review
                ? "Movement recorded. Retry the saved outcome to finish this visit."
                : entry.opening_authorized &&
                  !error && (
                    <>
                      <span>
                        {entry.entry_pricing === "member"
                          ? "Member benefit available"
                          : "Regular rate"}{" "}
                        at authorization
                      </span>
                      Pending entry. Passage has not been confirmed.
                    </>
                  )}
          </>
        )
      )}
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error.message}</AlertDescription>
        </Alert>
      )}
      {finished || !entry.simulation_enabled ? (
        <Button className="w-full" onClick={onNext}>
          Next vehicle <ArrowRight data-icon="inline-end" />
        </Button>
      ) : (
        <div
          className="flex w-full flex-col gap-2"
          role="group"
          aria-label="Entry simulation"
        >
          {busy ? (
            <span>
              {current.isFetching ? "Checking visit…" : "Recording movement…"}
            </span>
          ) : retry ? (
            <Button onClick={() => simulation.mutate(retry)}>
              Retry saved outcome
            </Button>
          ) : (
            !error && (
              <>
                <span className="font-medium">Simulate entry</span>
                <Button onClick={() => simulate("passed")}>
                  Vehicle crossed
                </Button>
                <Button variant="outline" onClick={() => simulate("reversed")}>
                  Vehicle reversed
                </Button>
                {!review && (
                  <Button variant="ghost" onClick={() => simulate("timeout")}>
                    Simulate timeout
                  </Button>
                )}
              </>
            )
          )}
          {error && !busy && (
            <Button
              variant="outline"
              onClick={() => {
                simulation.reset();
                void current.refetch();
              }}
            >
              Check current visit
            </Button>
          )}
        </div>
      )}
    </>
  );
}
