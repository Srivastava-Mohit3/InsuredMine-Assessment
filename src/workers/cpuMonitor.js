const startCpuMonitor = () => {
  const intervalMs = Number(process.env.CPU_SAMPLE_INTERVAL_MS) || 5000;
  let lastCpu = process.cpuUsage();
  let lastTime = process.hrtime.bigint();

  return setInterval(() => {
    const currentCpu = process.cpuUsage();
    const currentTime = process.hrtime.bigint();

    const cpuMicros =
      currentCpu.user - lastCpu.user + (currentCpu.system - lastCpu.system);
    const elapsedMicros = Number(currentTime - lastTime) / 1000;
    const usagePct = elapsedMicros > 0 ? (cpuMicros / elapsedMicros) * 100 : 0;

    lastCpu = currentCpu;
    lastTime = currentTime;

    if (process.send) {
      process.send({ type: "cpu", usagePct: Number(usagePct.toFixed(2)) });
    }
  }, intervalMs);
};

const stopCpuMonitor = (timer) => {
  if (timer) clearInterval(timer);
};

export { startCpuMonitor, stopCpuMonitor };
