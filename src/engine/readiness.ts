// Never block the main thread waiting for the GPU. Abort also needs to work
// in a background tab, where requestAnimationFrame may be suspended.
export function interruptible<T>(work: Promise<T>, signal: AbortSignal) {
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    work
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", abort));
  });
}

export const nextPaint = (signal: AbortSignal) =>
  interruptible(
    new Promise<number>((resolve) => requestAnimationFrame(resolve)),
    signal,
  );

export async function completedFrame(
  gl: WebGL2RenderingContext,
  signal: AbortSignal,
) {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!fence) throw Error("Cannot confirm the first graphics frame");
  try {
    gl.flush();
    for (;;) {
      await nextPaint(signal);
      if (gl.isContextLost()) throw Error("Graphics context lost");
      const status = gl.clientWaitSync(fence, 0, 0);
      if (status === gl.WAIT_FAILED) throw Error("Graphics frame failed");
      if (status !== gl.TIMEOUT_EXPIRED) break;
    }
  } finally {
    gl.deleteSync(fence);
  }
}
