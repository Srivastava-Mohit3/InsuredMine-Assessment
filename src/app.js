import "dotenv/config";
import express from "express";
import connectDB from "./config/db.js";
import uploadRoutes from "./routes/upload.routes.js";
import policyRoutes from "./routes/policy.routes.js";
import scheduleRoutes from "./routes/schedule.routes.js";
import { startCpuMonitor, stopCpuMonitor } from "./workers/cpuMonitor.js";
import { startScheduler, stopScheduler } from "./workers/scheduler.js";
import mongoose from "mongoose";

const PORT = process.env.PORT || 5000;
const app = express();
let server = null;
let cpuTimer = null;

app.use(express.json());
app.use(uploadRoutes);
app.use(policyRoutes);
app.use(scheduleRoutes);

app.get("/", (_req, res) => {
  res.send("App is running");
});

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    pid: process.pid,
    uptimeSec: Math.floor(process.uptime()),
  });
});

const start = async () => {
  try {
    await connectDB();
  } catch {
    process.exit(1);
  }

  server = app.listen(PORT, () => {
    console.log(`Server is Listen on ${PORT} (pid ${process.pid})`);
    if (process.send) process.send({ type: "listening", pid: process.pid });
  });

  cpuTimer = startCpuMonitor();
  startScheduler();
};

const shutdown = async () => {
  console.log(`Worker shutting down: ${process.pid}`);
  stopCpuMonitor(cpuTimer);
  stopScheduler();
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await mongoose.disconnect();
  process.exit(0);
};

process.on("message", (msg) => {
  if (msg?.type === "shutdown") shutdown();
});

start();
