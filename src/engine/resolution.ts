// Keep labels and hit coordinates in CSS pixels. Only the 3D drawing buffer
// changes when the browser repeatedly misses its frame budget. A single
// expensive shader compilation or tab switch should not soften the image.
export class RenderScale {
  private total = 0;
  private samples = 0;
  private fastWindows = 0;
  private slowOpeningFrames = 0;
  value = 1;

  sample(seconds: number, opening = false) {
    if (seconds <= 0) return this.value;
    // A three-second shot can finish before an ordinary sample window.
    // Two very slow frames justify dropping detail for the remaining shot.
    this.slowOpeningFrames =
      opening && seconds > 0.1 ? this.slowOpeningFrames + 1 : 0;
    if (this.slowOpeningFrames >= 2) this.value = 0.5;
    this.total += Math.min(seconds, 0.15);
    if (++this.samples < 12) return this.value;
    const mean = this.total / this.samples;
    this.total = this.samples = 0;
    if (mean > 0.046) this.value = Math.max(0.5, this.value - 0.25);
    this.fastWindows = mean < 0.023 ? this.fastWindows + 1 : 0;
    if (this.fastWindows >= 15) {
      this.value = Math.min(1, this.value + 0.25);
      this.fastWindows = 0;
    }
    return this.value;
  }

  reset() {
    this.total = this.samples = this.fastWindows = this.slowOpeningFrames = 0;
    this.value = 1;
  }
}
