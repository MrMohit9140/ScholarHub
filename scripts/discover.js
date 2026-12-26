const mongoose = require("mongoose");
const { env, validateEnv } = require("../config/env");
const { runDiscoveryPipeline } = require("../services/discoveryService");

async function main() {
    validateEnv();
    await mongoose.connect(env.MONGO_URI);
    const result = await runDiscoveryPipeline();
    console.log(JSON.stringify(result, null, 2));
    await mongoose.disconnect();
}

main().catch(err => {
    console.error("Discovery failed:", err);
    process.exit(1);
});
