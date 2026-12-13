import { FaceLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";
import type { FaceLandmarkerResult } from "@mediapipe/tasks-vision";
import type { Sample } from "./liveness";

// Served from our own origin (ADR 0012). The frames stay in this tab: only Sample numbers leave.
const BASE = "/identity";
const NOSE_TIP = 1;
const FACE_EDGE_A = 234;
const FACE_EDGE_B = 454;

export async function loadLandmarker(): Promise<FaceLandmarker> {
  const fileset = await FilesetResolver.forVisionTasks(BASE);
  // Only the SIMD build is hosted; a phone without SIMD lands in the model_failed case.
  fileset.wasmLoaderPath = `${BASE}/vision_wasm_internal.js`;
  fileset.wasmBinaryPath = `${BASE}/vision_wasm_internal.wasm`;
  return FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: `${BASE}/face_landmarker.task`, delegate: "CPU" },
    runningMode: "VIDEO",
    numFaces: 1,
    outputFaceBlendshapes: true,
  });
}

/**
 * Head turn and mouth opening from one frame, or null when no face is seen.
 * The camera image is not mirrored, so her left shows on the image's right.
 */
export function toMeasure(result: FaceLandmarkerResult): { yaw: number; jaw: number } | null {
  const face = result.faceLandmarks[0];
  if (!face) return null;
  const a = face[FACE_EDGE_A];
  const b = face[FACE_EDGE_B];
  const width = Math.abs(b.x - a.x);
  if (width === 0) return null;
  const yaw = Math.max(-1, Math.min(1, (face[NOSE_TIP].x - (a.x + b.x) / 2) / width));
  const jaw = result.faceBlendshapes[0]?.categories.find((c) => c.categoryName === "jawOpen")?.score ?? 0;
  return { yaw, jaw };
}

export function sampleFrame(landmarker: FaceLandmarker, video: HTMLVideoElement, phase: Sample["phase"]): Sample | null {
  const m = toMeasure(landmarker.detectForVideo(video, performance.now()));
  return m ? { phase, ...m } : null;
}
