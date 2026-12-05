// Keep labels and hit coordinates in CSS pixels. Only the 3D drawing buffer
// changes when the browser repeatedly misses its frame budget. A single
// expensive shader compilation or tab switch should not soften the image.
import { qualitySettings as q } from "./settings.js";
export class RenderScale {
  private total = 0;
  private samples = 0;
  private fastWindows = 0;
  private slowOpeningFrames = 0;
  value = 1;

  // Seed the existing adaptive budget before the scene becomes visible.
  // Use the middle of three completed draws so one driver stall is harmless.
  startFromFrames(seconds: [number, number, number]) {
    const median = [...seconds].sort((a, b) => a - b)[1];
    this.reset();
    if (median > q.slowFrameSeconds)
      this.value =
        median > 2 * q.slowFrameSeconds
          ? q.minimumScale
          : Math.max(q.minimumScale, 1 - q.scaleStep);
    return median;
  }

  sample(seconds: number, opening = false) {
    if (seconds <= 0) return this.value;
    // A three-second shot can finish before an ordinary sample window.
    // Two very slow frames justify dropping detail for the remaining shot.
    this.slowOpeningFrames =
      opening && seconds > 0.1 ? this.slowOpeningFrames + 1 : 0;
    if (this.slowOpeningFrames >= 2) this.value = q.minimumScale;
    this.total += Math.min(seconds, 0.15);
    if (++this.samples < q.sampleFrames) return this.value;
    const mean = this.total / this.samples;
    this.total = this.samples = 0;
    if (mean > q.slowFrameSeconds)
      this.value = Math.max(q.minimumScale, this.value - q.scaleStep);
    this.fastWindows = mean < q.fastFrameSeconds ? this.fastWindows + 1 : 0;
    if (this.fastWindows >= q.recoveryWindows) {
      this.value = Math.min(1, this.value + q.scaleStep);
      this.fastWindows = 0;
    }
    return this.value;
  }

  reset() {
    this.total = this.samples = this.fastWindows = this.slowOpeningFrames = 0;
    this.value = 1;
  }
}
