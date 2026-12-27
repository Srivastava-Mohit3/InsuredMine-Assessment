import "dotenv/config";
import cluster from "node:cluster";
import fs from "node:fs";
import connectDB from "./src/config/db.js";
import models from "./src/db/models.js";
import { recoverStaleUploads } from "./src/controllers/upload.controller.js";

const CPU_THRESHOLD_PCT = Number(process.env.CPU_THRESHOLD_PCT) || 70;
const CPU_TRIGGER_SAMPLES = Number(process.env.CPU_TRIGGER_SAMPLES) || 3;
const CPU_RESTART_COOLDOWN_MS =
  Number(process.env.CPU_RESTART_COOLDOWN_MS) || 60000;
const UPLOAD_DRAIN_TIMEOUT_MS =
  Number(process.env.UPLOAD_DRAIN_TIMEOUT_MS) || 30000;
const HTTP_DRAIN_TIMEOUT_MS =
  Number(process.env.HTTP_DRAIN_TIMEOUT_MS) || 10000;

if (cluster.isPrimary) {
  const activeUploads = new Map();
  const plannedShutdown = new Set();
  let highCpuCount = 0;
  let restartInProgress = false;
  let lastRestartAt = 0;

  const recoverScheduledMessages = async () => {
    const result = await models.ScheduledMessage.updateMany(
      { status: "processing" },
      { $set: { status: "pending" } },
    );
    if (result.modifiedCount)
      console.log(`Recovered scheduled messages: ${result.modifiedCount}`);
  };

  const boot = async () => {
    try {
      await connectDB();
    } catch {
      process.exit(1);
    }
    await Promise.all(
      Object.values(models).map((model) => model.createIndexes()),
    );
    await recoverStaleUploads();
    await recoverScheduledMessages();
    forkWorker();
  };

  const forkWorker = () => {
    const worker = cluster.fork();
    console.log(`Forked worker: ${worker.process.pid}`);
    return worker;
  };

  const finishRestart = (oldWorker) => {
    if (!oldWorker || oldWorker.isDead()) return;
    plannedShutdown.add(oldWorker.id);
    oldWorker.send({ type: "shutdown" });
    setTimeout(() => {
      if (!oldWorker.isDead()) oldWorker.process.kill();
    }, HTTP_DRAIN_TIMEOUT_MS + 2000).unref?.();
  };

  const triggerRestart = (reason) => {
    if (restartInProgress) return;
    const now = Date.now();
    if (now - lastRestartAt < CPU_RESTART_COOLDOWN_MS) return;
    if (Object.keys(cluster.workers || {}).length === 0) return;

    restartInProgress = true;
    lastRestartAt = now;
    highCpuCount = 0;
    console.log(`Restart triggered: ${reason}`);

    const oldWorker = Object.values(cluster.workers || {}).find(
      (w) => w && !plannedShutdown.has(w.id),
    );
    if (!oldWorker) {
      restartInProgress = false;
      forkWorker();
      return;
    }

    const startReplacement = () => {
      const newWorker = forkWorker();
      const onMessage = (msg) => {
        if (msg?.type === "listening") {
          newWorker.off("message", onMessage);
          finishRestart(oldWorker);
          restartInProgress = false;
        }
      };
      newWorker.on("message", onMessage);
      newWorker.once("exit", () => {
        newWorker.off("message", onMessage);
        if (restartInProgress) {
          restartInProgress = false;
          console.log(
            "Replacement worker exited before ready; keeping old worker",
          );
        }
      });
    };

    if (activeUploads.size === 0) {
      startReplacement();
      return;
    }

    console.log(`Deferring restart: active uploads=${activeUploads.size}`);
    const started = Date.now();
    const waiter = setInterval(async () => {
      if (activeUploads.size === 0) {
        clearInterval(waiter);
        startReplacement();
        return;
      }
      if (Date.now() - started >= UPLOAD_DRAIN_TIMEOUT_MS) {
        clearInterval(waiter);
        console.log(
          "Upload drain timeout reached; failing active uploads and restarting",
        );
        for (const [jobId, filePath] of activeUploads.entries()) {
          try {
            await models.UploadJob.findByIdAndUpdate(jobId, {
              status: "failed",
              error: "Interrupted by CPU restart",
              finishedAt: new Date(),
            });
          } catch {}
          if (filePath)
            try {
              fs.rmSync(filePath, { force: true });
            } catch {}
          activeUploads.delete(jobId);
        }
        startReplacement();
      }
    }, 1000);
    waiter.unref?.();
  };

  cluster.on("message", (worker, msg) => {
    if (!msg?.type) return;

    if (msg.type === "cpu") {
      const usage = Number(msg.usagePct || 0);
      if (usage >= CPU_THRESHOLD_PCT) highCpuCount += 1;
      else highCpuCount = 0;

      if (highCpuCount >= CPU_TRIGGER_SAMPLES) {
        triggerRestart(
          `CPU ${usage}% >= ${CPU_THRESHOLD_PCT}% for ${highCpuCount} samples`,
        );
      }
    }

    if (msg.type === "upload:start") activeUploads.set(msg.jobId, msg.filePath);
    if (msg.type === "upload:done" || msg.type === "upload:error")
      activeUploads.delete(msg.jobId);
  });

  cluster.on("exit", (worker, code) => {
    if (plannedShutdown.has(worker.id)) {
      plannedShutdown.delete(worker.id);
      console.log(
        `Worker exited after planned shutdown: ${worker.process.pid}`,
      );
      return;
    }
    console.log(
      `Worker crashed (pid ${worker.process.pid}, code ${code}). Restarting...`,
    );
    setTimeout(forkWorker, 1000).unref?.();
  });

  process.on("SIGINT", () => {
    for (const worker of Object.values(cluster.workers || {})) {
      plannedShutdown.add(worker.id);
      worker.send({ type: "shutdown" });
    }
  });

  boot().catch((err) => {
    console.log("Master boot failed:", err.message);
    process.exit(1);
  });
} else {
  import("./src/app.js");
}
