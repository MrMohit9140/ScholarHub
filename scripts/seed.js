const mongoose = require("mongoose");
const { env, validateEnv } = require("../config/env");
const { seedInitialData } = require("../services/seedService");

async function main() {
    validateEnv();
    await mongoose.connect(env.MONGO_URI);
    const result = await seedInitialData();
    console.log("Seed complete:", result);
    await mongoose.disconnect();
}

main().catch(err => {
    console.error("Seed failed:", err);
    process.exit(1);
});
