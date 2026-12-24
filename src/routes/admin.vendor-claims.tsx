import { createFileRoute, Link } from "@tanstack/react-router";
import { PesewaLoader, PesewaLoaderBlock } from "@/components/pesewa-loader";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { vendorFetch } from "@/lib/vendor-client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useVendorAccount } from "@/hooks/use-vendor-account";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
export const Route = createFileRoute("/admin/vendor-claims")({
  component: VendorModeration,
  head: () => ({
    meta: [
      { title: "Vendor requests — Every Pesewa admin" },
      {
        name: "description",
        content: "Review private vendor ownership claims and catalogue requests.",
      },
      { property: "og:title", content: "Vendor requests — Every Pesewa" },
      { property: "og:description", content: "Admin vendor moderation." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
});
type ReviewRow = {
  id: string;
  status: string;
  requester_id: string;
  created_at: string;
  proof_note?: string;
  product_name?: string;
  details?: string;
  reference_url?: string | null;
  review_note: string | null;
  vendors: { name: string; location?: string; email?: string | null } | null;
};
function VendorModeration() {
  const cache = useQueryClient();
  const { user, ready } = useVendorAccount();
  const [review, setReview] = useState<{
    row: ReviewRow;
    type: "claim" | "product";
    approve: boolean;
  } | null>(null);
  const [note, setNote] = useState("");
  const query = useQuery({
    queryKey: ["vendor", user?.id, "moderation"],
    queryFn: () => vendorFetch<{ claims: ReviewRow[]; products: ReviewRow[] }>("?mode=moderation"),
    enabled: ready && !!user,
  });
  const mutation = useMutation({
    mutationFn: () =>
      vendorFetch("", {
        action: review?.type === "claim" ? "review-claim" : "review-product",
        request_id: review?.row.id,
        approve: review?.approve,
        note,
      }),
    onSuccess: async () => {
      toast.success("Review saved. The applicant can see your decision.");
      setReview(null);
      setNote("");
      await cache.invalidateQueries({ queryKey: ["vendor"] });
    },
  });
  if (ready && !user)
    return <Card className="p-6">Sign in with an admin account to review vendor requests.</Card>;
  if (!ready || query.isPending)
    return (
      <Card className="p-6">
        <PesewaLoader inline size={44} label="Loading vendor requests…" />
      </Card>
    );
  if (query.isError)
    return (
      <Card className="space-y-4 p-6">
        <p role="alert">{query.error.message}</p>
        <Button onClick={() => query.refetch()}>Try again</Button>
      </Card>
    );
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Vendor requests</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Review ownership evidence carefully. Applicants must confirm their account email before
          approval. If you are the applicant, another admin must approve your request.
        </p>
        <Button
          className="mt-3"
          variant="outline"
          disabled={query.isFetching}
          onClick={() => query.refetch()}
        >
          Refresh requests
        </Button>
      </div>
      {(
        [
          ["claim", "Ownership claims", query.data.claims],
          ["product", "Product requests", query.data.products],
        ] as const
      ).map(([type, title, rows]) => (
        <Card className="p-6" key={type}>
          <h2 className="mb-4 text-xl font-bold">{title}</h2>
          {!rows.length ? (
            <p className="text-sm text-muted-foreground">No requests yet.</p>
          ) : (
            <ul className="divide-y">
              {rows.map((row) => (
                <li key={row.id} className="space-y-3 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong>{row.product_name || row.vendors?.name}</strong>
                    <span className="rounded-full bg-secondary px-3 py-1 text-xs capitalize">
                      {row.status}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {row.vendors?.name} · {row.vendors?.location} ·{" "}
                    {new Date(row.created_at).toLocaleString()}
                    <br />
                    Applicant: {row.requester_id}
                  </p>
                  {type === "claim" && (
                    <p className="text-sm">
                      Existing business email: {row.vendors?.email || "Not recorded"}
                    </p>
                  )}
                  <p className="whitespace-pre-wrap text-sm">
                    {row.proof_note || row.details || "No additional details provided."}
                  </p>
                  {row.reference_url && (
                    <p className="break-all text-sm">Reference: {row.reference_url}</p>
                  )}
                  {row.review_note && (
                    <p className="text-sm text-muted-foreground">Review: {row.review_note}</p>
                  )}
                  {row.status === "pending" && (
                    <div className="flex gap-2">
                      <Button
                        onClick={() => {
                          mutation.reset();
                          setNote("");
                          setReview({ row, type, approve: true });
                        }}
                      >
                        Approve
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => {
                          mutation.reset();
                          setNote("");
                          setReview({ row, type, approve: false });
                        }}
                      >
                        Reject
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      ))}
      <Dialog
        open={!!review}
        onOpenChange={(open) => {
          if (!open) setReview(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{review?.approve ? "Approve request" : "Reject request"}</DialogTitle>
            <DialogDescription>
              {review?.type === "product"
                ? "Add the requested product through Products before marking this request approved. Approval alone does not create catalogue data."
                : review?.approve
                  ? "Approval grants ownership of this business and access to all its existing listings."
                  : "Rejection leaves business ownership and all existing listings unchanged."}
            </DialogDescription>
          </DialogHeader>
          {review?.type === "product" && (
            <Link to="/admin/products" className="text-sm underline">
              Open catalogue management
            </Link>
          )}
          <Label htmlFor="review-note">Review note for applicant</Label>
          <textarea
            id="review-note"
            maxLength={4000}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            className="min-h-24 rounded-lg border bg-card p-3"
          />
          {mutation.error && (
            <p role="alert" className="text-sm text-destructive">
              {mutation.error.message}
            </p>
          )}
          <Button disabled={mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? "Saving…" : "Confirm decision"}
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
