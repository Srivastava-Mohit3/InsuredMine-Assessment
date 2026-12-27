import { DateTime } from "luxon";
import models from "../db/models.js";

const createScheduledMessage = async (req, res) => {
  const message = String(req.body?.message ?? "").trim();
  const day = String(req.body?.day ?? "").trim();
  const time = String(req.body?.time ?? "").trim();

  if (!message) return res.status(400).json({ error: "message is required" });
  if (!day) return res.status(400).json({ error: "day is required" });
  if (!time) return res.status(400).json({ error: "time is required" });

  const timezone = process.env.APP_TIMEZONE || "Asia/Kolkata";
  const scheduledAt = DateTime.fromISO(`${day}T${time}`, { zone: timezone });

  if (!scheduledAt.isValid) {
    return res
      .status(400)
      .json({ error: "Invalid day/time. Use day=YYYY-MM-DD and time=HH:mm" });
  }
  if (scheduledAt.toMillis() <= Date.now()) {
    return res
      .status(400)
      .json({ error: "Scheduled time must be in the future" });
  }

  try {
    const job = await models.ScheduledMessage.create({
      message,
      day,
      time,
      scheduledAt: scheduledAt.toJSDate(),
      status: "pending",
    });

    res.status(201).json({
      id: String(job._id),
      message: job.message,
      day: job.day,
      time: job.time,
      scheduledAt: job.scheduledAt,
      status: job.status,
    });
  } catch (err) {
    console.log("Schedule create failed:", err.message);
    res.status(500).json({ error: err.message });
  }
};

export { createScheduledMessage };
