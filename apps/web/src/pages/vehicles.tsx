import { useRef, useState } from "react";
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
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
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
  type Vehicle,
  type VehicleChanges,
  type VehiclePage,
} from "@/lib/api";

function VehicleEdit({
  vehicle,
  saved,
  close,
}: {
  vehicle: Vehicle;
  saved: (value: Vehicle) => void;
  close: () => void;
}) {
  const { session } = useAuth();
  const client = useQueryClient();
  const [plate, setPlate] = useState(vehicle.plate);
  const [name, setName] = useState(vehicle.customer_name ?? "");
  const [reason, setReason] = useState("");
  const admin = session?.user.role === "admin";
  const plateChanged =
    plate.toUpperCase().replace(/[\s-]/g, "") !== vehicle.plate;
  const update = useMutation({
    mutationFn: () =>
      jsonRequest<Vehicle>(
        `/api/vehicles/${vehicle.id}`,
        {
          customer_name: name.trim() || null,
          expected_version: vehicle.version,
          ...(admin ? { plate, reason } : {}),
        },
        "PATCH",
      ),
    onSuccess: saved,
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409)
        void client.invalidateQueries({ queryKey: ["vehicles"] });
    },
    retry: false,
  });
  return (
    <form
      className="vehicle-drawer-body"
      onSubmit={(event) => {
        event.preventDefault();
        update.mutate();
      }}
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="edit-plate">Plate</FieldLabel>
          <Input
            id="edit-plate"
            value={plate}
            onChange={(event) => setPlate(event.target.value)}
            readOnly={!admin}
            required
            maxLength={32}
            autoComplete="off"
          />
          <FieldDescription>
            {admin
              ? "Plate corrections keep the record and previous history."
              : "Only an admin can correct a registered plate."}
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="edit-customer-name">Customer name</FieldLabel>
          <Input
            id="edit-customer-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={100}
            autoComplete="off"
          />
          <FieldDescription>Optional for a regular visitor.</FieldDescription>
        </Field>
        {admin && (
          <Field>
            <FieldLabel htmlFor="plate-reason">
              Correction reason{plateChanged ? " (required)" : ""}
            </FieldLabel>
            <Input
              id="plate-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              required={plateChanged}
              maxLength={500}
            />
            <FieldDescription>
              Required when changing the plate. Stored with your name and
              timestamp.
            </FieldDescription>
          </Field>
        )}
        {update.isError && (
          <Alert variant="destructive">
            <AlertTitle>Record not saved</AlertTitle>
            <AlertDescription>{update.error.message}</AlertDescription>
            {update.error instanceof ApiError &&
              update.error.status === 409 && (
                <Button type="button" variant="outline" onClick={close}>
                  Close and review latest records
                </Button>
              )}
          </Alert>
        )}
        <div className="inline-actions">
          <Button disabled={update.isPending}>
            {update.isPending ? "Saving…" : "Save changes"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={update.isPending}
            onClick={close}
          >
            Cancel
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}

function VehicleHistory({ vehicle }: { vehicle: Vehicle }) {
  const [offset, setOffset] = useState(0);
  const changes = useQuery({
    queryKey: ["vehicles", vehicle.id, "changes", offset],
    queryFn: ({ signal }) =>
      request<VehicleChanges>(
        `/api/vehicles/${vehicle.id}/changes?offset=${offset}&limit=25`,
        { signal },
      ),
    retry: false,
  });
  return (
    <div className="vehicle-drawer-body">
      {changes.isPending ? (
        <p role="status">Loading change history…</p>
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
          <ol className="vehicle-history">
            {changes.data.items.map((change) => (
              <li key={change.id}>
                <div className="change-heading">
                  <strong>
                    {change.action === "registered"
                      ? "Vehicle registered"
                      : "Vehicle updated"}
                  </strong>
                  <time dateTime={change.created_at}>
                    {new Date(change.created_at).toLocaleString()}
                  </time>
                </div>
                <p>By {change.actor_name}</p>
                <p className="change-plate">
                  {change.old_plate && change.old_plate !== change.new_plate
                    ? `${change.old_plate} → ${change.new_plate}`
                    : change.new_plate}
                </p>
                {change.old_customer_name !== change.new_customer_name && (
                  <p>
                    Customer: {change.old_customer_name ?? "Not provided"} →{" "}
                    {change.new_customer_name ?? "Not provided"}
                  </p>
                )}
                {change.reason && (
                  <p className="change-reason">Reason: {change.reason}</p>
                )}
              </li>
            ))}
          </ol>
          {!changes.data.total && <p>No changes recorded.</p>}
          {changes.data.total > changes.data.limit && (
            <div className="vehicle-pagination">
              <Button
                variant="outline"
                size="sm"
                disabled={offset === 0}
                onClick={() => setOffset(Math.max(0, offset - 25))}
              >
                Newer changes
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={offset + changes.data.limit >= changes.data.total}
                onClick={() => setOffset(offset + 25)}
              >
                Older changes
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function VehiclesPage() {
  const client = useQueryClient();
  const registrationForm = useRef<HTMLFormElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const drawerTrigger = useRef<HTMLButtonElement | null>(null);
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState<Vehicle | null>(null);
  const [history, setHistory] = useState<Vehicle | null>(null);
  const vehicles = useQuery({
    queryKey: ["vehicles", "list", search, offset],
    queryFn: ({ signal }) =>
      request<VehiclePage>(
        `/api/vehicles?q=${encodeURIComponent(search)}&offset=${offset}&limit=25`,
        { signal },
      ),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ["vehicles"] });
  };
  const register = useMutation({
    mutationFn: (body: { plate: string; customer_name: string | null }) =>
      jsonRequest<Vehicle>("/api/vehicles", body),
    onMutate: () => setMessage(""),
    onSuccess: (value) => {
      registrationForm.current?.reset();
      if (searchInput.current) searchInput.current.value = "";
      setSearch("");
      setOffset(0);
      refresh();
      setMessage(`${value.plate} registered.`);
    },
    retry: false,
  });
  const saveEdit = (value: Vehicle) => {
    setEditing(null);
    refresh();
    setMessage(`${value.plate} updated.`);
  };
  return (
    <>
      <AppHeader title="Vehicles" />
      <main id="main-content" tabIndex={-1} className="vehicles-page">
        <div className="page-heading">
          <div>
            <p className="section-eyebrow">Vehicle records</p>
            <h1>Vehicles & customers</h1>
          </div>
          <p>Keep each registered plate and its customer together.</p>
        </div>
        <section
          className="vehicle-registration"
          aria-labelledby="register-title"
        >
          <div>
            <h2 id="register-title">Register a vehicle</h2>
            <p>
              A plate is required. Customer names are optional for regular
              visitors.
            </p>
          </div>
          <form
            ref={registrationForm}
            onSubmit={(event) => {
              event.preventDefault();
              const values = new FormData(event.currentTarget);
              register.mutate({
                plate: String(values.get("plate")),
                customer_name:
                  String(values.get("customer_name")).trim() || null,
              });
            }}
          >
            <FieldGroup className="vehicle-registration-fields">
              <Field>
                <FieldLabel htmlFor="register-plate">Plate</FieldLabel>
                <Input
                  id="register-plate"
                  name="plate"
                  required
                  maxLength={32}
                  placeholder="B 1497 LK"
                  autoComplete="off"
                  spellCheck={false}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="register-customer">
                  Customer name
                </FieldLabel>
                <Input
                  id="register-customer"
                  name="customer_name"
                  maxLength={100}
                  autoComplete="off"
                />
              </Field>
              <Button disabled={register.isPending}>
                {register.isPending ? "Registering…" : "Register vehicle"}
              </Button>
            </FieldGroup>
          </form>
        </section>
        <div role="status" className="vehicle-save-status">
          {message}
        </div>
        {register.isError && (
          <Alert variant="destructive">
            <AlertTitle>Vehicle not registered</AlertTitle>
            <AlertDescription>{register.error.message}</AlertDescription>
          </Alert>
        )}
        <section className="vehicle-records" aria-labelledby="records-title">
          <div className="vehicle-list-toolbar">
            <h2 id="records-title">Registered vehicles</h2>
            <form
              role="search"
              onSubmit={(event) => {
                event.preventDefault();
                setSearch(searchInput.current?.value.trim() ?? "");
                setOffset(0);
              }}
            >
              <Field orientation="horizontal">
                <FieldLabel className="sr-only" htmlFor="vehicle-search">
                  Search plate or customer
                </FieldLabel>
                <Input
                  ref={searchInput}
                  id="vehicle-search"
                  placeholder="Plate or customer"
                  maxLength={100}
                />
                <Button variant="outline" disabled={vehicles.isFetching}>
                  Search
                </Button>
              </Field>
              {search && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    if (searchInput.current) searchInput.current.value = "";
                    setSearch("");
                    setOffset(0);
                  }}
                >
                  Clear search
                </Button>
              )}
            </form>
          </div>
          {vehicles.isPending ? (
            <div className="vehicle-loading" role="status">
              <span>Loading vehicles…</span>
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : vehicles.isError ? (
            <Alert variant="destructive">
              <AlertTitle>Vehicles unavailable</AlertTitle>
              <AlertDescription>{vehicles.error.message}</AlertDescription>
              <Button variant="outline" onClick={() => void vehicles.refetch()}>
                Try again
              </Button>
            </Alert>
          ) : !vehicles.data.items.length ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>
                  {search ? "No matching vehicles" : "No vehicles registered"}
                </EmptyTitle>
                <EmptyDescription>
                  {search
                    ? "Try another plate or customer name."
                    : "Register the first vehicle using the form above."}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <Table
              aria-label="Registered vehicles"
              aria-busy={vehicles.isFetching}
            >
              <TableHeader>
                <TableRow>
                  <TableHead>Plate</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Updated</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {vehicles.data.items.map((vehicle) => (
                  <TableRow key={vehicle.id}>
                    <TableCell>
                      <strong className="vehicle-plate">{vehicle.plate}</strong>
                    </TableCell>
                    <TableCell>
                      {vehicle.customer_name ?? (
                        <span className="text-muted-foreground">
                          Not provided
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <time dateTime={vehicle.updated_at}>
                        {new Date(vehicle.updated_at).toLocaleString()}
                      </time>
                    </TableCell>
                    <TableCell>
                      <div className="inline-actions">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={(event) => {
                            drawerTrigger.current = event.currentTarget;
                            setEditing(vehicle);
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={(event) => {
                            drawerTrigger.current = event.currentTarget;
                            setHistory(vehicle);
                          }}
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
          {vehicles.data && !vehicles.isError && vehicles.data.total > 0 && (
            <div className="vehicle-pagination">
              <span role="status">
                {offset + 1}–
                {Math.min(offset + vehicles.data.limit, vehicles.data.total)} of{" "}
                {vehicles.data.total} vehicles
              </span>
              <div className="inline-actions">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={offset === 0 || vehicles.isFetching}
                  onClick={() => setOffset(Math.max(0, offset - 25))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={
                    offset + vehicles.data.limit >= vehicles.data.total ||
                    vehicles.isFetching
                  }
                  onClick={() => setOffset(offset + 25)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </section>
        <Sheet
          open={Boolean(editing)}
          onOpenChange={(open) => {
            if (!open) setEditing(null);
          }}
        >
          <SheetContent
            className="vehicle-drawer"
            onCloseAutoFocus={() => drawerTrigger.current?.focus()}
          >
            <SheetHeader>
              <SheetTitle>Edit vehicle</SheetTitle>
              <SheetDescription>
                Update the customer or record an admin plate correction.
              </SheetDescription>
            </SheetHeader>
            {editing && (
              <VehicleEdit
                key={`${editing.id}:${editing.version}`}
                vehicle={editing}
                saved={saveEdit}
                close={() => setEditing(null)}
              />
            )}
          </SheetContent>
        </Sheet>
        <Sheet
          open={Boolean(history)}
          onOpenChange={(open) => {
            if (!open) setHistory(null);
          }}
        >
          <SheetContent
            className="vehicle-drawer"
            onCloseAutoFocus={() => drawerTrigger.current?.focus()}
          >
            <SheetHeader>
              <SheetTitle>Change history</SheetTitle>
              <SheetDescription>
                {history?.plate} · Original records and correction reasons are
                retained.
              </SheetDescription>
            </SheetHeader>
            {history && <VehicleHistory key={history.id} vehicle={history} />}
          </SheetContent>
        </Sheet>
      </main>
    </>
  );
}
