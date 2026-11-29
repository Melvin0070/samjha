// Posts microphone samples to the page in ~100 ms blocks so her answer can be
// cut out and sent for grading, independently of the voice model's own hearing.
const BLOCKS_PER_SECOND = 10;

class CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    // `sampleRate` is the context's, which is the device's own and differs between browsers.
    this.size = Math.round(sampleRate / BLOCKS_PER_SECOND);
    this.block = new Float32Array(this.size);
    this.filled = 0;
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    let offset = 0;
    while (offset < channel.length) {
      const take = Math.min(channel.length - offset, this.size - this.filled);
      this.block.set(channel.subarray(offset, offset + take), this.filled);
      this.filled += take;
      offset += take;
      if (this.filled === this.size) {
        this.port.postMessage(this.block.slice(0));
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor("samjha-capture", CaptureProcessor);
