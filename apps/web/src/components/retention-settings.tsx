import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { jsonRequest, request, type RetentionPolicy } from "@/lib/api";

const path = "/api/admin/evidence-retention";

export function RetentionSettings() {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline">Photo retention</Button>
      </SheetTrigger>
      <SheetContent className="vehicle-drawer">
        <SheetHeader>
          <SheetTitle>Photo retention</SheetTitle>
          <SheetDescription>
            Cleanup runs at server startup and every hour. Open visits and
            unresolved cases stay protected.
          </SheetDescription>
        </SheetHeader>
        <RetentionForm />
      </SheetContent>
    </Sheet>
  );
}

function RetentionForm() {
  const client = useQueryClient();
  const policy = useQuery({
    queryKey: ["photo-retention"],
    queryFn: ({ signal }) => request<RetentionPolicy>(path, { signal }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const [days, setDays] = useState<string>();
  const update = useMutation({
    mutationFn: (body: RetentionPolicy) =>
      jsonRequest<RetentionPolicy>(path, body, "PUT"),
    onSuccess: (saved) => client.setQueryData(["photo-retention"], saved),
    retry: false,
  });
  const current = policy.data;
  if (!current)
    return (
      <p className="px-4" role="status">
        {policy.error?.message ?? "Loading policy…"}
      </p>
    );
  return (
    <form
      className="vehicle-drawer-body grid gap-4 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        if (days && !update.isPending)
          update.mutate({ version: current.version, days: Number(days) });
      }}
    >
      <Label htmlFor="retention-days">Keep photos for (days)</Label>
      <Input
        id="retention-days"
        type="number"
        min={1}
        max={36500}
        required
        value={days ?? current.days}
        disabled={update.isPending}
        onChange={(e) => setDays(e.target.value)}
      />
      <p>
        Count from departure, cancellation or the recorded resolution of a
        standalone case. The default is 30 days.
      </p>
      <p>
        Changes apply to existing photos. Expired photos cannot be recovered
        here. Receipts, plate reads and review history stay available.
      </p>
      <Button
        type="submit"
        disabled={update.isPending || !days || Number(days) === current.days}
      >
        Save retention
      </Button>
      {update.isSuccess && Number(days) === current.days && (
        <p role="status">
          Saved photo retention for {current.days}{" "}
          {current.days === 1 ? "day" : "days"}.
        </p>
      )}
      {update.error && <p role="alert">{update.error.message}</p>}
    </form>
  );
}
