const { env } = require("./env");

function format(level, message, meta) {
    const entry = {
        ts: new Date().toISOString(),
        level,
        msg: message
    };
    if (meta && Object.keys(meta).length > 0) {
        entry.meta = meta;
    }
    if (env.IS_PROD) {
        return JSON.stringify(entry);
    }
    const metaStr = meta && Object.keys(meta).length > 0 ? ` ${JSON.stringify(meta)}` : "";
    return `[${entry.ts}] ${level.toUpperCase()} ${message}${metaStr}`;
}

const logger = {
    info(message, meta) {
        console.log(format("info", message, meta));
    },
    warn(message, meta) {
        console.warn(format("warn", message, meta));
    },
    error(message, meta) {
        const safeMeta = meta instanceof Error
            ? { name: meta.name, message: meta.message, stack: env.IS_PROD ? undefined : meta.stack }
            : meta;
        console.error(format("error", message, safeMeta));
    },
    debug(message, meta) {
        if (!env.IS_PROD) {
            console.log(format("debug", message, meta));
        }
    }
};

module.exports = logger;
