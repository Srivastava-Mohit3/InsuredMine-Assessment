import mongoose from "mongoose";
import models from "../db/models.js";

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function getNameMaps(policies) {
  const ids = (key) => [
    ...new Set(policies.map((p) => String(p[key] || "")).filter(Boolean)),
  ];
  const [agents, categories, carriers, accounts] = await Promise.all([
    models.Agent.find({ _id: { $in: ids("agent_id") } }).lean(),
    models.PolicyCategory.find({ _id: { $in: ids("category_id") } }).lean(),
    models.Carrier.find({ _id: { $in: ids("company_id") } }).lean(),
    models.Account.find({ _id: { $in: ids("account_id") } }).lean(),
  ]);
  const toMap = (docs, nameKey) =>
    new Map(docs.map((d) => [String(d._id), d[nameKey]]));
  return {
    agent: toMap(agents, "name"),
    category_name: toMap(categories, "category_name"),
    company_name: toMap(carriers, "company_name"),
    account_name: toMap(accounts, "account_name"),
  };
}

const formatPolicy = (policy, names) => ({
  policy_number: policy.policy_number,
  policy_start_date: policy.policy_start_date,
  policy_end_date: policy.policy_end_date,
  policy_mode: policy.policy_mode,
  policy_type: policy.policy_type,
  producer: policy.producer,
  premium_amount_written: policy.premium_amount_written,
  premium_amount: policy.premium_amount,
  csr: policy.csr,
  category_name:
    names.category_name.get(String(policy.category_id || "")) || null,
  company_name: names.company_name.get(String(policy.company_id || "")) || null,
  agent: names.agent.get(String(policy.agent_id || "")) || null,
  account_name: names.account_name.get(String(policy.account_id || "")) || null,
});

const searchPolicies = async (req, res) => {
  const username = String(req.query.username ?? "").trim();
  if (!username) return res.status(400).json({ error: "username is required" });

  try {
    const users = await models.User.find({
      firstnameLower: { $regex: escapeRegex(username.toLowerCase()) },
    }).lean();

    if (!users.length) return res.json({ results: [] });

    const policies = await models.Policy.find({
      user_id: { $in: users.map((u) => u._id) },
    }).lean();
    const names = await getNameMaps(policies);

    const byUser = new Map();
    for (const policy of policies) {
      const key = String(policy.user_id);
      if (!byUser.has(key)) byUser.set(key, []);
      byUser.get(key).push(formatPolicy(policy, names));
    }

    res.json({
      results: users.map((user) => ({
        user: {
          id: String(user._id),
          firstname: user.firstname,
          email: user.email,
          userType: user.userType,
        },
        policies: byUser.get(String(user._id)) || [],
      })),
    });
  } catch (err) {
    console.log("Search failed:", err.message);
    res.status(500).json({ error: err.message });
  }
};

async function aggregatePolicies(matchStage) {
  const rows = await models.User.aggregate([
    ...matchStage,
    {
      $lookup: {
        from: "policies",
        localField: "_id",
        foreignField: "user_id",
        as: "policies",
      },
    },
    {
      $project: {
        firstname: 1,
        email: 1,
        userType: 1,
        policies: 1,
        policyCount: { $size: "$policies" },
        totalPremium: {
          $sum: {
            $map: {
              input: "$policies",
              as: "p",
              in: { $ifNull: ["$$p.premium_amount", 0] },
            },
          },
        },
      },
    },
  ]);

  const allPolicies = rows.flatMap((row) => row.policies);
  const names = await getNameMaps(allPolicies);

  return rows.map((row) => ({
    user: {
      id: String(row._id),
      firstname: row.firstname,
      email: row.email,
      userType: row.userType,
    },
    policyCount: row.policyCount,
    totalPremium: row.totalPremium,
    policies: row.policies.map((p) => formatPolicy(p, names)),
  }));
}

const policiesByUser = async (_req, res) => {
  try {
    res.json(await aggregatePolicies([]));
  } catch (err) {
    console.log("Aggregation failed:", err.message);
    res.status(500).json({ error: err.message });
  }
};

const policiesByUserId = async (req, res) => {
  const { userId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(userId))
    return res.status(404).json({ error: "User not found" });

  try {
    const result = await aggregatePolicies([
      { $match: { _id: new mongoose.Types.ObjectId(userId) } },
    ]);
    if (!result.length)
      return res.status(404).json({ error: "User not found" });
    res.json(result[0]);
  } catch (err) {
    console.log("Aggregation failed:", err.message);
    res.status(500).json({ error: err.message });
  }
};

export { searchPolicies, policiesByUser, policiesByUserId };
