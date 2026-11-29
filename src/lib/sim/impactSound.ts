let clipData: Promise<ArrayBuffer | null> | undefined;

export function preloadImpactSound(): Promise<ArrayBuffer | null> {
  clipData ??= fetch("/audio/footstep.wav")
    .then((response) => response.ok ? response.arrayBuffer() : Promise.reject(new Error("Footstep audio unavailable")))
    .catch(() => {
      clipData = undefined;
      return null;
    });
  return clipData;
}

/** Decode the recording once per audio context and reuse it for all landings. */
export function createImpactSound(context: AudioContext): (speed: number) => void {
  let buffer: AudioBuffer | null = null;
  void preloadImpactSound().then(async (data) => {
    if (data && context.state !== "closed") buffer = await context.decodeAudioData(data.slice(0));
  }).catch(() => {});

  return (speed) => {
    if (!buffer || context.state !== "running") return;
    const source = context.createBufferSource();
    const volume = context.createGain();
    source.buffer = buffer;
    volume.gain.value = Math.min(0.2, 0.045 + speed * 0.045);
    source.connect(volume);
    volume.connect(context.destination);
    source.onended = () => {
      source.disconnect();
      volume.disconnect();
    };
    source.start();
  };
}
