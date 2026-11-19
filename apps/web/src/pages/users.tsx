import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppHeader } from "@/components/app-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { useAuth } from "@/hooks/auth-context";
import {
  jsonRequest,
  request,
  type Invitation,
  type SharedLink,
  type User,
} from "@/lib/api";

function RoleSelect({
  value,
  onChange,
  label,
  disabled,
}: {
  value: User["role"];
  onChange: (role: User["role"]) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <Select
      value={value}
      onValueChange={(role) => onChange(role as User["role"])}
      disabled={disabled}
    >
      <SelectTrigger aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectItem value="operator">Operator</SelectItem>
          <SelectItem value="admin">Admin</SelectItem>
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

export function UsersPage() {
  const client = useQueryClient();
  const auth = useAuth();
  const [role, setRole] = useState<User["role"]>("operator");
  const [link, setLink] = useState<SharedLink | null>(null);
  const [copyState, setCopyState] = useState("");
  const [deactivating, setDeactivating] = useState<User | null>(null);
  const users = useQuery({
    queryKey: ["users"],
    queryFn: ({ signal }) => request<User[]>("/api/admin/users", { signal }),
  });
  const invitations = useQuery({
    queryKey: ["invitations"],
    queryFn: ({ signal }) =>
      request<Invitation[]>("/api/admin/invitations", { signal }),
  });
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ["users"] });
    void client.invalidateQueries({ queryKey: ["invitations"] });
  };
  const showLink = (value: SharedLink) => {
    setLink(value);
    setCopyState("");
    refresh();
  };
  const invite = useMutation({
    mutationFn: (body: { email: string; role: User["role"] }) =>
      jsonRequest<SharedLink>("/api/admin/invitations", body),
    onSuccess: showLink,
    onMutate: () => setLink(null),
  });
  const reset = useMutation({
    mutationFn: (id: string) =>
      jsonRequest<SharedLink>(`/api/admin/users/${id}/reset-link`, {}),
    onSuccess: showLink,
    onMutate: () => setLink(null),
  });
  const update = useMutation({
    mutationFn: ({
      user,
      role,
      active,
    }: {
      user: User;
      role: User["role"];
      active: boolean;
    }) =>
      jsonRequest<User>(
        `/api/admin/users/${user.id}`,
        { role, active },
        "PATCH",
      ),
    onSuccess: (user) => {
      refresh();
      if (user.id === auth.session?.user.id) auth.refresh();
    },
  });
  const revoke = useMutation({
    mutationFn: (id: string) =>
      request(`/api/admin/invitations/${id}`, { method: "DELETE" }),
    onSuccess: refresh,
  });
  const error =
    invite.error ||
    reset.error ||
    update.error ||
    revoke.error ||
    users.error ||
    invitations.error;
  const busy =
    invite.isPending || reset.isPending || update.isPending || revoke.isPending;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link!.url);
      setCopyState("Link copied.");
    } catch {
      setCopyState("Select and copy the link below.");
    }
  };
  const status = (invitation: Invitation) =>
    invitation.consumed_at
      ? "Accepted"
      : invitation.revoked_at
        ? "Revoked"
        : new Date(invitation.expires_at) <= new Date()
          ? "Expired"
          : "Pending";
  return (
    <>
      <AppHeader title="Users" />
      <main id="main-content" tabIndex={-1} className="users-page">
        <div className="page-heading">
          <div>
            <p className="section-eyebrow">Administration</p>
            <h1>Users & invitations</h1>
          </div>
          <p>Only invited accounts can sign in.</p>
        </div>
        {error && (
          <Alert variant="destructive">
            <AlertTitle>Action could not be completed</AlertTitle>
            <AlertDescription>{error.message}</AlertDescription>
            <Button variant="outline" size="sm" onClick={refresh}>
              Refresh lists
            </Button>
          </Alert>
        )}
        <section className="invite-section" aria-labelledby="invite-title">
          <div>
            <h2 id="invite-title">Invite a user</h2>
            <p>
              Choose their access, then share the one-time link. Invitations
              expire in 72 hours.
            </p>
          </div>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              invite.mutate({ email: String(data.get("email")), role });
            }}
          >
            <FieldGroup className="invite-fields">
              <Field>
                <FieldLabel htmlFor="invite-email">Email</FieldLabel>
                <Input
                  id="invite-email"
                  name="email"
                  type="email"
                  autoComplete="off"
                  required
                  maxLength={254}
                  placeholder="operator@example.com"
                />
              </Field>
              <Field>
                <FieldLabel>Role</FieldLabel>
                <RoleSelect
                  label="Invitation role"
                  value={role}
                  onChange={setRole}
                  disabled={busy}
                />
              </Field>
              <Button disabled={busy}>
                {invite.isPending ? "Creating…" : "Create invitation"}
              </Button>
            </FieldGroup>
          </form>
        </section>
        {link && (
          <section className="share-link" aria-label="New one-time link">
            <div>
              <h2>Share this link privately</h2>
              <p>
                This link is shown once. Expires{" "}
                {new Date(link.expires_at).toLocaleString()}.
              </p>
            </div>
            <Field>
              <FieldLabel htmlFor="shared-link">One-time link</FieldLabel>
              <Input
                id="shared-link"
                readOnly
                value={link.url}
                onFocus={(event) => event.currentTarget.select()}
              />
            </Field>
            <div className="inline-actions">
              <Button variant="outline" onClick={() => void copy()}>
                Copy link
              </Button>
              <Button variant="ghost" onClick={() => setLink(null)}>
                Dismiss link
              </Button>
              <span role="status">{copyState}</span>
            </div>
          </section>
        )}
        <section className="user-list" aria-labelledby="users-title">
          <h2 id="users-title">Accounts</h2>
          {users.isPending ? (
            <p role="status">Loading accounts…</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>User</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.data?.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell>
                      <strong>
                        {user.display_name}
                        {user.id === auth.session?.user.id ? " (you)" : ""}
                      </strong>
                      <span className="table-secondary">{user.email}</span>
                    </TableCell>
                    <TableCell>
                      <RoleSelect
                        label={`Role for ${user.email}`}
                        value={user.role}
                        disabled={busy}
                        onChange={(value) =>
                          update.mutate({
                            user,
                            role: value,
                            active: user.active,
                          })
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <Badge variant={user.active ? "secondary" : "outline"}>
                        {user.active ? "Active" : "Inactive"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="inline-actions">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busy || !user.active}
                          onClick={() => reset.mutate(user.id)}
                        >
                          Reset password
                        </Button>
                        <Button
                          variant={user.active ? "ghost" : "outline"}
                          size="sm"
                          disabled={busy}
                          onClick={() =>
                            user.active
                              ? setDeactivating(user)
                              : update.mutate({
                                  user,
                                  role: user.role,
                                  active: true,
                                })
                          }
                        >
                          {user.active ? "Deactivate" : "Reactivate"}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </section>
        <section
          className="invitation-list"
          aria-labelledby="invitations-title"
        >
          <h2 id="invitations-title">Invitations</h2>
          {invitations.isPending ? (
            <p role="status">Loading invitations…</p>
          ) : !invitations.data?.length ? (
            <p>No invitations yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Email</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invitations.data.map((invitation) => (
                  <TableRow key={invitation.id}>
                    <TableCell>{invitation.email}</TableCell>
                    <TableCell>{invitation.role}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{status(invitation)}</Badge>
                      <span className="table-secondary">
                        {new Date(invitation.expires_at).toLocaleString()}
                      </span>
                    </TableCell>
                    <TableCell>
                      {!invitation.consumed_at && !invitation.revoked_at && (
                        <div className="inline-actions">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() =>
                              invite.mutate({
                                email: invitation.email,
                                role: invitation.role,
                              })
                            }
                          >
                            Replace link
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busy}
                            onClick={() => revoke.mutate(invitation.id)}
                          >
                            Revoke
                          </Button>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </section>
        <AlertDialog
          open={Boolean(deactivating)}
          onOpenChange={(open) => {
            if (!open) setDeactivating(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Deactivate this account?</AlertDialogTitle>
              <AlertDialogDescription>
                {deactivating?.email} will lose access immediately and be signed
                out on all devices. You can reactivate the account later.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  if (deactivating)
                    update.mutate({
                      user: deactivating,
                      role: deactivating.role,
                      active: false,
                    });
                  setDeactivating(null);
                }}
              >
                Deactivate account
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </main>
    </>
  );
}
