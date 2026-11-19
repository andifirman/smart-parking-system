import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
import { sensorOptions } from "@/lib/api";
import { useInspection, useSensorTrigger } from "./use-inspection";
import { anprResult, sensorStatus } from "@/test/fixtures";

const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});
function wrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

it("reserves analysis before asynchronous camera encoding", async () => {
  fetchMock.mockResolvedValue(Response.json(anprResult));
  const { result } = renderHook(useInspection, { wrapper: wrapper() });
  let encode!: (file: File) => void;
  const capture = vi.fn(
    () =>
      new Promise<File>((resolve) => {
        encode = resolve;
      }),
  );
  let running!: Promise<void>;
  act(() => {
    running = result.current.analyze(capture, "Camera");
  });
  await act(() => result.current.analyze(capture, "Duplicate"));
  expect(capture).toHaveBeenCalledTimes(1);
  await act(async () => {
    encode(new File(["image"], "capture.jpg"));
    await running;
  });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(result.current.result?.detection_count).toBe(1));
});

it("reports request failures and allows a subsequent attempt", async () => {
  fetchMock
    .mockResolvedValueOnce(
      Response.json({ detail: "Detector missing" }, { status: 503 }),
    )
    .mockResolvedValueOnce(Response.json(anprResult));
  const { result } = renderHook(useInspection, { wrapper: wrapper() });
  const file = new File(["image"], "car.jpg");
  await act(() => result.current.analyze(file, "car.jpg"));
  expect(result.current.error).toBe("Detector missing");
  expect(result.current.pending).toBe(false);
  await act(() => result.current.analyze(file, "car.jpg"));
  await waitFor(() =>
    expect(result.current.result?.detections[0].plate_text).toBe("B1497LK"),
  );
});

it("baselines on arm, ignores duplicates, and rebaselines after a restart", async () => {
  fetchMock.mockResolvedValue(Response.json({ ...sensorStatus, event_id: 8 }));
  const capture = vi.fn();
  const { result, rerender } = renderHook(
    ({ id }) => useSensorTrigger({ ...sensorStatus, event_id: id }, capture),
    {
      initialProps: { id: 8 },
      wrapper: wrapper(),
    },
  );
  await act(() => result.current.arm());
  expect(result.current.armed).toBe(true);
  expect(capture).not.toHaveBeenCalled();
  rerender({ id: 9 });
  expect(capture).toHaveBeenCalledTimes(1);
  rerender({ id: 9 });
  expect(capture).toHaveBeenCalledTimes(1);
  rerender({ id: 0 });
  expect(capture).toHaveBeenCalledTimes(1);
  rerender({ id: 1 });
  expect(capture).toHaveBeenCalledTimes(2);
  act(() => result.current.disarm());
  rerender({ id: 2 });
  expect(capture).toHaveBeenCalledTimes(2);
});

it("does not arm when the service cannot supply a baseline", async () => {
  fetchMock.mockRejectedValue(new Error("Offline"));
  const { result } = renderHook(() => useSensorTrigger(undefined, vi.fn()), {
    wrapper: wrapper(),
  });
  await act(() => result.current.arm());
  expect(result.current.armed).toBe(false);
  expect(result.current.error).toContain("Cannot reach the service");
});

it("does not arm after the camera is closed during a pending status request", async () => {
  let resolve!: (response: Response) => void;
  fetchMock.mockReturnValue(
    new Promise<Response>((done) => {
      resolve = done;
    }),
  );
  const { result } = renderHook(() => useSensorTrigger(sensorStatus, vi.fn()), {
    wrapper: wrapper(),
  });
  let arming!: Promise<void>;
  act(() => {
    arming = result.current.arm();
  });
  act(() => result.current.disarm());
  await act(async () => {
    resolve(Response.json(sensorStatus));
    await arming;
  });
  expect(result.current.armed).toBe(false);
});

it("does not reuse an older in-flight poll when arming", async () => {
  const client = new QueryClient();
  const Provider = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  let oldResponse!: (response: Response) => void;
  fetchMock
    .mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        oldResponse = resolve;
      }),
    )
    .mockResolvedValueOnce(Response.json({ ...sensorStatus, event_id: 9 }));
  const oldPoll = client.fetchQuery(sensorOptions).catch(() => undefined);
  const capture = vi.fn();
  const { result, rerender } = renderHook(
    ({ id }) => useSensorTrigger({ ...sensorStatus, event_id: id }, capture),
    {
      initialProps: { id: 9 },
      wrapper: Provider,
    },
  );
  await act(() => result.current.arm());
  expect(fetchMock).toHaveBeenCalledTimes(2);
  await act(async () => {
    oldResponse(Response.json({ ...sensorStatus, event_id: 8 }));
    await oldPoll;
  });
  expect(capture).not.toHaveBeenCalled();
  rerender({ id: 10 });
  expect(capture).toHaveBeenCalledTimes(1);
});

it("does not send a camera frame encoded after leaving the authenticated page", async () => {
  const { result, unmount } = renderHook(useInspection, { wrapper: wrapper() });
  let encode!: (file: File) => void;
  let pending!: Promise<void>;
  act(() => {
    pending = result.current.analyze(() => new Promise<File>((resolve) => { encode = resolve; }), "Camera");
  });
  unmount();
  await act(async () => {
    encode(new File(["image"], "capture.jpg"));
    await pending;
  });
  expect(fetchMock).not.toHaveBeenCalled();
});
