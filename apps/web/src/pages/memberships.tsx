import { useEffect, useRef, useState } from "react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { AppHeader } from "@/components/app-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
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
import { useAuth } from "@/hooks/auth-context";
import {
  ApiError,
  jsonRequest,
  request,
  type MembershipLookup,
  type MembershipPage,
  type MembershipPayment,
} from "@/lib/api";
import { formatDate, formatJakartaTime, formatRupiah } from "@/lib/format";
import {
  forgetPendingMembershipPayment,
  pendingMembershipPayment,
  rememberMembershipPayment,
  type PendingMembershipPayment,
} from "@/lib/pending-membership-payment";
import { MembershipBadge, MembershipDetail } from "@/pages/membership-detail";

type Target = { plate: string } | { id: string };

export function MembershipsPage() {
  const { session } = useAuth();
  const client = useQueryClient();
  const [pending, setPending] = useState(() =>
    pendingMembershipPayment(session!),
  );
  const [target, setTarget] = useState<Target | null>(() =>
    pending
      ? pending.operation === "enrollment"
        ? { plate: pending.body.plate }
        : { id: pending.membership_id }
      : null,
  );
  const [receipt, setReceipt] = useState<MembershipPayment | null>(null);
  const [storageError, setStorageError] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [offset, setOffset] = useState(0);
  const detailRegion = useRef<HTMLElement>(null);
  const details = useQuery({
    queryKey: ["memberships", "detail", target],
    enabled: Boolean(target),
    queryFn: ({ signal }) =>
      request<MembershipLookup>(
        target && "id" in target
          ? `/api/memberships/${target.id}`
          : `/api/memberships/lookup?plate=${encodeURIComponent(target && "plate" in target ? target.plate : "")}`,
        { signal },
      ),
    refetchOnWindowFocus: true,
    retry: false,
  });
  const members = useQuery({
    queryKey: ["memberships", "list", search, status, offset],
    queryFn: ({ signal }) =>
      request<MembershipPage>(
        `/api/memberships?q=${encodeURIComponent(search)}&status=${status}&offset=${offset}&limit=25`,
        { signal },
      ),
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
    retry: false,
  });
  useEffect(() => {
    if (target) detailRegion.current?.focus();
  }, [target]);
  const payment = useMutation({
    mutationFn: (intent: PendingMembershipPayment) =>
      jsonRequest<MembershipPayment>(
        intent.operation === "enrollment"
          ? "/api/memberships"
          : `/api/memberships/${intent.membership_id}/renew`,
        intent.body,
      ),
    onSuccess: async (value) => {
      forgetPendingMembershipPayment();
      setPending(null);
      setReceipt(value);
      setTarget({ id: value.membership_id });
      await client.invalidateQueries({ queryKey: ["memberships"] });
    },
    onError: (error) => {
      if (
        error instanceof ApiError &&
        error.status >= 400 &&
        error.status < 500 &&
        error.status !== 408
      ) {
        forgetPendingMembershipPayment();
        setPending(null);
      }
    },
    retry: false,
  });
  const locked = Boolean(pending) || payment.isPending;
  const recordPayment = (name: string) => {
    const data = details.data;
    if (locked || !data?.configuration || !data.quote) return;
    const body = {
      request_id: crypto.randomUUID(),
      expected_configuration_version: data.configuration.version,
      quote_date: data.server_date,
      payment_confirmed: true,
    };
    const intent: PendingMembershipPayment = data.membership
      ? {
          operation: "renewal",
          membership_id: data.membership.id,
          body: {
            ...body,
            expected_version: data.membership.version,
            expected_vehicle_version: data.membership.vehicle.version,
          },
        }
      : {
          operation: "enrollment",
          body: {
            ...body,
            plate: data.plate,
            customer_name: name,
            expected_vehicle_version: data.vehicle?.version ?? null,
          },
        };
    setStorageError("");
    setReceipt(null);
    try {
      rememberMembershipPayment(session!, intent);
      setPending(intent);
      payment.mutate(intent);
    } catch (error) {
      setStorageError((error as Error).message);
    }
  };
  const open = (value: Target) => {
    if (locked) return;
    payment.reset();
    setStorageError("");
    setReceipt(null);
    setTarget(value);
  };
  const refresh = () => {
    payment.reset();
    void client.invalidateQueries({ queryKey: ["memberships"] });
  };
  return (
    <>
      <AppHeader title="Memberships" />
      <main id="main-content" tabIndex={-1} className="memberships-page">
        <div className="page-heading">
          <h1>Memberships</h1>
          <p>Enroll, renew and record full cash payments.</p>
        </div>
        <section
          className="membership-lookup"
          aria-labelledby="find-member-title"
        >
          <div>
            <h2 id="find-member-title">Find a vehicle</h2>
            <p>
              Look up a plate to review its membership or enroll a new customer.
            </p>
          </div>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              open({
                plate: String(
                  new FormData(event.currentTarget).get("plate"),
                ).trim(),
              });
            }}
          >
            <FieldGroup className="membership-find-fields">
              <Field>
                <FieldLabel htmlFor="member-plate">Vehicle plate</FieldLabel>
                <Input
                  id="member-plate"
                  name="plate"
                  required
                  maxLength={32}
                  placeholder="B 1497 LK"
                  autoComplete="off"
                  disabled={locked}
                />
              </Field>
              <Button disabled={locked}>Find vehicle</Button>
            </FieldGroup>
          </form>
        </section>
        {pending && (
          <Alert>
            <AlertTitle>
              {payment.isPending
                ? "Recording payment…"
                : "Payment save needs confirmation"}
            </AlertTitle>
            <AlertDescription>
              {payment.isPending
                ? "Wait for the saved receipt before continuing."
                : "Retry this save to check its outcome. Do not collect cash again. The same payment reference will be used."}
            </AlertDescription>
            {!payment.isPending && (
              <Button variant="outline" onClick={() => payment.mutate(pending)}>
                Retry payment save
              </Button>
            )}
          </Alert>
        )}
        {payment.isError && (
          <Alert variant="destructive">
            <AlertTitle>
              {pending ? "Save not confirmed" : "Payment save rejected"}
            </AlertTitle>
            <AlertDescription>{payment.error.message}</AlertDescription>
            {!pending && (
              <Button variant="outline" onClick={refresh}>
                Refresh membership details
              </Button>
            )}
          </Alert>
        )}
        {storageError && (
          <Alert variant="destructive">
            <AlertTitle>Payment not submitted</AlertTitle>
            <AlertDescription>{storageError}</AlertDescription>
          </Alert>
        )}
        {receipt && (
          <Alert>
            <AlertTitle>
              {receipt.method === "cash"
                ? "Cash payment recorded"
                : "Membership period recorded — no payment required"}
            </AlertTitle>
            <AlertDescription>
              {receipt.plate} · {receipt.customer_name} ·{" "}
              {formatRupiah(receipt.amount_rupiah)}
              <br />
              {formatDate(receipt.period_start)} –{" "}
              {formatDate(receipt.period_end)}
              <br />
              By {receipt.actor_name} · {formatJakartaTime(receipt.paid_at)}{" "}
              Jakarta
            </AlertDescription>
          </Alert>
        )}
        {target && (
          <section
            ref={detailRegion}
            tabIndex={-1}
            className="membership-detail"
            aria-label="Membership details"
          >
            {details.isPending ? (
              <p role="status">Loading vehicle and membership…</p>
            ) : details.isError ? (
              <Alert variant="destructive">
                <AlertTitle>Membership unavailable</AlertTitle>
                <AlertDescription>{details.error.message}</AlertDescription>
                <Button
                  variant="outline"
                  onClick={() => void details.refetch()}
                >
                  Try again
                </Button>
              </Alert>
            ) : (
              <MembershipDetail
                key={`${details.data.membership?.id ?? details.data.plate}:${details.data.membership?.version ?? 0}:${details.data.vehicle?.version ?? 0}:${details.data.configuration?.version ?? 0}:${details.data.server_date}`}
                details={details.data}
                locked={locked || details.isFetching}
                pay={recordPayment}
                refresh={refresh}
              />
            )}
          </section>
        )}
        <section
          className="membership-records"
          aria-labelledby="member-list-title"
        >
          <div className="membership-list-toolbar">
            <h2 id="member-list-title">Registered memberships</h2>
            <form
              role="search"
              onSubmit={(event) => {
                event.preventDefault();
                setSearch(
                  String(new FormData(event.currentTarget).get("q")).trim(),
                );
                setOffset(0);
              }}
            >
              <Field orientation="horizontal">
                <FieldLabel htmlFor="membership-search" className="sr-only">
                  Search memberships
                </FieldLabel>
                <Input
                  id="membership-search"
                  name="q"
                  placeholder="Plate or customer"
                  maxLength={100}
                />
                <Button variant="outline" disabled={members.isFetching}>
                  Search
                </Button>
              </Field>
            </form>
            <Select
              value={status}
              onValueChange={(value) => {
                setStatus(value);
                setOffset(0);
              }}
            >
              <SelectTrigger aria-label="Membership status filter">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="expired">Expired</SelectItem>
                  <SelectItem value="suspended">Suspended</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
          {members.isPending ? (
            <p role="status">Loading memberships…</p>
          ) : members.isError ? (
            <Alert variant="destructive">
              <AlertTitle>Membership list unavailable</AlertTitle>
              <AlertDescription>{members.error.message}</AlertDescription>
              <Button variant="outline" onClick={() => void members.refetch()}>
                Reload list
              </Button>
            </Alert>
          ) : !members.data.items.length ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>
                  {search || status !== "all"
                    ? "No matching memberships"
                    : "No memberships enrolled"}
                </EmptyTitle>
                <EmptyDescription>
                  Find a vehicle above to enroll a customer or review another
                  plate.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <Table
              aria-label="Membership records"
              aria-busy={members.isFetching}
            >
              <TableHeader>
                <TableRow>
                  <TableHead>Vehicle / customer</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Expiry</TableHead>
                  <TableHead>Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.data.items.map((member) => (
                  <TableRow key={member.id}>
                    <TableCell>
                      <strong className="vehicle-plate">
                        {member.vehicle.plate}
                      </strong>
                      <span className="table-secondary">
                        {member.vehicle.customer_name}
                      </span>
                    </TableCell>
                    <TableCell>
                      <MembershipBadge member={member} />
                    </TableCell>
                    <TableCell>
                      <span className="membership-expiry-label">Expires </span>
                      <time dateTime={member.expires_on}>
                        {formatDate(member.expires_on)}
                      </time>
                    </TableCell>
                    <TableCell>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={locked}
                        onClick={() => open({ id: member.id })}
                      >
                        Open membership
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {members.data && !members.isError && members.data.total > 0 && (
            <div className="vehicle-pagination">
              <span role="status">
                {offset + 1}–{Math.min(offset + 25, members.data.total)} of{" "}
                {members.data.total} memberships
              </span>
              <div className="inline-actions">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!offset || members.isFetching}
                  onClick={() => setOffset(Math.max(0, offset - 25))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={
                    offset + 25 >= members.data.total || members.isFetching
                  }
                  onClick={() => setOffset(offset + 25)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </section>
        <p className="pricing-footnote">
          Payment dates and expiry use Asia/Jakarta. Suspension does not pause
          expiry. Recorded payments are retained; refunds and parking checkout
          are outside this screen.
        </p>
      </main>
    </>
  );
}
