import { useCallback, useEffect, useRef, useState } from "react";

export function useCamera() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  const starting = useRef(false);
  const [phase, setPhase] = useState<"off" | "starting" | "ready">("off");
  const [error, setError] = useState<string | null>(null);
  const [dimensions, setDimensions] = useState("");

  const release = useCallback(() => {
    generation.current += 1;
    starting.current = false;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const stop = useCallback(() => {
    release();
    setPhase("off");
    setDimensions("");
    setError(null);
  }, [release]);

  useEffect(() => {
    window.addEventListener("beforeunload", release);
    return () => {
      window.removeEventListener("beforeunload", release);
      release();
    };
  }, [release]);

  const start = useCallback(async () => {
    if (starting.current || streamRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(
        "Camera access requires a supported browser on localhost or HTTPS.",
      );
      return;
    }
    starting.current = true;
    const currentGeneration = ++generation.current;
    setPhase("starting");
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      if (currentGeneration !== generation.current || !videoRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      for (const track of stream.getTracks()) {
        track.onended = () => {
          if (currentGeneration !== generation.current) return;
          stop();
          setError(
            "Camera disconnected. Reconnect it or verify the plate manually.",
          );
        };
      }
      const video = videoRef.current;
      video.srcObject = stream;
      await video.play();
      if (currentGeneration !== generation.current) return;
      setDimensions(`${video.videoWidth} × ${video.videoHeight}`);
      setPhase("ready");
    } catch (cause) {
      if (currentGeneration !== generation.current) return;
      release();
      const denied =
        cause instanceof DOMException && cause.name === "NotAllowedError";
      setError(
        denied
          ? "Camera permission was denied. Allow camera access in your browser, then try again."
          : "Camera could not be started. Check that it is connected and not in use, then try again.",
      );
      setPhase("off");
    } finally {
      if (currentGeneration === generation.current) starting.current = false;
    }
  }, [release, stop]);

  const capture = useCallback((): Promise<File> => {
    const video = videoRef.current;
    if (
      !video ||
      !streamRef.current?.active ||
      !video.videoWidth ||
      !video.videoHeight
    ) {
      return Promise.reject(
        new Error(
          "The camera is not ready. Start it and wait for the preview.",
        ),
      );
    }
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context)
      return Promise.reject(
        new Error("Could not capture a frame. Please try again."),
      );
    context.drawImage(video, 0, 0);
    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob)
            resolve(
              new File([blob], "camera-capture.jpg", { type: "image/jpeg" }),
            );
          else
            reject(new Error("Could not capture a frame. Please try again."));
        },
        "image/jpeg",
        0.92,
      );
    });
  }, []);

  return { videoRef, phase, dimensions, error, start, stop, capture };
}
