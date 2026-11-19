import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { analyzeImage, sensorOptions, simulateVehicle } from "@/lib/api";
import type { SensorStatus } from "@/lib/api";

export function useInspection() {
  const busy = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState("");
  const [inputFile, setInputFile] = useState<File | null>(null);
  const mutation = useMutation({ mutationFn: analyzeImage, retry: false });
  const { mutateAsync } = mutation;

  const analyze = useCallback(
    async (input: File | (() => Promise<File>), label: string) => {
      // Reserve before camera encoding so two triggers cannot submit the same frame.
      if (!mounted.current || busy.current) return;
      busy.current = true;
      setPending(true);
      setError(null);
      setSource(label);
      try {
        const file = typeof input === "function" ? await input() : input;
        if (!mounted.current) return;
        setInputFile(file);
        await mutateAsync(file);
      } catch (cause) {
        if (mounted.current)
          setError(
            cause instanceof Error
              ? cause.message
              : "Analysis failed. Please try again.",
          );
      } finally {
        busy.current = false;
        if (mounted.current) setPending(false);
      }
    },
    [mutateAsync],
  );

  return {
    analyze,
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
