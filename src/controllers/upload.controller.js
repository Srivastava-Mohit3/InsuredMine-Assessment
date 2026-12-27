import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import multer from "multer";
import { Worker } from "node:worker_threads";
import models from "../db/models.js";

const uploadDir = path.resolve(process.env.UPLOAD_DIR || "./tmp/uploads");
fs.mkdirSync(uploadDir, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, file, cb) =>
      cb(
        null,
        `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_")}`,
      ),
  }),
  limits: { fileSize: (Number(process.env.MAX_UPLOAD_MB) || 50) * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext !== ".csv" && ext !== ".xlsx")
      return cb(new Error("Only .csv and .xlsx files are allowed"));
    cb(null, true);
  },
});

const uploadFile = async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "file is required" });

  const fileType = path.extname(req.file.originalname).toLowerCase().slice(1);
  const filePath = req.file.path;

  try {
    const job = await models.UploadJob.create({
      filename: req.file.originalname,
      fileType,
      filePath,
      status: "running",
    });
    const jobId = String(job._id);

    if (process.send) process.send({ type: "upload:start", jobId, filePath });

    const worker = new Worker(
      new URL("../workers/upload.worker.js", import.meta.url),
      {
        workerData: { filePath, fileType, jobId },
      },
    );

    let done = false;
    const finish = async (msg) => {
      if (done) return;
      done = true;
      try {
        if (msg.error) throw new Error(msg.error);
        await models.UploadJob.findByIdAndUpdate(jobId, {
          status: "done",
          rowsProcessed: msg.rowsProcessed || 0,
          created: msg.created || 0,
          updated: msg.updated || 0,
          finishedAt: new Date(),
        });
        console.log(`Upload ${jobId} done: ${msg.rowsProcessed || 0} rows`);
        if (process.send) process.send({ type: "upload:done", jobId });
      } catch (err) {
        await models.UploadJob.findByIdAndUpdate(jobId, {
          status: "failed",
          error: err.message,
          finishedAt: new Date(),
        });
        console.log(`Upload ${jobId} failed: ${err.message}`);
        if (process.send) process.send({ type: "upload:error", jobId });
      } finally {
        fs.rmSync(filePath, { force: true });
      }
    };

    worker.on("message", finish);
    worker.on("error", (err) => finish({ error: err.message }));
    worker.on("exit", (code) => {
      if (!done) finish({ error: `Worker exited with code ${code}` });
    });

    res.status(202).json({ jobId, message: "Upload accepted for processing" });
  } catch (err) {
    fs.rmSync(filePath, { force: true });
    res.status(500).json({ error: err.message });
  }
};

const getUploadJob = async (req, res) => {
  const { jobId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(jobId))
    return res.status(404).json({ error: "Job not found" });
  const job = await models.UploadJob.findById(jobId).lean();
  if (!job) return res.status(404).json({ error: "Job not found" });
  res.json({
    jobId: String(job._id),
    status: job.status,
    filename: job.filename,
    fileType: job.fileType,
    rowsProcessed: job.rowsProcessed,
    created: job.created,
    updated: job.updated,
    error: job.error,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
  });
};

const recoverStaleUploads = async () => {
  await models.UploadJob.updateMany(
    { status: "running" },
    {
      status: "failed",
      error: "Interrupted by server restart",
      finishedAt: new Date(),
    },
  );
  for (const file of fs.readdirSync(uploadDir)) {
    fs.rmSync(path.join(uploadDir, file), { force: true });
  }
};

export { upload, uploadFile, getUploadJob, uploadDir, recoverStaleUploads };
