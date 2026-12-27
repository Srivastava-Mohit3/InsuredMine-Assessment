import "dotenv/config";
import { parentPort, workerData } from "node:worker_threads";
import fs from "node:fs";
import mongoose from "mongoose";
import { parse } from "csv-parse/sync";
import XLSX from "xlsx";
import connectDB from "../config/db.js";
import models from "../db/models.js";
import normalizeRows from "./normalize.js";

const userKeyOf = (row) =>
  row.email
    ? `email:${row.email.toLowerCase()}`
    : `composite:${(row.firstname || "").toLowerCase()}|${row.dob ? row.dob.toISOString() : ""}|${row.phone || ""}`;

const upsert = (Model, ops, stats) =>
  Model.bulkWrite(ops).then((result) => {
    stats.created += result.upsertedCount || 0;
    stats.updated += result.modifiedCount || 0;
  });

try {
  await connectDB();

  let rows;
  if (workerData.fileType === "xlsx") {
    const workbook = XLSX.read(fs.readFileSync(workerData.filePath), {
      type: "buffer",
      cellDates: true,
    });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    rows = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      raw: true,
      defval: "",
    });
  } else {
    const content = fs.readFileSync(workerData.filePath);
    const firstLine = content.toString("utf8").split(/\r?\n/)[0] || "";
    const delimiter =
      firstLine.includes("\t") && !firstLine.includes(",") ? "\t" : ",";
    rows = parse(content, {
      bom: true,
      delimiter,
      skip_empty_lines: true,
      relax_column_count: true,
    });
  }

  const data = normalizeRows(rows);
  const stats = { created: 0, updated: 0 };

  const agentNames = [...new Set(data.map((r) => r.agent).filter(Boolean))];
  if (agentNames.length) {
    await upsert(
      models.Agent,
      agentNames.map((name) => ({
        updateOne: {
          filter: { name },
          update: { $set: { name } },
          upsert: true,
        },
      })),
      stats,
    );
  }
  const agents = await models.Agent.find({ name: { $in: agentNames } }).lean();
  const agentIds = new Map(agents.map((a) => [a.name, a._id]));

  const categoryNames = [
    ...new Set(data.map((r) => r.category_name).filter(Boolean)),
  ];
  if (categoryNames.length) {
    await upsert(
      models.PolicyCategory,
      categoryNames.map((category_name) => ({
        updateOne: {
          filter: { category_name },
          update: { $set: { category_name } },
          upsert: true,
        },
      })),
      stats,
    );
  }
  const categories = await models.PolicyCategory.find({
    category_name: { $in: categoryNames },
  }).lean();
  const categoryIds = new Map(categories.map((c) => [c.category_name, c._id]));

  const companyNames = [
    ...new Set(data.map((r) => r.company_name).filter(Boolean)),
  ];
  if (companyNames.length) {
    await upsert(
      models.Carrier,
      companyNames.map((company_name) => ({
        updateOne: {
          filter: { company_name },
          update: { $set: { company_name } },
          upsert: true,
        },
      })),
      stats,
    );
  }
  const carriers = await models.Carrier.find({
    company_name: { $in: companyNames },
  }).lean();
  const carrierIds = new Map(carriers.map((c) => [c.company_name, c._id]));

  let userIds = new Map();
  const userMap = new Map();
  for (const row of data) {
    const key = userKeyOf(row);
    if (!userMap.has(key)) userMap.set(key, row);
  }
  if (userMap.size) {
    const ops = [...userMap.values()].map((row) => {
      const email = row.email ? row.email.toLowerCase() : null;
      const filter = email
        ? { email }
        : {
            firstnameLower: (row.firstname || "").toLowerCase(),
            dob: row.dob,
            phone: row.phone,
          };
      return {
        updateOne: {
          filter,
          update: {
            $set: {
              firstname: row.firstname || "",
              firstnameLower: (row.firstname || "").toLowerCase(),
              dob: row.dob,
              address: row.address,
              city: row.city,
              phone: row.phone,
              state: row.state,
              zip: row.zip,
              email,
              gender: row.gender,
              userType: row.userType,
            },
          },
          upsert: true,
        },
      };
    });
    await upsert(models.User, ops, stats);

    const filters = [...userMap.values()].map((row) =>
      row.email
        ? { email: row.email.toLowerCase() }
        : {
            firstnameLower: (row.firstname || "").toLowerCase(),
            dob: row.dob,
            phone: row.phone,
          },
    );
    const users = await models.User.find({ $or: filters }).lean();
    userIds = new Map(users.map((u) => [userKeyOf(u), u._id]));
  }

  let accountIds = new Map();
  const accountMap = new Map();
  for (const row of data) {
    const userId = userIds.get(userKeyOf(row));
    if (!userId || !row.account_name) continue;
    const key = `${userId}|${row.account_name}`;
    if (!accountMap.has(key))
      accountMap.set(key, {
        userId,
        account_name: row.account_name,
        account_type: row.account_type,
      });
  }
  if (accountMap.size) {
    const accountsData = [...accountMap.values()];
    await upsert(
      models.Account,
      accountsData.map((a) => ({
        updateOne: {
          filter: { user_id: a.userId, account_name: a.account_name },
          update: {
            $set: {
              user_id: a.userId,
              account_name: a.account_name,
              account_type: a.account_type,
            },
          },
          upsert: true,
        },
      })),
      stats,
    );
    const accounts = await models.Account.find({
      $or: accountsData.map((a) => ({
        user_id: a.userId,
        account_name: a.account_name,
      })),
    }).lean();
    accountIds = new Map(
      accounts.map((a) => [`${a.user_id}|${a.account_name}`, a._id]),
    );
  }

  const policyMap = new Map();
  for (const row of data) {
    if (row.policy_number) policyMap.set(row.policy_number, row);
  }
  if (policyMap.size) {
    const ops = [...policyMap.values()].map((row) => {
      const userId = userIds.get(userKeyOf(row)) || null;
      return {
        updateOne: {
          filter: { policy_number: row.policy_number },
          update: {
            $set: {
              ...row,
              category_id: categoryIds.get(row.category_name) || null,
              company_id: carrierIds.get(row.company_name) || null,
              user_id: userId,
              agent_id: agentIds.get(row.agent) || null,
              account_id:
                userId && row.account_name
                  ? accountIds.get(`${userId}|${row.account_name}`) || null
                  : null,
            },
          },
          upsert: true,
        },
      };
    });
    await upsert(models.Policy, ops, stats);
  }

  parentPort.postMessage({
    rowsProcessed: data.length,
    created: stats.created,
    updated: stats.updated,
  });
} catch (err) {
  parentPort.postMessage({ error: err.message });
} finally {
  await mongoose.disconnect();
}
