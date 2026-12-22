import { useEffect } from "react";
import { act, render, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCamera } from "./use-camera";

let stop: ReturnType<typeof vi.fn>;
let getUserMedia: ReturnType<typeof vi.fn>;
let stream: MediaStream;

beforeEach(() => {
  stop = vi.fn();
  const track = { stop };
  stream = { getTracks: () => [track] } as unknown as MediaStream;
  getUserMedia = vi.fn().mockResolvedValue(stream);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia },
  });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
});

function CameraHarness({
  onCamera,
}: {
  onCamera: (camera: ReturnType<typeof useCamera>) => void;
}) {
  const camera = useCamera();
  const { videoRef } = camera;
  useEffect(() => {
    onCamera(camera);
  }, [onCamera, camera]);
  return <video ref={videoRef} />;
}

it("releases camera tracks when closed and unmounted", async () => {
  let camera!: ReturnType<typeof useCamera>;
  const view = render(
    <CameraHarness
      onCamera={(value) => {
        camera = value;
      }}
    />,
  );
  await act(() => camera.start());
  expect(camera.phase).toBe("ready");
  act(() => camera.stop());
  expect(stop).toHaveBeenCalledTimes(1);
  expect(camera.phase).toBe("off");
  await act(() => camera.start());
  view.unmount();
  expect(stop).toHaveBeenCalledTimes(2);
});

it("cleans up a stream if preview initialization fails", async () => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockRejectedValue(
    new Error("preview failed"),
  );
  let camera!: ReturnType<typeof useCamera>;
  render(
    <CameraHarness
      onCamera={(value) => {
        camera = value;
      }}
    />,
  );
  await act(() => camera.start());
  expect(stop).toHaveBeenCalledTimes(1);
  expect(camera.phase).toBe("off");
  expect(camera.error).toContain("Camera could not be started");
});

it("releases a stream that arrives after the camera was closed", async () => {
  let resolve!: (stream: MediaStream) => void;
  getUserMedia.mockReturnValue(
    new Promise<MediaStream>((done) => {
      resolve = done;
    }),
  );
  let camera!: ReturnType<typeof useCamera>;
  render(
    <CameraHarness
      onCamera={(value) => {
        camera = value;
      }}
    />,
  );
  let starting!: Promise<void>;
  act(() => {
    starting = camera.start();
  });
  act(() => camera.stop());
  await act(async () => {
    resolve(stream);
    await starting;
  });
  expect(stop).toHaveBeenCalledTimes(1);
  expect(camera.phase).toBe("off");
});

it("shows recovery instructions after permission is denied", async () => {
  getUserMedia.mockRejectedValue(new DOMException("Denied", "NotAllowedError"));
  const { result } = renderHook(useCamera);
  await act(() => result.current.start());
  await waitFor(() =>
    expect(result.current.error).toContain("Allow camera access"),
  );
});

describe("capture", () => {
  it("rejects capture before the camera is ready", async () => {
    const { result } = renderHook(useCamera);
    await expect(result.current.capture()).rejects.toThrow(
      "camera is not ready",
    );
  });
});

it("stops a disconnected feed before another trigger can use the last frame", async () => {
  let camera!: ReturnType<typeof useCamera>;
  render(
    <CameraHarness
      onCamera={(value) => {
        camera = value;
      }}
    />,
  );
  await act(() => camera.start());
  const track = stream.getTracks()[0];
  act(() => {
    track.onended?.call(track, new Event("ended"));
  });
  expect(camera.phase).toBe("off");
  expect(camera.error).toMatch(/disconnected/);
  await expect(camera.capture()).rejects.toThrow("not ready");
});
