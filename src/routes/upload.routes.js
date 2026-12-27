import express from "express";
import {
  upload,
  uploadFile,
  getUploadJob,
} from "../controllers/upload.controller.js";

const router = express.Router();

router.post("/api/upload", upload.single("file"), uploadFile);
router.get("/api/upload/jobs/:jobId", getUploadJob);

router.use((err, _req, res, _next) => {
  res
    .status(err.code === "LIMIT_FILE_SIZE" ? 413 : 400)
    .json({ error: err.message });
});

export default router;
