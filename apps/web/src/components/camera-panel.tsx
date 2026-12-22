import { useEffect } from "react";
import { Camera, LoaderCircle, Radio, VideoOff } from "lucide-react";
import type { UseQueryResult } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { useCamera } from "@/hooks/use-camera";
import type {
  CaptureDirection,
  useSensorTrigger,
} from "@/hooks/use-inspection";
import type { SensorStatus } from "@/lib/api";
import { cn } from "@/lib/utils";

type Trigger = ReturnType<typeof useSensorTrigger>;

export function CameraPanel({
  camera,
  direction,
  changeDirection,
  locked,
  trigger,
  closeCamera,
  children,
}: {
  camera: ReturnType<typeof useCamera>;
  direction: CaptureDirection;
  changeDirection: (value: string) => void;
  locked?: boolean;
  trigger: Trigger;
  closeCamera: () => void;
  children: React.ReactNode;
}) {
  const {
    videoRef,
    phase: cameraPhase,
    dimensions: cameraDimensions,
    start: startCamera,
  } = camera;
  const { disarm } = trigger;
  useEffect(() => {
    if (cameraPhase === "off") disarm();
  }, [cameraPhase, disarm]);
  return (
    <>
      <div className="capture-direction">
        <span id="capture-direction-label">Capture mode</span>
        <ToggleGroup
          type="single"
          variant="outline"
          size="lg"
          value={direction}
          onValueChange={changeDirection}
          disabled={locked}
          aria-labelledby="capture-direction-label"
        >
          <ToggleGroupItem value="entry">Entry</ToggleGroupItem>
          <ToggleGroupItem value="exit">Exit</ToggleGroupItem>
        </ToggleGroup>
      </div>
      <div className="preview-stage">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={cn("camera-preview", cameraPhase !== "ready" && "hidden")}
          aria-label="Live camera preview"
        />
        {cameraPhase !== "ready" && (
          <Empty className="feed-empty">
            <EmptyHeader>
              {cameraPhase === "starting" ? (
                <LoaderCircle
                  className="feed-icon animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <VideoOff className="feed-icon" aria-hidden="true" />
              )}
              <EmptyTitle>
                {cameraPhase === "starting"
                  ? "Waiting for camera permission…"
                  : "Camera is off"}
              </EmptyTitle>
            </EmptyHeader>
          </Empty>
        )}
        {cameraPhase === "ready" && (
          <div className="feed-status">
            <span className="live-indicator" />
            Camera live
            <span className="feed-dimensions">{cameraDimensions}</span>
          </div>
        )}
      </div>
      <div className="capture-controls">
        <div className="capture-actions">
          {cameraPhase === "ready" ? (
            <Button variant="outline" onClick={closeCamera}>
              Stop camera
            </Button>
          ) : (
            <Button
              variant="outline"
              onClick={() => void startCamera()}
              disabled={cameraPhase === "starting"}
            >
              <Camera data-icon="inline-start" />
              Start camera
            </Button>
          )}
          {children}
        </div>
        <Button
          variant="outline"
          disabled={cameraPhase !== "ready" || trigger.arming}
          onClick={() =>
            trigger.armed ? trigger.disarm() : void trigger.arm()
          }
        >
          <Radio data-icon="inline-start" />
          {trigger.arming
            ? "Arming…"
            : trigger.armed
              ? "Disarm sensor"
              : "Arm sensor"}
        </Button>
      </div>
    </>
  );
}

export function SensorStrip({
  sensor,
  trigger,
  pending,
}: {
  sensor: UseQueryResult<SensorStatus>;
  trigger: Trigger;
  pending: boolean;
}) {
  const sensorDescription = sensor.isError
    ? "Sensor unavailable"
    : !sensor.data
      ? "Checking sensor…"
      : sensor.data.connected
        ? `Connected · ${sensor.data.port}`
        : sensor.data.enabled
          ? `Waiting for ${sensor.data.port}`
          : "Sensor not configured";
  return (
    <div className="sensor-strip">
      <div className="sensor-reading">
        <Radio
          className={cn(
            "size-3.5",
            sensor.data?.connected ? "text-success" : "text-muted-foreground",
          )}
          aria-hidden="true"
        />
        <span>{sensorDescription}</span>
        {sensor.data?.enabled && sensor.data.distance_cm != null && (
          <span className="sensor-distance">
            {sensor.data.distance_cm.toFixed(1)} cm
          </span>
        )}
      </div>
      {trigger.armed ? (
        <div className="sensor-actions">
          <span className="armed-label">Armed</span>
          <Button
            variant="ghost"
            size="sm"
            disabled={pending || trigger.simulation.isPending}
            onClick={() => trigger.simulation.mutate()}
          >
            Simulate vehicle
          </Button>
        </div>
      ) : (
        <span className="sensor-hint">
          {sensor.data?.last_error
            ? "Check USB and port settings."
            : "Sensor disarmed"}
        </span>
      )}
    </div>
  );
}
