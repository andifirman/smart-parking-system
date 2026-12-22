import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { analyzeImage, sensorOptions, simulateVehicle } from "@/lib/api";
import type { SensorStatus } from "@/lib/api";

export type CaptureDirection = "entry" | "exit";

export function useInspection() {
  const busy = useRef(false);
  const mounted = useRef(false);
  const generation = useRef(0);
  const activeRequest = useRef<AbortController | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      generation.current += 1;
      activeRequest.current?.abort();
    };
  }, []);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState("");
  const [direction, setDirection] = useState<CaptureDirection | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [inputFile, setInputFile] = useState<File | null>(null);
  const mutation = useMutation({
    mutationFn: ({ file, signal }: { file: File; signal: AbortSignal }) =>
      analyzeImage(file, signal),
    retry: false,
  });
  const { mutateAsync, reset: resetMutation } = mutation;

  const reset = useCallback(() => {
    generation.current += 1;
    activeRequest.current?.abort();
    activeRequest.current = null;
    busy.current = false;
    setPending(false);
    setError(null);
    setSource("");
    setDirection(null);
    setInputFile(null);
    setAttempt((value) => value + 1);
    resetMutation();
  }, [resetMutation]);

  const analyze = useCallback(
    async (
      input: File | (() => Promise<File>),
      label: string,
      captureDirection: CaptureDirection | null = null,
    ) => {
      // Reserve before camera encoding so two triggers cannot submit the same frame.
      if (!mounted.current || busy.current) return;
      busy.current = true;
      const currentGeneration = ++generation.current;
      const controller = new AbortController();
      activeRequest.current = controller;
      setAttempt((value) => value + 1);
      setPending(true);
      setError(null);
      setSource(label);
      setDirection(captureDirection);
      try {
        const file = typeof input === "function" ? await input() : input;
        if (!mounted.current || currentGeneration !== generation.current)
          return;
        setInputFile(file);
        await mutateAsync({ file, signal: controller.signal });
      } catch (cause) {
        if (mounted.current && currentGeneration === generation.current)
          setError(
            cause instanceof Error
              ? cause.message
              : "Analysis failed. Please try again.",
          );
      } finally {
        if (currentGeneration === generation.current) {
          busy.current = false;
          activeRequest.current = null;
          if (mounted.current) setPending(false);
        }
      }
    },
    [mutateAsync],
  );

  return {
    analyze,
    reset,
    direction,
    attempt,
    pending,
    error,
    source,
    inputFile,
    result: error || pending ? undefined : mutation.data,
  };
}

export function useSensorTrigger(
  sensor: SensorStatus | undefined,
  capture: () => void,
) {
  const queryClient = useQueryClient();
  const [armed, setArmed] = useState(false);
  const [arming, setArming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const baseline = useRef<number | null>(null);
  const armedRef = useRef(false);
  const generation = useRef(0);

  const disarm = useCallback(() => {
    generation.current += 1;
    armedRef.current = false;
    baseline.current = null;
    setArmed(false);
    setArming(false);
  }, []);

  useEffect(
    () => () => {
      generation.current += 1;
      armedRef.current = false;
    },
    [],
  );

  const arm = async () => {
    if (arming || armedRef.current) return;
    const currentGeneration = ++generation.current;
    setArming(true);
    setError(null);
    try {
      // Discard any poll started before arming, then establish a fresh baseline.
      await queryClient.cancelQueries({ queryKey: sensorOptions.queryKey });
      const current = await queryClient.fetchQuery({
        ...sensorOptions,
        staleTime: 0,
      });
      if (currentGeneration !== generation.current) return;
      baseline.current = current.event_id;
      armedRef.current = true;
      setArmed(true);
    } catch (cause) {
      if (currentGeneration === generation.current) {
        setError(
          cause instanceof Error
            ? cause.message
            : "Could not arm the sensor. Please try again.",
        );
      }
    } finally {
      if (currentGeneration === generation.current) setArming(false);
    }
  };

  const eventId = sensor?.event_id;
  useEffect(() => {
    if (!armedRef.current || eventId === undefined || baseline.current === null)
      return;
    // shortcut: only observed counter decreases reveal restarts; add server identity if this protocol expands.
    if (eventId < baseline.current) {
      baseline.current = eventId;
      return;
    }
    if (eventId > baseline.current) {
      baseline.current = eventId;
      capture();
    }
  }, [eventId, capture]);

  const simulation = useMutation({
    mutationFn: simulateVehicle,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: sensorOptions.queryKey }),
    retry: false,
  });

  return { armed, arming, arm, disarm, error, simulation };
}
