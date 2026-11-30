let faceApiPromise: Promise<typeof import("@vladmandic/face-api")> | null = null;
let modelsLoaded = false;

export async function getFaceDescriptor(image: HTMLImageElement): Promise<number[] | null> {
  if (!faceApiPromise) faceApiPromise = import("@vladmandic/face-api");
  const faceapi = await faceApiPromise;

  await faceapi.tf.ready();
  if (!faceapi.tf.getBackend()) {
    const webglReady = await faceapi.tf.setBackend("webgl").catch(() => false);
    if (!webglReady) {
      const cpuReady = await faceapi.tf.setBackend("cpu").catch(() => false);
      if (!cpuReady) throw new Error("No supported face-processing backend is available in this browser.");
    }
    await faceapi.tf.ready();
  }

  if (!modelsLoaded) {
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri("/models"),
      faceapi.nets.faceLandmark68Net.loadFromUri("/models"),
      faceapi.nets.faceRecognitionNet.loadFromUri("/models"),
    ]);
    modelsLoaded = true;
  }

  const attempts = [
    new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.35 }),
    new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.25 }),
  ];
  for (const options of attempts) {
    const result = await faceapi
      .detectSingleFace(image, options)
      .withFaceLandmarks()
      .withFaceDescriptor();
    if (result) return Array.from(result.descriptor);
  }
  return null;
}

export function getFaceProcessingError(error: unknown) {
  if (error instanceof Error && error.message) return error.message;
  return "Unknown face-processing error";
}
