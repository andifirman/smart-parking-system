import { useQuery } from "@tanstack/react-query";
import { request, type EvidencePreview } from "@/lib/api";
import { formatJakartaTime } from "@/lib/format";

export function EvidencePhoto({
  path,
  attempt,
}: {
  path: string;
  attempt: string;
}) {
  const query = useQuery({
    queryKey: ["review-images", path, attempt],
    queryFn: ({ signal }) =>
      request<EvidencePreview>(`${path}/images/${attempt}`, { signal }),
    gcTime: 0,
    retry: false,
  });
  if (query.isPending) return <p role="status">Loading private photo…</p>;
  if (query.isError)
    return <p role="alert">Photo unavailable. {query.error.message}</p>;
  const {
    status,
    expired_at,
    direction,
    plate,
    source,
    frame,
    captured_at,
    missing_reason,
    images,
    reads,
  } = query.data;
  const label = direction === "entry" ? "Entry" : "Exit";
  return (
    <figure className="mt-2 grid w-full min-w-0 gap-2 text-sm">
      <figcaption className="text-xs text-muted-foreground">
        {label} · #{attempt.slice(0, 8)}
        {frame && ` · Frame ${frame}`}
        {captured_at && ` · ${formatJakartaTime(captured_at)} WIB`}
        {plate && (
          <span className="block">
            {source} · {plate}
          </span>
        )}
      </figcaption>
      {status === "EXPIRED" && (
        <p>
          Photo expired
          {expired_at && " on " + formatJakartaTime(expired_at) + " WIB"}. The
          parking record is unchanged.
        </p>
      )}
      {missing_reason && <p className="text-warning">{missing_reason}</p>}
      {images && (
        <>
          <img
            src={`data:${images.media_type};base64,${images.vehicle_base64}`}
            alt={`${label} vehicle`}
            className="max-h-56 w-full object-contain"
          />
          {images.crops_base64.length === 0 && (
            <p>No plate detected in this frame.</p>
          )}
          {images.crops_base64.map((crop, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <img
                src={`data:image/jpeg;base64,${crop}`}
                alt={`${label} plate crop ${i + 1}`}
                className="max-h-16 max-w-36 object-contain"
              />
              <span>OCR {reads[i]?.plate_text || "unreadable"}</span>
            </div>
          ))}
        </>
      )}
    </figure>
  );
}
