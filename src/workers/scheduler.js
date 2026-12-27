import models from "../db/models.js";

let timer = null;

const processDueMessages = async () => {
  while (true) {
    const job = await models.ScheduledMessage.findOneAndUpdate(
      { status: "pending", scheduledAt: { $lte: new Date() } },
      { $set: { status: "processing" } },
      { returnDocument: "after" },
    );

    if (!job) return;

    try {
      await models.Message.create({
        job_id: job._id,
        message: job.message,
        scheduledAt: job.scheduledAt,
        insertedAt: new Date(),
      });
      await models.ScheduledMessage.findByIdAndUpdate(job._id, {
        status: "done",
        insertedAt: new Date(),
      });
      console.log(`Scheduled message delivered: ${job._id}`);
    } catch (err) {
      if (err.code === 11000) {
        await models.ScheduledMessage.findByIdAndUpdate(job._id, {
          status: "done",
          insertedAt: new Date(),
        });
        console.log(`Scheduled message already delivered: ${job._id}`);
      } else {
        await models.ScheduledMessage.findByIdAndUpdate(job._id, {
          status: "failed",
          insertedAt: new Date(),
        });
        console.log(`Scheduled message failed: ${job._id} ${err.message}`);
      }
    }
  }
};

const startScheduler = () => {
  const intervalMs = Number(process.env.SCHEDULER_POLL_MS) || 1000;
  timer = setInterval(() => {
    processDueMessages().catch((err) =>
      console.log("Scheduler error:", err.message),
    );
  }, intervalMs);
  timer.unref?.();
};

const stopScheduler = () => {
  if (timer) clearInterval(timer);
  timer = null;
};

export { startScheduler, stopScheduler, processDueMessages };
