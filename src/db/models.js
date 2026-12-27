import mongoose from "mongoose";

const { Schema } = mongoose;

const agentSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
  },
  { timestamps: true },
);
agentSchema.index({ name: 1 }, { unique: true });

const userSchema = new Schema(
  {
    firstname: { type: String, required: true, trim: true },
    firstnameLower: { type: String, required: true },
    dob: { type: Date, default: null },
    address: { type: String, default: null },
    city: { type: String, default: null },
    phone: { type: String, default: null },
    state: { type: String, default: null },
    zip: { type: String, default: null },
    email: { type: String, default: null },
    gender: { type: String, default: null },
    userType: { type: String, default: null },
  },
  { timestamps: true },
);
userSchema.index(
  { email: 1 },
  { unique: true, partialFilterExpression: { email: { $type: "string" } } },
);
userSchema.index({ firstnameLower: 1 });
userSchema.index({ firstnameLower: 1, dob: 1, phone: 1 });

const accountSchema = new Schema(
  {
    account_name: { type: String, required: true, trim: true },
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    account_type: { type: String, default: null },
  },
  { timestamps: true },
);
accountSchema.index({ user_id: 1, account_name: 1 }, { unique: true });

const policyCategorySchema = new Schema(
  {
    category_name: { type: String, required: true, trim: true },
  },
  { timestamps: true, collection: "policy_categories" },
);
policyCategorySchema.index({ category_name: 1 }, { unique: true });

const carrierSchema = new Schema(
  {
    company_name: { type: String, required: true, trim: true },
  },
  { timestamps: true },
);
carrierSchema.index({ company_name: 1 }, { unique: true });

const policySchema = new Schema(
  {
    policy_number: { type: String, required: true, trim: true },
    policy_start_date: { type: Date, default: null },
    policy_end_date: { type: Date, default: null },
    category_id: {
      type: Schema.Types.ObjectId,
      ref: "PolicyCategory",
      default: null,
    },
    company_id: { type: Schema.Types.ObjectId, ref: "Carrier", default: null },
    user_id: { type: Schema.Types.ObjectId, ref: "User", default: null },
    agent_id: { type: Schema.Types.ObjectId, ref: "Agent", default: null },
    account_id: { type: Schema.Types.ObjectId, ref: "Account", default: null },
    policy_mode: { type: String, default: null },
    producer: { type: String, default: null },
    premium_amount_written: { type: Number, default: null },
    premium_amount: { type: Number, default: null },
    policy_type: { type: String, default: null },
    csr: { type: String, default: null },
  },
  { timestamps: true },
);
policySchema.index({ policy_number: 1 }, { unique: true });
policySchema.index({ user_id: 1 });
policySchema.index({ category_id: 1 });
policySchema.index({ company_id: 1 });
policySchema.index({ agent_id: 1 });
policySchema.index({ account_id: 1 });

const uploadJobSchema = new Schema(
  {
    filename: String,
    fileType: String,
    filePath: String,
    status: { type: String, default: "running" },
    rowsProcessed: { type: Number, default: 0 },
    created: { type: Number, default: 0 },
    updated: { type: Number, default: 0 },
    error: { type: String, default: null },
    startedAt: { type: Date, default: Date.now },
    finishedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "upload_jobs" },
);

const scheduledMessageSchema = new Schema(
  {
    message: { type: String, required: true },
    day: { type: String, required: true },
    time: { type: String, required: true },
    scheduledAt: { type: Date, required: true },
    status: { type: String, default: "pending" },
    insertedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "scheduled_messages" },
);
scheduledMessageSchema.index({ status: 1, scheduledAt: 1 });

const messageSchema = new Schema(
  {
    job_id: {
      type: Schema.Types.ObjectId,
      ref: "ScheduledMessage",
      required: true,
    },
    message: { type: String, required: true },
    scheduledAt: { type: Date, required: true },
    insertedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);
messageSchema.index({ job_id: 1 }, { unique: true });

export default {
  Agent: mongoose.model("Agent", agentSchema),
  User: mongoose.model("User", userSchema),
  Account: mongoose.model("Account", accountSchema),
  PolicyCategory: mongoose.model("PolicyCategory", policyCategorySchema),
  Carrier: mongoose.model("Carrier", carrierSchema),
  Policy: mongoose.model("Policy", policySchema),
  UploadJob: mongoose.model("UploadJob", uploadJobSchema),
  ScheduledMessage: mongoose.model("ScheduledMessage", scheduledMessageSchema),
  Message: mongoose.model("Message", messageSchema),
};
