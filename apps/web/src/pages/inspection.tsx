import { useCallback, useEffect, useRef, useState } from "react";
import { AppHeader } from "@/components/app-header";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  Camera,
  CircleCheck,
  ImageUp,
  LoaderCircle,
  ScanLine,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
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
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CameraPanel, SensorStrip } from "@/components/camera-panel";
import { CapturePlateReview } from "@/components/capture-plate-review";
import { useCamera } from "@/hooks/use-camera";
import { useInspection, useSensorTrigger } from "@/hooks/use-inspection";
import type { CaptureDirection } from "@/hooks/use-inspection";
import { healthOptions, sensorOptions } from "@/lib/api";
import type { AnprResult } from "@/lib/api";

const statusVariant = {
  ACCEPT: "accept",
  REVIEW: "review",
  REJECT: "reject",
} as const;
const percent = (value: number) => `${(value * 100).toFixed(1)}%`;

function Recognition({
  result,
  pending,
  cameraMode,
  review,
}: {
  result: AnprResult | undefined;
  pending: boolean;
  cameraMode: boolean;
  review?: React.ReactNode;
}) {
  return (
    <>
      <div className="recognition-body" aria-live="polite" aria-atomic="true">
        {pending ? (
          <div className="recognition-pending" role="status">
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            <p>Reading plate…</p>
            <Skeleton className="h-9 w-40" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : result ? (
          <>
            {result.detections.length ? (
              result.detections.map((detection) => (
                <article key={detection.index} className="plate-record">
                  <div className="record-status">
                    <Badge variant={statusVariant[detection.status]}>
                      {detection.status}
                    </Badge>
                    <span>{percent(detection.ocr_confidence)} confidence</span>
                  </div>
                  <h3 className="plate-number">
                    {detection.plate_text || "UNREADABLE"}
                  </h3>
                  <img
                    className="plate-crop"
                    src={`data:image/jpeg;base64,${detection.crop_image_base64}`}
                    alt={`Detected plate crop: ${detection.plate_text || "unreadable"}`}
                  />
                  <dl className="recognition-values">
                    <div>
                      <dt>Detection</dt>
                      <dd>{percent(detection.detection_confidence)}</dd>
                    </div>
                  </dl>
                  <details className="recognition-details">
                    <summary>Recognition details</summary>
                    <dl className="recognition-values">
                      <div>
                        <dt>Geometry</dt>
                        <dd>
                          {detection.geometry_method ===
                          "segmentation_rectified"
                            ? "Segmented + rectified"
                            : "Bounding box"}
                        </dd>
                      </div>
                      <div>
                        <dt>OCR variant</dt>
                        <dd>{detection.ocr_variant}</dd>
                      </div>
                      <div>
                        <dt>OCR latency</dt>
                        <dd>{detection.ocr_latency_ms.toFixed(1)} ms</dd>
                      </div>
                    </dl>
                  </details>
                </article>
              ))
            ) : (
              <div className="no-detection">
                <h3>No plate detected</h3>
                <p>Try a clearer frame or a closer camera position.</p>
              </div>
            )}
            {review}
            {cameraMode && (
              <figure className="capture-evidence">
                <img
                  src={`data:image/jpeg;base64,${result.annotated_image_base64}`}
                  alt="Vehicle image with detected license plates"
                />
                <figcaption>Captured frame</figcaption>
              </figure>
            )}
          </>
        ) : (
          <>
            <Empty className="recognition-empty">
              <EmptyHeader>
                <EmptyTitle>No capture yet</EmptyTitle>
              </EmptyHeader>
              <EmptyContent>
                Plate text and evidence appear after capture.
              </EmptyContent>
            </Empty>
            {review}
          </>
        )}
      </div>
      <p className="recognition-note">
        ACCEPT passes the plate-format and confidence checks. It does not
        authorize vehicle entry.
      </p>
    </>
  );
}

export function InspectionPage() {
  const health = useQuery(healthOptions);
  const sensor = useQuery(sensorOptions);
  const camera = useCamera();
  const {
    phase: cameraPhase,
    error: cameraError,
    stop: stopCamera,
    capture: captureFrame,
  } = camera;
  const inspection = useInspection();
  const [sourceMode, setSourceMode] = useState("camera");
  const [direction, setDirection] = useState<CaptureDirection>("entry");
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const previewUrl = useRef<string | null>(null);
  useEffect(
    () => () => {
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    },
    [],
  );
  const { analyze, reset: resetInspection } = inspection;
  const capture = useCallback(() => {
    if (cameraPhase === "ready")
      void analyze(
        captureFrame,
        direction === "entry" ? "Entry camera capture" : "Exit camera capture",
        direction,
      );
  }, [cameraPhase, captureFrame, analyze, direction]);
  const trigger = useSensorTrigger(sensor.data, capture);
  const closeCamera = () => {
    trigger.disarm();
    stopCamera();
    resetInspection();
  };
  const changeSource = (value: string) => {
    if (value !== "camera") closeCamera();
    else resetInspection();
    setSourceMode(value);
  };
  const changeDirection = (value: string) => {
    if ((value !== "entry" && value !== "exit") || value === direction) return;
    trigger.disarm();
    resetInspection();
    setDirection(value);
  };
  const selectFile = (selected: File | null) => {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = selected ? URL.createObjectURL(selected) : null;
    setImagePreview(previewUrl.current);
    setFile(selected);
    setFileError(null);
  };
  const submitFile = (event: React.FormEvent) => {
    event.preventDefault();
    if (!file) return;
    if (
      !["image/jpeg", "image/png", "image/webp", "image/bmp"].includes(
        file.type,
      )
    ) {
      setFileError("Choose a JPEG, PNG, WEBP, or BMP image.");
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setFileError(
        "Image size exceeds the 12 MB limit. Choose a smaller image.",
      );
      return;
    }
    setFileError(null);
    void analyze(file, file.name);
  };
  const result = inspection.result;
  const actionError =
    fileError ||
    inspection.error ||
    cameraError ||
    trigger.error ||
    (trigger.simulation.error?.message === "Not found"
      ? "Simulation is unavailable outside development mode."
      : trigger.simulation.error?.message);

  return (
    <div className="inspection-app">
      <AppHeader title="Inspection">
        <div className="model-status" role="status">
          {health.isPending ? (
            <>
              <LoaderCircle
                className="size-3.5 animate-spin"
                aria-hidden="true"
              />
              Connecting…
            </>
          ) : health.data?.models_loaded ? (
            <>
              <CircleCheck
                className="size-3.5 text-success"
                aria-hidden="true"
              />
              Models ready
            </>
          ) : (
            <>
              <Activity className="size-3.5 text-warning" aria-hidden="true" />
              {health.isError ? "Service unavailable" : "Models unavailable"}
            </>
          )}
        </div>
      </AppHeader>
      <main id="inspection" tabIndex={-1} className="inspection-main">
        {(health.isError || health.data?.models_loaded === false) && (
          <Alert className="service-alert">
            <Activity aria-hidden="true" />
            <AlertTitle>
              {health.isError
                ? "Recognition service is unreachable"
                : "Recognition models are unavailable"}
            </AlertTitle>
            <AlertDescription>
              <span>
                {health.isError
                  ? "Check the API connection and retry."
                  : "Load the detector and recognizer to enable analysis."}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={health.isFetching}
                onClick={() => void health.refetch()}
              >
                Retry connection
              </Button>
            </AlertDescription>
          </Alert>
        )}
        <div className="console-layout">
          <section
            className="capture-workspace"
            aria-labelledby="inspection-title"
          >
            <Tabs
              value={sourceMode}
              onValueChange={changeSource}
              className="capture-tabs"
            >
              <div className="source-toolbar">
                <h1 id="inspection-title">Plate inspection</h1>
                <TabsList variant="line">
                  <TabsTrigger value="camera">
                    <Camera data-icon="inline-start" />
                    Camera
                  </TabsTrigger>
                  <TabsTrigger value="upload">
                    <ImageUp data-icon="inline-start" />
                    Upload image
                  </TabsTrigger>
                </TabsList>
              </div>
              <TabsContent value="camera" className="source-panel">
                <CameraPanel
                  camera={camera}
                  direction={direction}
                  changeDirection={changeDirection}
                  closeCamera={closeCamera}
                  trigger={trigger}
                >
                  <Button
                    onClick={capture}
                    disabled={cameraPhase !== "ready" || inspection.pending}
                  >
                    {inspection.pending ? (
                      <LoaderCircle
                        data-icon="inline-start"
                        className="animate-spin"
                      />
                    ) : (
                      <ScanLine data-icon="inline-start" />
                    )}
                    Capture & analyze
                  </Button>
                </CameraPanel>
              </TabsContent>
              <TabsContent value="upload" className="source-panel" forceMount>
                <div className="preview-stage upload-stage">
                  {inspection.pending ? (
                    <div className="image-processing" role="status">
                      <LoaderCircle
                        className="size-5 animate-spin"
                        aria-hidden="true"
                      />
                      Analyzing image…
                    </div>
                  ) : result && inspection.inputFile === file ? (
                    <img
                      src={`data:image/jpeg;base64,${result.annotated_image_base64}`}
                      alt="Vehicle image with detected license plates"
                    />
                  ) : imagePreview ? (
                    <img src={imagePreview} alt="Selected vehicle image" />
                  ) : (
                    <Empty className="feed-empty">
                      <EmptyHeader>
                        <EmptyTitle>No image selected</EmptyTitle>
                      </EmptyHeader>
                    </Empty>
                  )}
                </div>
                <form onSubmit={submitFile} className="upload-controls">
                  <FieldGroup>
                    <Field data-invalid={Boolean(fileError)}>
                      <FieldLabel htmlFor="vehicle-image">
                        Vehicle image
                      </FieldLabel>
                      <Input
                        id="vehicle-image"
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/bmp"
                        required
                        aria-invalid={Boolean(fileError)}
                        aria-describedby="image-help"
                        disabled={inspection.pending}
                        onChange={(event) =>
                          selectFile(event.target.files?.[0] ?? null)
                        }
                      />
                      <FieldDescription id="image-help">
                        JPEG, PNG, WEBP or BMP · 12 MB maximum
                      </FieldDescription>
                    </Field>
                  </FieldGroup>
                  <Button type="submit" disabled={!file || inspection.pending}>
                    {inspection.pending ? (
                      <LoaderCircle
                        data-icon="inline-start"
                        className="animate-spin"
                      />
                    ) : (
                      <ScanLine data-icon="inline-start" />
                    )}
                    {inspection.pending ? "Analyzing…" : "Analyze plate"}
                  </Button>
                </form>
              </TabsContent>
            </Tabs>
            <SensorStrip
              sensor={sensor}
              trigger={trigger}
              pending={inspection.pending}
            />
            {actionError && (
              <Alert variant="destructive" className="action-alert">
                <AlertTitle>Action could not be completed</AlertTitle>
                <AlertDescription>{actionError}</AlertDescription>
              </Alert>
            )}
          </section>
          <aside
            className="recognition-panel"
            aria-labelledby="recognition-title"
            aria-busy={inspection.pending}
          >
            <div className="recognition-heading">
              <h2 id="recognition-title">Latest recognition</h2>
              {result && <span>{result.processing_ms.toFixed(1)} ms</span>}
            </div>
            {result && (
              <div className="recognition-source" title={inspection.source}>
                {inspection.source}
                <span>
                  {result.detection_count}{" "}
                  {result.detection_count === 1 ? "plate" : "plates"}
                </span>
              </div>
            )}
            <Recognition
              result={result}
              pending={inspection.pending}
              cameraMode={sourceMode === "camera"}
              review={
                sourceMode === "camera" && !inspection.pending ? (
                  <CapturePlateReview
                    key={`${direction}:${inspection.attempt}`}
                    direction={inspection.direction ?? direction}
                    result={result}
                  />
                ) : undefined
              }
            />
          </aside>
        </div>
        <footer className="workspace-footer">
          <span>Images are processed in memory and are not saved.</span>
          <span>Still-frame analysis</span>
        </footer>
      </main>
    </div>
  );
}
